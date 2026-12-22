"""Everything the bench asks of the outside world: the API, ffmpeg, the filesystem."""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
import urllib.error
import urllib.request
from pathlib import Path

from bench import BenchError
from bench.manifest import API_HLS_FIELD

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Aniplayer/1.0"
)
SHOWINFO_PTS_RE = re.compile(r"pts_time:\s*([0-9]+(?:\.[0-9]+)?)")
REPO_ROOT = Path(__file__).resolve().parents[3]


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def png_size(path: Path) -> tuple[int, int]:
    """Width and height from the PNG IHDR chunk, without decoding the image."""
    with path.open("rb") as handle:
        header = handle.read(24)
    if len(header) < 24 or header[:8] != b"\x89PNG\r\n\x1a\n":
        raise BenchError(f"not a PNG: {path}")
    return int.from_bytes(header[16:20], "big"), int.from_bytes(header[20:24], "big")


def media_path(relative: str) -> Path:
    return REPO_ROOT / relative


def repo_relative(path: Path) -> str:
    return path.resolve().relative_to(REPO_ROOT).as_posix()


def run(command: list[str]) -> subprocess.CompletedProcess:
    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if result.returncode != 0:
        tail = "\n".join((result.stderr or result.stdout).strip().splitlines()[-8:])
        snippet = f"{command[0]} ... {command[-1]}"
        raise BenchError(f"command failed ({result.returncode}): {snippet}\n{tail}")
    return result


def probe_json(path: Path) -> dict:
    result = run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_streams",
            "-show_format",
            "-of",
            "json",
            str(path),
        ]
    )
    return json.loads(result.stdout)


def probe_video_stream(path: Path) -> dict:
    data = probe_json(path)
    streams = [stream for stream in data.get("streams", []) if stream.get("codec_type") == "video"]
    if not streams:
        raise BenchError(f"no video stream in {path}")
    stream = streams[0]
    start = float(stream.get("start_time") or data.get("format", {}).get("start_time") or 0.0)
    duration = float(stream.get("duration") or data.get("format", {}).get("duration") or 0.0)
    return {
        "width": int(stream["width"]),
        "height": int(stream["height"]),
        "duration": round(duration, 3),
        "pts_start": round(start, 3),
        "pts_end": round(start + duration, 3),
        "avg_frame_rate": stream.get("avg_frame_rate"),
    }


def http_json(url: str, attempts: int = 3) -> dict:
    last: Exception | None = None
    for attempt in range(attempts):
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.load(response)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            last = error
            if attempt + 1 < attempts:
                continue
    raise BenchError(f"cannot fetch {url}: {last}")


class Api:
    """AniLiberty release lookups, one request per Release per run."""

    def __init__(self, base_url: str):
        self.base_url = base_url.rstrip("/")
        self._releases: dict[int, dict] = {}

    def release(self, release_id: int) -> dict:
        if release_id not in self._releases:
            self._releases[release_id] = http_json(
                f"{self.base_url}/anime/releases/{release_id}"
            )
        return self._releases[release_id]

    def stream_url(self, manifest: dict, episode_id: str, stream_quality: str) -> str:
        episode = manifest["episodes"][episode_id]
        release = manifest["releases"][str(episode["release_id"])]
        payload = self.release(episode["release_id"])
        title = (payload.get("name") or {}).get("main")
        if title != release["title"]:
            raise BenchError(
                f"catalog drift for release {episode['release_id']}: "
                f"manifest has {release['title']!r}, API has {title!r}"
            )
        catalog_episode = next(
            (item for item in payload.get("episodes") or [] if item.get("id") == episode_id),
            None,
        )
        if catalog_episode is None:
            raise BenchError(f"episode {episode_id} is gone from release {episode['release_id']}")
        field = API_HLS_FIELD[stream_quality]
        url = catalog_episode.get(field)
        if not url:
            raise BenchError(
                f"release {episode['release_id']} episode {episode['ordinal']} has no {stream_quality} stream ({field})"
            )
        if not str(url).startswith("https://"):
            raise BenchError(f"{field} is not an https URL: {url!r}")
        return url


def cut_clip(url: str, out: Path, start: float, duration: float) -> dict:
    out.parent.mkdir(parents=True, exist_ok=True)
    run(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-nostdin",
            "-ss",
            f"{start:.3f}",
            "-i",
            url,
            "-t",
            f"{duration:.3f}",
            "-map",
            "0:v:0",
            "-map",
            "0:a:0?",
            "-c",
            "copy",
            "-movflags",
            "+faststart",
            "-y",
            str(out),
        ]
    )
    return probe_video_stream(out)


def extract_frames(
    url: str, out_dir: Path, count: int, episode_duration: float
) -> list[tuple[int, float]]:
    """Evenly spaced frames over the episode; returns (index, source PTS) pairs."""
    out_dir.mkdir(parents=True, exist_ok=True)
    for stale in out_dir.glob("f*.png"):
        stale.unlink()
    fps = count / episode_duration
    result = run(
        [
            "ffmpeg",
            "-hide_banner",
            "-nostdin",
            "-i",
            url,
            "-an",
            "-sn",
            "-dn",
            "-vf",
            f"fps={fps:.10f},showinfo",
            "-frames:v",
            str(count),
            "-fps_mode",
            "passthrough",
            "-y",
            str(out_dir / "f%04d.png"),
        ]
    )
    timestamps = [float(value) for value in SHOWINFO_PTS_RE.findall(result.stderr)]
    files = sorted(out_dir.glob("f*.png"))
    if len(timestamps) < count or len(files) != count:
        raise BenchError(
            f"expected {count} frames, ffmpeg wrote {len(files)} and reported {len(timestamps)} PTS"
        )
    return [(index, timestamps[index]) for index in range(count)]
