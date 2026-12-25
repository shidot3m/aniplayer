"""Measures the full Q0 Balanced NN pipeline on both routes and writes the report.

Runs the clip corpus through the app's WGSL NN passes in Chrome with WebGPU, samples
nvidia-smi for peak VRAM, separates cold start from warmed inference and decides
full-frame vs tiling from the measured p95 and VRAM only.

    python experiments/upscale/q0/run_bench.py
    python experiments/upscale/q0/run_bench.py --route 720p --frames 20
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

from q0bench.metrics import decide_frame_mode, summarize_frames
from q0bench.report import render_report
from q0bench.stages import STAGES
from q0bench.vram import VramSampler

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
GENERATED = REPO / "experiments/upscale/webgpu/generated"
DEFAULT_CORPUS = Path("E:/Coding/aniplayer-upscale-exp/.cache/upscale/clips")
LOCAL_CACHE = REPO / ".cache/upscale/q0-clips"
PAGE = "experiments/upscale/q0/bench.html"


def machine_info() -> dict[str, str]:
    proc = subprocess.run(
        [
            "nvidia-smi",
            "--query-gpu=name,driver_version,memory.total",
            "--format=csv,noheader",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    gpu, driver, total = (part.strip() for part in proc.stdout.splitlines()[0].split(","))
    return {"gpu": gpu, "driver": driver, "memory_total": total}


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


def stage_clip(source: Path, route: str, clip: str) -> str:
    """Copies the corpus clip into the repo's gitignored cache so Vite can serve it."""
    src = source / route / f"{clip}.mp4"
    if not src.is_file():
        raise SystemExit(f"missing corpus clip {src}")
    target = LOCAL_CACHE / route / f"{clip}.mp4"
    target.parent.mkdir(parents=True, exist_ok=True)
    if not target.is_file() or target.stat().st_size != src.stat().st_size:
        shutil.copy2(src, target)
    return "/.cache/upscale/q0-clips/" + urllib.parse.quote(f"{route}/{clip}.mp4")


def run_route(
    browser_engine: object,
    port: int,
    route: str,
    clip: str,
    video_url: str,
    frames: int,
    warmup: int,
    budget_ms: float,
    vram_margin_mib: float,
) -> dict:
    url = (
        f"http://127.0.0.1:{port}/{PAGE}"
        f"?route={urllib.parse.quote(route)}"
        f"&clip={urllib.parse.quote(clip)}"
        f"&video={urllib.parse.quote(video_url)}"
        f"&frames={frames}&warmup={warmup}"
    )
    sampler = VramSampler(interval_s=0.05)
    baseline = sampler.baseline()
    messages: list[str] = []
    sampler.start()
    try:
        page = browser_engine.new_page()
        page.on("console", lambda message: messages.append(message.text))
        page.on("pageerror", lambda error: messages.append(str(error)))
        page.goto(url, wait_until="domcontentloaded")
        page.wait_for_function("() => window.__q0bench !== undefined", timeout=600_000)
        report = page.evaluate("() => window.__q0bench")
        page.close()
    finally:
        sampler.stop()

    if report.get("status") != "ok" or report.get("error"):
        for message in messages[-10:]:
            print(message)
        raise SystemExit(f"{route}: bench failed: {report.get('error') or 'unknown error'}")
    if not report["output_probe"]["non_blank"]:
        raise SystemExit(f"{route}: the enhanced output canvas is blank")
    if report["frame_count"] == 0:
        raise SystemExit(f"{route}: no frames measured")
    measured_stages = tuple(report["frames"][0]["stages"])
    if measured_stages != STAGES:
        raise SystemExit(f"{route}: stage contract drift: {measured_stages} != {STAGES}")

    vram = sampler.result()
    vram["baseline_mib"] = baseline
    vram["peak_mib"] = max(vram["peak_mib"], baseline)
    vram["delta_mib"] = round(vram["peak_mib"] - baseline, 1)
    summary = summarize_frames(report["frames"], STAGES)
    decision = decide_frame_mode(
        summary, vram, budget_ms=budget_ms, vram_margin_mib=vram_margin_mib
    )
    return {
        "route": route,
        "input": report["input"],
        "output": report["output"],
        "cold_start_ms": report["cold_start_ms"],
        "cold_start_steps_ms": report["cold_start_steps_ms"],
        "frame_count": report["frame_count"],
        "summary": summary,
        "vram": vram,
        "peak_buffers_mib": round(max(f["peak_buffers_bytes"] for f in report["frames"]) / 1048576, 1),
        "decision": decision,
        "output_probe": report["output_probe"],
        "device": report["device"],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--route", choices=["720p", "1080p", "both"], default="both")
    parser.add_argument("--clip", default="panorama-city")
    parser.add_argument("--frames", type=int, default=30)
    parser.add_argument("--warmup", type=int, default=3)
    parser.add_argument("--port", type=int, default=5198)
    parser.add_argument("--source", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument("--budget-ms", type=float, default=28.0)
    parser.add_argument("--vram-margin-mib", type=float, default=512.0)
    args = parser.parse_args()

    if not (GENERATED / "index.json").is_file():
        subprocess.run([sys.executable, str(REPO / "experiments/upscale/webgpu/compile_models.py")], check=True)

    routes = ["720p", "1080p"] if args.route == "both" else [args.route]
    videos = {route: stage_clip(args.source, route, args.clip) for route in routes}

    bun = shutil.which("bun")
    if bun is None:
        raise SystemExit("bun is not on PATH; the dev server needs it")
    server = subprocess.Popen(
        [bun, "x", "vite", "--port", str(args.port), "--strictPort"],
        cwd=REPO,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        wait_for(f"http://127.0.0.1:{args.port}/{PAGE}")
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(
                channel="chrome", headless=True, args=["--enable-unsafe-webgpu"]
            )
            results = [
                run_route(
                    browser,
                    args.port,
                    route,
                    args.clip,
                    videos[route],
                    args.frames,
                    args.warmup,
                    args.budget_ms,
                    args.vram_margin_mib,
                )
                for route in routes
            ]
            browser.close()
    finally:
        stop(server)

    result = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "machine": machine_info(),
        "timing_method": "queue-completion",
        "args": {
            "frames": args.frames,
            "warmup": args.warmup,
            "route": args.route,
            "budget_ms": args.budget_ms,
            "vram_margin_mib": args.vram_margin_mib,
        },
        "device": results[0]["device"],
        "clip": args.clip,
        "budget_ms": args.budget_ms,
        "routes": results,
    }
    (HERE / "results.json").write_text(
        json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n"
    )
    (HERE / "report.md").write_text(render_report(result), encoding="utf-8", newline="\n")

    for row in results:
        total = row["summary"]["gpu_total_ms"]
        wait = row["summary"]["queue_wait_ms"]
        print(
            f"{row['route']} -> {row['output']['height']}p: "
            f"cold {row['cold_start_ms']:.0f} ms, "
            f"p50/p95/p99 {total['p50']:.1f}/{total['p95']:.1f}/{total['p99']:.1f} ms, "
            f"queue p95 {wait['p95']:.2f} ms, "
            f"VRAM peak {row['vram']['peak_mib']:.0f} MiB, "
            f"buffers {row['peak_buffers_mib']:.0f} MiB -> {row['decision']['mode']}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
