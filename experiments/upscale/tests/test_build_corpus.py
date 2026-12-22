from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from bench import BenchError
from bench.build import checked
from bench.manifest import check_or_record, format_timecode, parse_timecode, validate_manifest
from bench.report import render_report, report_payload

BENCH_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture()
def manifest() -> dict:
    return json.loads((BENCH_DIR / "manifest.json").read_text(encoding="utf-8"))


def test_committed_manifest_is_valid(manifest: dict) -> None:
    validate_manifest(manifest)


def test_timecode_roundtrip() -> None:
    for seconds in (0.0, 30.5, 61.001, 3599.999, 7322.123):
        assert parse_timecode(format_timecode(seconds)) == pytest.approx(seconds)


def test_timecode_rounds_milliseconds() -> None:
    assert format_timecode(59.9996) == "00:01:00.000"


@pytest.mark.parametrize("bad", ["10:00", "00:61:00.000", "00:00:60.000", "-00:00:01.000"])
def test_parse_timecode_rejects_malformed(bad: str) -> None:
    with pytest.raises(BenchError):
        parse_timecode(bad)


def test_every_category_needs_exactly_two_clips(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["clip_plan"]["scenes"] = [
        scene for scene in broken["clip_plan"]["scenes"] if scene["category"] != "fast-motion"
    ][:-1]
    with pytest.raises(BenchError, match="exactly two"):
        validate_manifest(broken)


def test_calibration_must_total_512_frames(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["calibration_plan"]["frames_per_episode"] = 64
    with pytest.raises(BenchError, match="512"):
        validate_manifest(broken)


def test_calibration_episodes_stay_separate_from_clips(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    clip_episode = broken["clip_plan"]["scenes"][0]["episode_id"]
    broken["calibration_plan"]["episodes"][0]["episode_id"] = clip_episode
    with pytest.raises(BenchError, match="separate"):
        validate_manifest(broken)


def test_media_root_must_be_git_ignored_cache(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["media_root"] = "media/upscale"
    with pytest.raises(BenchError, match=".cache"):
        validate_manifest(broken)


def test_duplicate_clip_ids_are_rejected(manifest: dict) -> None:
    broken = copy.deepcopy(manifest)
    broken["clip_plan"]["scenes"][1]["id"] = broken["clip_plan"]["scenes"][0]["id"]
    with pytest.raises(BenchError, match="duplicate"):
        validate_manifest(broken)


def test_check_or_record_records_missing() -> None:
    fresh = {"sha256": "a", "stream_quality": "720p", "width": 1280, "height": 720}
    assert check_or_record(None, fresh, force=False, check_only=False, label="x") == fresh


def test_check_only_refuses_unrecorded() -> None:
    fresh = {"sha256": "a", "stream_quality": "720p", "width": 1280, "height": 720}
    with pytest.raises(BenchError, match="nothing recorded"):
        check_or_record(None, fresh, force=False, check_only=True, label="x")


def test_hash_drift_fails_until_forced() -> None:
    recorded = {"sha256": "old", "stream_quality": "720p", "width": 1280, "height": 720}
    fresh = {"sha256": "new", "stream_quality": "720p", "width": 1280, "height": 720}
    with pytest.raises(BenchError, match="drifted"):
        check_or_record(recorded, fresh, force=False, check_only=False, label="x")
    assert check_or_record(recorded, fresh, force=True, check_only=False, label="x") == fresh


def test_matching_recording_is_kept() -> None:
    recorded = {"sha256": "same", "stream_quality": "720p", "width": 1280, "height": 720}
    fresh = dict(recorded)
    assert check_or_record(recorded, fresh, force=False, check_only=True, label="x") == recorded


def test_report_media_paths_are_relative_to_the_report(manifest: dict) -> None:
    built = copy.deepcopy(manifest)
    built["clip_artifacts"] = {
        "panorama-city": {
            "720p": {
                "file": ".cache/upscale/clips/720p/panorama-city.mp4",
                "width": 1280,
                "height": 720,
                "duration": 10.0,
                "source": {"timecode_start": "00:00:30.000", "timecode_end": "00:00:40.000"},
            }
        }
    }
    payload = report_payload(built, BENCH_DIR)
    scene = next(item for item in payload["scenes"] if item["id"] == "panorama-city")
    assert scene["routes"]["720p"]["media"] == "../../.cache/upscale/clips/720p/panorama-city.mp4"


def test_render_report_escapes_closing_tags(manifest: dict) -> None:
    built = copy.deepcopy(manifest)
    built["clip_plan"]["scenes"][0]["note"] = "</script><b>break</b>"
    rendered = render_report(built, '<script>"__BENCH_DATA__"</script>', BENCH_DIR)
    assert "<\\/script>" in rendered
    assert "__BENCH_DATA__" not in rendered


def test_render_report_needs_placeholder(manifest: dict) -> None:
    with pytest.raises(BenchError, match="placeholder"):
        render_report(manifest, "<html></html>", BENCH_DIR)


def test_checked_retries_once_when_bytes_are_transient() -> None:
    recorded = {"sha256": "good", "stream_quality": "720p", "width": 1280, "height": 720}
    attempts = []

    def rebuild() -> dict:
        attempts.append(1)
        return {**recorded, "sha256": "transient" if len(attempts) == 1 else "good"}

    assert checked(recorded, rebuild, force=False, check_only=False, label="x") == recorded
    assert len(attempts) == 2


def test_checked_still_fails_when_drift_persists() -> None:
    recorded = {"sha256": "good", "stream_quality": "720p", "width": 1280, "height": 720}

    def rebuild() -> dict:
        return {**recorded, "sha256": "other"}

    with pytest.raises(BenchError, match="drifted"):
        checked(recorded, rebuild, force=False, check_only=False, label="x")
