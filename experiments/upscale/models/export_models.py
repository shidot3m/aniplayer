"""Export the pinned upscale models to ONNX and record their numerical parity.

Usage:
    python experiments/upscale/models/export_models.py              # fetch, export, record, report
    python experiments/upscale/models/export_models.py --check      # verify without writing
    python experiments/upscale/models/export_models.py --force      # re-download and re-record
    python experiments/upscale/models/export_models.py --report-only
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from model_export import ModelExportError
from model_export.manifest import load_manifest, save_manifest
from model_export.pipeline import export_all
from model_export.report import render_report
from model_export.sources import fetch_source_files

MODELS_DIR = Path(__file__).resolve().parent
ROOT = MODELS_DIR.parents[2]
MANIFEST_PATH = MODELS_DIR / "manifest.json"
REPORT_PATH = MODELS_DIR / "report.md"


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="rebuild in the cache and compare with the record; writes neither manifest nor report",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="re-download pinned sources and re-record artifacts",
    )
    parser.add_argument(
        "--report-only",
        action="store_true",
        help="render report.md from the manifest, without running a model",
    )
    args = parser.parse_args(argv)
    if args.check and args.force:
        parser.error("--check and --force contradict each other")
    if args.report_only and (args.check or args.force):
        parser.error("--report-only runs alone")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        manifest = load_manifest(MANIFEST_PATH)
        if args.report_only:
            REPORT_PATH.write_text(render_report(manifest), encoding="utf-8", newline="\n")
            print(f"[OK] report: {REPORT_PATH}")
            return 0
        cache_root = ROOT / manifest["cache_root"]
        sources = fetch_source_files(manifest, cache_root, force=args.force)
        artifacts = export_all(manifest, sources, cache_root, check_only=args.check)
        if not args.check:
            manifest["artifacts"] = artifacts
            save_manifest(MANIFEST_PATH, manifest)
            REPORT_PATH.write_text(render_report(manifest), encoding="utf-8", newline="\n")
            print(f"[OK] recorded {len(artifacts)} models in {MANIFEST_PATH}")
        return 0
    except ModelExportError as error:
        print(f"[ERROR] {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
