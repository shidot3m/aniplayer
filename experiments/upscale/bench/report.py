"""The static HTML report rendered from the manifest."""

from __future__ import annotations

import json
import os
from pathlib import Path

from bench import BenchError
from bench.media import media_path


def report_payload(manifest: dict, report_dir: Path) -> dict:
    def media_for(relative: str) -> str:
        target = media_path(relative)
        return Path(os.path.relpath(target, report_dir)).as_posix()

    scenes = []
    for scene in manifest["clip_plan"]["scenes"]:
        episode = manifest["episodes"][scene["episode_id"]]
        release = manifest["releases"][str(episode["release_id"])]
        artifacts = manifest.get("clip_artifacts", {}).get(scene["id"], {})
        scenes.append(
            {
                "id": scene["id"],
                "category": scene["category"],
                "note": scene.get("note", ""),
                "release": release["title"],
                "episode": episode["ordinal"],
                "routes": {
                    route: {
                        "media": media_for(artifact["file"]),
                        "width": artifact["width"],
                        "height": artifact["height"],
                        "duration": artifact["duration"],
                        "timecode_start": artifact["source"]["timecode_start"],
                        "timecode_end": artifact["source"]["timecode_end"],
                    }
                    for route, artifact in artifacts.items()
                },
            }
        )
    calibration = manifest.get("calibration_frames", [])
    calibration_summary = {
        "total": len(calibration),
        "routes": {
            route: sum(1 for frame in calibration if frame["stream_quality"] == route)
            for route in manifest["routes"]
        },
        "episodes": len({frame["episode_id"] for frame in calibration}),
    }
    calibration_frames = [
        {
            "id": frame["id"],
            "route": frame["stream_quality"],
            "episode": f"{frame['release_title']} · эп. {frame['episode_ordinal']}",
            "timecode": frame["timecode"],
            "media": media_for(frame["file"]),
        }
        for frame in calibration
    ]
    return {
        "schema": manifest["schema"],
        "media_root": manifest["media_root"],
        "categories": manifest["categories"],
        "scenes": scenes,
        "calibration": calibration_summary,
        "calibrationFrames": calibration_frames,
        "rejected": manifest.get("rejected_sources", []),
        "clip_count": len(manifest["clip_plan"]["scenes"]),
        "route_count": len(manifest["routes"]),
    }


def render_report(manifest: dict, template: str, report_dir: Path) -> str:
    payload = json.dumps(report_payload(manifest, report_dir), ensure_ascii=False)
    payload = payload.replace("</", "<\\/")
    # The token is quoted so the template stays valid JSON/JS for linters.
    token = '"__BENCH_DATA__"'
    if token not in template:
        raise BenchError(f"report template has no {token} placeholder")
    return template.replace(token, payload)
