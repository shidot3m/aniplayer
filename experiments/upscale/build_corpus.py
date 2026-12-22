#!/usr/bin/env python3
"""Build the upscale experiment corpus from manifest.json.

One command rebuilds the corpus on a clean checkout: it resolves the planned
HLS renditions through the AniLiberty API, cuts the 10-second clips and the
calibration frames, records sha256/PTS/timecodes in the manifest and
regenerates the HTML report. Media stays under the manifest's media_root
(default `.cache/upscale`) and is never committed.

Usage:
    python experiments/upscale/build_corpus.py            # build, verify recorded metadata
    python experiments/upscale/build_corpus.py --check    # rebuild and verify, write nothing
    python experiments/upscale/build_corpus.py --force    # re-record drifted metadata
    python experiments/upscale/build_corpus.py --report-only

Requirements: Python 3.11+, ffmpeg/ffprobe on PATH, network access to the API.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import sys
from pathlib import Path

from bench import BenchError
from bench.build import build_calibration_episode, build_clip, verify_rejected_sources
from bench.manifest import load_manifest, save_manifest
from bench.media import Api
from bench.report import render_report

DEFAULT_MANIFEST = Path(__file__).resolve().parent / "manifest.json"
DEFAULT_TEMPLATE = Path(__file__).resolve().parent / "report_template.html"
DEFAULT_REPORT = Path(__file__).resolve().parent / "report.html"


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument("--template", type=Path, default=DEFAULT_TEMPLATE)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    parser.add_argument("--check", action="store_true", help="rebuild and verify recorded metadata, write nothing")
    parser.add_argument("--force", action="store_true", help="re-record drifted metadata")
    parser.add_argument("--report-only", action="store_true", help="regenerate the report, no media")
    parser.add_argument("--jobs", type=int, default=2, help="parallel ffmpeg processes (default 2)")
    parser.add_argument("--only", choices=("clips", "calibration"), help="build one part only")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.check and args.force:
        raise BenchError("--check and --force contradict each other")
    manifest = load_manifest(args.manifest)
    report_dir = args.report.resolve().parent
    template = args.template.read_text(encoding="utf-8")

    if not args.report_only:
        api = Api(manifest["api"]["base_url"])
        failures: list[str] = []
        clip_entries: dict[str, dict[str, dict]] = {}
        calibration_entries: list[dict] = []

        tasks = []
        if args.only in (None, "clips"):
            for scene in manifest["clip_plan"]["scenes"]:
                for route in manifest["routes"]:
                    tasks.append(("clip", scene, route))
        if args.only in (None, "calibration"):
            for plan_item in manifest["calibration_plan"]["episodes"]:
                tasks.append(("calibration", plan_item, None))

        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.jobs)) as pool:
            futures = {}
            for kind, item, route in tasks:
                if kind == "clip":
                    future = pool.submit(
                        build_clip,
                        manifest,
                        api,
                        item,
                        route,
                        force=args.force,
                        check_only=args.check,
                    )
                else:
                    future = pool.submit(
                        build_calibration_episode,
                        manifest,
                        api,
                        item,
                        force=args.force,
                        check_only=args.check,
                    )
                futures[future] = (kind, item, route)
            for future in concurrent.futures.as_completed(futures):
                kind, item, route = futures[future]
                label = f"{item['id']} [{route}]" if kind == "clip" else f"calibration {item['episode_id'][:8]}"
                try:
                    result = future.result()
                except BenchError as error:
                    failures.append(f"{label}: {error}")
                    print(f"FAIL {label}: {error}", file=sys.stderr)
                    continue
                if kind == "clip":
                    scene_id, stream_quality, entry = result
                    clip_entries.setdefault(scene_id, {})[stream_quality] = entry
                    print(f"ok   {label}")
                else:
                    calibration_entries.extend(result)
                    print(f"ok   {label} ({len(result)} frames)")

        for scene in manifest["clip_plan"]["scenes"]:
            for route in manifest["routes"]:
                entry = clip_entries.get(scene["id"], {}).get(route)
                if entry is not None:
                    manifest.setdefault("clip_artifacts", {}).setdefault(scene["id"], {})[route] = entry
        if calibration_entries:
            plan_order = {
                item["episode_id"]: index
                for index, item in enumerate(manifest["calibration_plan"]["episodes"])
            }
            calibration_entries.sort(
                key=lambda frame: (plan_order.get(frame["episode_id"], len(plan_order)), frame["index"])
            )
            manifest["calibration_frames"] = calibration_entries
        for note in verify_rejected_sources(manifest):
            print(f"note {note}")

        if not args.check:
            save_manifest(args.manifest, manifest)
        if failures:
            print(f"\n{len(failures)} artifact(s) failed:", file=sys.stderr)
            for failure in failures:
                print(f"  - {failure}", file=sys.stderr)
            return 1

    if not args.check:
        report = render_report(manifest, template, report_dir)
        args.report.write_text(report, encoding="utf-8", newline="\n")
        print(f"report: {args.report}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except BenchError as error:
        print(f"error: {error}", file=sys.stderr)
        raise SystemExit(1)
