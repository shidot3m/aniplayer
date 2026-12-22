"""Building the corpus artifacts and recording what was built."""

from __future__ import annotations

from pathlib import Path

from bench import BenchError
from bench.manifest import EXPECTED_HEIGHT, check_or_record, format_timecode
from bench.media import (
    Api,
    cut_clip,
    extract_frames,
    media_path,
    png_size,
    probe_video_stream,
    sha256_file,
)


def checked(
    recorded: dict | None,
    rebuild,
    *,
    force: bool,
    check_only: bool,
    label: str,
) -> dict:
    """Rebuild, retry once on byte drift, then record or verify against the manifest.

    HLS delivery is occasionally transient (a CDN edge can answer a segment with
    other bytes); one retry separates that from a real change without hiding a
    persistent mismatch.
    """
    fresh = rebuild()
    if recorded is not None and not force and recorded.get("sha256") != fresh.get("sha256"):
        retried = rebuild()
        if recorded.get("sha256") == retried.get("sha256"):
            print(f"note {label}: first rebuild drifted, retry matched the recording")
            fresh = retried
    return check_or_record(recorded, fresh, force=force, check_only=check_only, label=label)


def build_clip(
    manifest: dict, api: Api, scene: dict, stream_quality: str, *, force: bool, check_only: bool
) -> tuple[str, str, dict]:
    relative = f"{manifest['media_root']}/clips/{stream_quality}/{scene['id']}.mp4"
    out = media_path(relative)
    url = api.stream_url(manifest, scene["episode_id"], stream_quality)
    duration = float(manifest["clip_plan"]["duration"])
    start = float(scene["source_start"])
    expected_height = EXPECTED_HEIGHT[stream_quality]

    def rebuild() -> dict:
        info = cut_clip(url, out, start, duration)
        if info["height"] != expected_height:
            raise BenchError(
                f"{scene['id']} [{stream_quality}]: stream is {info['width']}x{info['height']}, "
                f"below the {stream_quality} route"
            )
        return {
            "stream_quality": stream_quality,
            "file": relative,
            "sha256": sha256_file(out),
            "width": info["width"],
            "height": info["height"],
            "duration": info["duration"],
            "file_pts_start": info["pts_start"],
            "file_pts_end": info["pts_end"],
            "source": {
                "start": round(start, 3),
                "end": round(start + info["duration"], 3),
                "timecode_start": format_timecode(start),
                "timecode_end": format_timecode(start + info["duration"]),
            },
        }

    recorded = manifest.get("clip_artifacts", {}).get(scene["id"], {}).get(stream_quality)
    label = f"clip {scene['id']} [{stream_quality}]"
    entry = checked(recorded, rebuild, force=force, check_only=check_only, label=label)
    return scene["id"], stream_quality, entry


def build_calibration_episode(
    manifest: dict,
    api: Api,
    plan_item: dict,
    *,
    force: bool,
    check_only: bool,
) -> list[dict]:
    episode_id = plan_item["episode_id"]
    stream_quality = plan_item["stream_quality"]
    episode = manifest["episodes"][episode_id]
    release = manifest["releases"][str(episode["release_id"])]
    if not episode.get("duration"):
        raise BenchError(f"episode {episode_id} has no duration in the manifest")
    relative_dir = f"{manifest['media_root']}/calibration/{stream_quality}/{episode_id[:8]}"
    out_dir = media_path(relative_dir)
    url = api.stream_url(manifest, episode_id, stream_quality)
    count = int(manifest["calibration_plan"]["frames_per_episode"])
    frames = extract_frames(url, out_dir, count, float(episode["duration"]))
    recorded_by_id = {frame["id"]: frame for frame in manifest.get("calibration_frames", [])}
    entries = []
    for index, pts in frames:
        frame_id = f"calib-{episode_id[:8]}-{index:04d}"
        path = out_dir / f"f{index + 1:04d}.png"
        width, height = png_size(path)
        if height != EXPECTED_HEIGHT[stream_quality]:
            raise BenchError(
                f"calibration {frame_id}: {width}x{height} is not the {stream_quality} route"
            )
        fresh = {
            "id": frame_id,
            "episode_id": episode_id,
            "release_id": episode["release_id"],
            "release_title": release["title"],
            "episode_ordinal": episode["ordinal"],
            "stream_quality": stream_quality,
            "index": index,
            "file": f"{relative_dir}/f{index + 1:04d}.png",
            "sha256": sha256_file(path),
            "width": width,
            "height": height,
            "pts": round(pts, 6),
            "timecode": format_timecode(pts),
        }
        entries.append(
            check_or_record(
                recorded_by_id.get(frame_id),
                fresh,
                force=force,
                check_only=check_only,
                label=f"calibration {frame_id}",
            )
        )
    return entries


def verify_rejected_sources(manifest: dict) -> list[str]:
    """Keep the recorded rejection honest when the local files are present."""
    notes: list[str] = []
    for rejected in manifest.get("rejected_sources", []):
        path = Path(rejected["path"])
        if not path.exists():
            notes.append(f"{path}: нет локально, записанный отказ сохранён")
            continue
        if path.is_file():
            candidates = [path]
        else:
            candidates = sorted(
                item
                for item in path.iterdir()
                if item.is_file() and item.suffix.lower() in {".avi", ".mkv", ".mp4", ".ts", ".webm"}
            )
        if not candidates:
            continue
        info = probe_video_stream(candidates[0])
        resolution = f"{info['width']}x{info['height']}"
        notes.append(f"{path}: локально {resolution}")
        if info["height"] >= EXPECTED_HEIGHT["720p"]:
            raise BenchError(
                f"{path} now probes {resolution}, at or above the 720p floor; "
                "the recorded rejection is stale"
            )
        if resolution != rejected.get("resolution"):
            notes.append(
                f"{path}: записанный отказ {rejected.get('resolution')}, локально {resolution}"
            )
    return notes
