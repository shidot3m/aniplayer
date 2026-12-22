"""The corpus manifest: its shape, its promises and its recorded metadata."""

from __future__ import annotations

import json
import re
import tempfile
from pathlib import Path

from bench import BenchError

SCHEMA = "aniplayer.upscale-bench/1"
STREAM_QUALITIES = ("720p", "1080p")
EXPECTED_HEIGHT = {"720p": 720, "1080p": 1080}
# Stream Quality names carry the "p"; the catalog's episode fields do not.
API_HLS_FIELD = {"720p": "hls_720", "1080p": "hls_1080"}
TIMECODE_RE = re.compile(r"^(\d+):(\d{2}):(\d{2})\.(\d{3})$")


def format_timecode(seconds: float) -> str:
    """Seconds on the episode timeline -> HH:MM:SS.mmm."""
    if seconds < 0:
        raise BenchError(f"negative timecode: {seconds}")
    total_ms = round(seconds * 1000)
    hours, rest = divmod(total_ms, 3_600_000)
    minutes, rest = divmod(rest, 60_000)
    secs, millis = divmod(rest, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d}.{millis:03d}"


def parse_timecode(timecode: str) -> float:
    """HH:MM:SS.mmm -> seconds on the episode timeline."""
    match = TIMECODE_RE.match(timecode)
    if not match:
        raise BenchError(f"not an HH:MM:SS.mmm timecode: {timecode!r}")
    hours, minutes, secs, millis = (int(part) for part in match.groups())
    if minutes > 59 or secs > 59:
        raise BenchError(f"out-of-range timecode: {timecode!r}")
    return hours * 3600 + minutes * 60 + secs + millis / 1000


def load_manifest(path: Path) -> dict:
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
    except OSError as error:
        raise BenchError(f"cannot read manifest {path}: {error}") from error
    except json.JSONDecodeError as error:
        raise BenchError(f"manifest {path} is not JSON: {error}") from error
    validate_manifest(manifest)
    return manifest


def save_manifest(path: Path, manifest: dict) -> None:
    payload = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    with tempfile.NamedTemporaryFile(
        "w", encoding="utf-8", dir=path.parent, delete=False, suffix=".tmp", newline="\n"
    ) as handle:
        handle.write(payload)
        temporary = Path(handle.name)
    temporary.replace(path)


def validate_manifest(manifest: dict) -> None:
    """The structural promises the corpus makes, checked before any media work."""
    if manifest.get("schema") != SCHEMA:
        raise BenchError(f"manifest schema must be {SCHEMA!r}")
    if tuple(manifest.get("routes") or ()) != STREAM_QUALITIES:
        raise BenchError(f"routes must be exactly {list(STREAM_QUALITIES)}")
    categories = manifest.get("categories") or []
    if len(categories) != 6 or len(set(categories)) != 6:
        raise BenchError("the corpus must name six distinct categories")
    scenes = manifest.get("clip_plan", {}).get("scenes") or []
    seen: set[str] = set()
    covered: dict[str, int] = {category: 0 for category in categories}
    for scene in scenes:
        scene_id = scene.get("id")
        if not scene_id or scene_id in seen:
            raise BenchError(f"duplicate or missing clip id: {scene_id!r}")
        seen.add(scene_id)
        if scene.get("category") not in covered:
            raise BenchError(f"clip {scene_id} has unknown category {scene.get('category')!r}")
        covered[scene["category"]] += 1
        if scene.get("episode_id") not in manifest.get("episodes", {}):
            raise BenchError(f"clip {scene_id} points at unknown episode {scene.get('episode_id')!r}")
        if float(scene.get("source_start", -1)) < 0:
            raise BenchError(f"clip {scene_id} needs a non-negative source_start")
    wrong = {category: count for category, count in covered.items() if count != 2}
    if wrong:
        raise BenchError(f"every category needs exactly two clips, got {wrong}")
    plan = manifest.get("calibration_plan") or {}
    count = plan.get("frames_per_episode")
    episodes = plan.get("episodes") or []
    if not isinstance(count, int) or count <= 0:
        raise BenchError("calibration_plan.frames_per_episode must be a positive integer")
    if len({item.get("episode_id") for item in episodes}) != len(episodes):
        raise BenchError("calibration episodes must be distinct")
    for item in episodes:
        if item.get("episode_id") not in manifest.get("episodes", {}):
            raise BenchError(f"calibration points at unknown episode {item.get('episode_id')!r}")
        if item.get("stream_quality") not in STREAM_QUALITIES:
            raise BenchError(f"calibration has unknown Stream Quality {item.get('stream_quality')!r}")
    total = count * len(episodes)
    if total != 512:
        raise BenchError(f"calibration must total 512 frames, the plan makes {total}")
    clip_episodes = {scene["episode_id"] for scene in scenes}
    if clip_episodes & {item["episode_id"] for item in episodes}:
        raise BenchError("calibration episodes must be separate from clip episodes")
    if not str(manifest.get("media_root", "")).startswith(".cache/"):
        raise BenchError("media_root must stay inside the git-ignored .cache/")
    frames = manifest.get("calibration_frames") or []
    if frames:
        if len(frames) != total:
            raise BenchError(f"recorded {len(frames)} calibration frames, the plan wants {total}")
        if {frame["episode_id"] for frame in frames} != {item["episode_id"] for item in episodes}:
            raise BenchError("recorded calibration frames do not match the planned episodes")
    artifacts = manifest.get("clip_artifacts") or {}
    for scene_id, routes in artifacts.items():
        if scene_id not in seen:
            raise BenchError(f"recorded clip {scene_id} is not in the plan")
        for route in routes:
            if route not in STREAM_QUALITIES:
                raise BenchError(f"clip {scene_id} recorded an unknown Stream Quality {route!r}")


def check_or_record(
    recorded: dict | None,
    fresh: dict,
    *,
    force: bool,
    check_only: bool,
    label: str,
) -> dict:
    """Keep recorded metadata, record it once, or fail on drift."""
    if recorded is None:
        if check_only:
            raise BenchError(f"{label}: nothing recorded yet (run without --check to record)")
        return fresh
    if force:
        return fresh
    if recorded.get("sha256") != fresh.get("sha256"):
        raise BenchError(
            f"{label}: sha256 drifted (recorded {recorded.get('sha256')}, "
            f"rebuilt {fresh.get('sha256')}); pass --force to re-record"
        )
    for key in ("stream_quality", "width", "height"):
        if recorded.get(key) != fresh.get(key):
            raise BenchError(
                f"{label}: {key} drifted (recorded {recorded.get(key)!r}, "
                f"rebuilt {fresh.get(key)!r}); pass --force to re-record"
            )
    return recorded
