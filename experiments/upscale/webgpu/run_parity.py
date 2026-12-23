"""Runs the WebGPU parity page in Chrome and reports model parity and the Anime4K golden.

Compiles the models first (unless ``--skip-compile``), serves the checkout with Vite,
opens the parity page in Chrome through Playwright, waits for ``window.__parity`` and
prints one line per model plus the Anime4K A+A golden verdict. Exits non-zero when a
model is outside its tolerance, the two Anime4K runs disagree, or the golden hash moved.

    python experiments/upscale/webgpu/run_parity.py
    python experiments/upscale/webgpu/run_parity.py --record-golden
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
GOLDEN = HERE / "anime4k-aa.golden.json"
PAGE = "experiments/upscale/webgpu/parity.html"


def wait_for(url: str, timeout: float = 90.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                if response.status == 200:
                    return
        except OSError:
            time.sleep(0.25)
    raise SystemExit(f"the dev server did not answer at {url}")


def stop(server: subprocess.Popen) -> None:
    if server.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(server.pid)], capture_output=True, check=False
        )
    else:
        server.terminate()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5199)
    parser.add_argument(
        "--record-golden", action="store_true", help="overwrite the Anime4K golden hash"
    )
    parser.add_argument("--skip-compile", action="store_true")
    args = parser.parse_args()

    if not args.skip_compile:
        subprocess.run(
            [sys.executable, str(HERE / "compile_models.py")], check=True, cwd=REPO
        )

    bun = shutil.which("bun")
    if bun is None:
        raise SystemExit("bun is not on PATH; the dev server needs it")
    url = f"http://127.0.0.1:{args.port}/{PAGE}"
    server = subprocess.Popen(
        [bun, "x", "vite", "--port", str(args.port), "--strictPort"],
        cwd=REPO,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        wait_for(url)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(
                channel="chrome", headless=True, args=["--enable-unsafe-webgpu"]
            )
            page = browser.new_page()
            messages: list[str] = []
            page.on("console", lambda message: messages.append(message.text))
            page.on("pageerror", lambda error: messages.append(str(error)))
            page.goto(url, wait_until="domcontentloaded")
            page.wait_for_function("() => window.__parity !== undefined", timeout=180_000)
            report = page.evaluate("() => window.__parity")
            browser.close()
    finally:
        stop(server)

    if report.get("status") != "ok" or report.get("error"):
        for message in messages[-10:]:
            print(message)
        print(f"parity run failed: {report.get('error') or 'unknown error'}")
        return 1

    print(f"device features: {', '.join(report['features']) or 'none'}")
    if report.get("shaderF16"):
        print(
            "shader-f16 is enabled on this device; the passes never use it (f32-only WGSL), "
            "but this run cannot prove the without-f16 case"
        )
    else:
        print("shader-f16: absent, so this is the Q0 run without it")
    failed = False
    for model in report["models"]:
        verdict = "PASS" if model["pass"] else "FAIL"
        tolerance = model["tolerance"]
        print(
            f"{model['id']}: max-abs {model['maxAbs']:.2e} (tol {tolerance['max_abs']:.0e}) "
            f"p99 {model['p99']:.2e} (tol {tolerance['p99']:.0e}) {verdict}"
        )
        failed |= not model["pass"]

    anime4k = report["anime4k"]
    print(
        f"anime4k A+A: {anime4k['format']} {anime4k['width']}x{anime4k['height']} "
        f"hash {anime4k['hash']} repeat {anime4k['repeatHash']}"
    )
    print(f"anime4k A+A display: hash {anime4k['displayHash']} repeat {anime4k['displayRepeatHash']}")
    if anime4k["hash"] != anime4k["repeatHash"] or anime4k["displayHash"] != anime4k["displayRepeatHash"]:
        print("anime4k A+A is not deterministic between two runs")
        failed = True

    if args.record_golden:
        GOLDEN.write_bytes(
            (
                json.dumps(
                    {
                        "hash": anime4k["hash"],
                        "displayHash": anime4k["displayHash"],
                        "format": anime4k["format"],
                        "width": anime4k["width"],
                        "height": anime4k["height"],
                    },
                    indent=2,
                )
                + "\n"
            ).encode("utf-8")
        )
        print(f"golden recorded in {GOLDEN.name}")
    elif GOLDEN.exists():
        golden = json.loads(GOLDEN.read_text(encoding="utf-8-sig"))
        if golden["hash"] == anime4k["hash"] and golden.get("displayHash") == anime4k["displayHash"]:
            print("anime4k A+A golden: MATCH")
        else:
            print(
                f"anime4k A+A golden: CHANGED (was {golden['hash']}/{golden.get('displayHash')})"
            )
            failed = True
    else:
        print("anime4k A+A golden is not recorded (run once with --record-golden)")
        failed = True

    print("overall:", "FAIL" if failed else "PASS")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
