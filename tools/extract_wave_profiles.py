#!/usr/bin/env python3
"""Build privacy-safe VECTOR STORM profiles from local GRID supplements."""

from __future__ import annotations

import argparse
import csv
import io
import json
import math
import os
import re
import statistics
from collections import defaultdict
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import IO, Iterator

try:
    from compression import zstd

    _STDLIB_ZSTD = True
except ImportError:  # pragma: no cover - exercised on Python < 3.14
    import zstandard as zstd

    _STDLIB_ZSTD = False


MAX_OUTPUT_BYTES = 15 * 1024
BURST_GAP_MS = 12_000
LOW_RATE_FRAME_MS = 800
PHASES = ((0, 15), (15, 40), (40, 60))
TEAM_NAMES = {"cloud9", "cloud9 gc"}
PROFILE_TUNINGS = (
    ("grid-probe", "GRID Probe", 0.75, {"sweepBeam": 0.55, "pulseRing": 0.30, "crossfireVector": 0.15}),
    ("grid-pincer", "GRID Pincer", 0.85, {"sweepBeam": 0.45, "pulseRing": 0.20, "crossfireVector": 0.35}),
    ("grid-retake", "GRID Retake", 0.95, {"sweepBeam": 0.30, "pulseRing": 0.45, "crossfireVector": 0.25}),
    ("grid-cascade", "GRID Cascade", 1.05, {"sweepBeam": 0.35, "pulseRing": 0.25, "crossfireVector": 0.40}),
    ("grid-pressure", "GRID Pressure", 1.15, {"sweepBeam": 0.50, "pulseRing": 0.15, "crossfireVector": 0.35}),
    ("grid-overdrive", "GRID Overdrive", 1.25, {"sweepBeam": 0.40, "pulseRing": 0.20, "crossfireVector": 0.40}),
)


@dataclass(frozen=True)
class Cast:
    series_key: str
    game_key: str
    team_key: str
    offset_ms: float
    heading_deg: float | None
    angular_weight: float


@contextmanager
def _open_zstd_text(path: Path) -> Iterator[IO[str]]:
    if _STDLIB_ZSTD:
        with zstd.open(path, "rt", encoding="utf-8") as handle:
            yield handle
        return

    with path.open("rb") as compressed:
        with zstd.ZstdDecompressor().stream_reader(compressed) as reader:
            with io.TextIOWrapper(reader, encoding="utf-8") as text_reader:
                yield text_reader


def _read_csv(path: Path) -> Iterator[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        yield from csv.DictReader(handle)


def _other_names(value: str) -> set[str]:
    stripped = value.strip()
    if not stripped:
        return set()
    try:
        parsed = json.loads(stripped)
    except json.JSONDecodeError:
        parsed = None
    if isinstance(parsed, list):
        return {str(item).strip().casefold() for item in parsed if str(item).strip()}
    return {part.strip().casefold() for part in re.split(r"[|;,]", stripped) if part.strip()}


def _find_cloud9_teams(data_dir: Path) -> set[str]:
    team_ids: set[str] = set()
    for row in _read_csv(data_dir / "meta" / "teams.csv"):
        names = {row.get("name", "").strip().casefold()} | _other_names(row.get("other_names", ""))
        if row.get("title", "").strip().casefold() == "val" and names & TEAM_NAMES:
            team_id = row.get("team_id", "").strip()
            if team_id:
                team_ids.add(team_id)
    if not team_ids:
        raise RuntimeError("No Cloud9 VAL team IDs found")
    return team_ids


def _find_games(data_dir: Path, team_ids: set[str]) -> set[tuple[str, str]]:
    games: set[tuple[str, str]] = set()
    for row in _read_csv(data_dir / "meta" / "games.csv"):
        if row.get("title", "").strip().casefold() != "val":
            continue
        if row.get("session_valid", "").strip().casefold() not in {"true", "1"}:
            continue
        if row.get("team1_id", "").strip() not in team_ids and row.get("team2_id", "").strip() not in team_ids:
            continue
        series_id = row.get("series_id", "").strip()
        game_id = row.get("game_id", "").strip()
        if series_id and game_id:
            games.add((series_id, game_id))
    if not games:
        raise RuntimeError("No valid Cloud9 VAL games found")
    return games


def _find_supplements(data_dir: Path, series_ids: set[str]) -> dict[str, Path]:
    root = data_dir.resolve()
    supplements: dict[str, Path] = {}
    for row in _read_csv(data_dir / "val" / "series.csv"):
        series_id = row.get("series_id", "").strip()
        raw_path = row.get("ability_supplement", "").strip()
        if series_id not in series_ids or not raw_path:
            continue
        if raw_path.casefold() in {"false", "0", "no", "none", "null"}:
            continue
        canonical_path = (data_dir / "val-ability-supplements" / f"{series_id}.jsonl.zst").resolve()
        path = canonical_path if raw_path.casefold() in {"true", "1", "yes"} else (data_dir / raw_path).resolve()
        try:
            path.relative_to(root)
        except ValueError as error:
            raise RuntimeError(f"Ability supplement path escapes data directory for series {series_id}") from error
        if not path.is_file() and canonical_path.is_file():
            path = canonical_path
        supplements[series_id] = path
    return supplements


def _find_rosters(data_dir: Path) -> dict[tuple[str, str, str], str]:
    rosters: dict[tuple[str, str, str], str] = {}
    for row in _read_csv(data_dir / "meta" / "rosters.csv"):
        key = (
            row.get("series_id", "").strip(),
            row.get("game_id", "").strip(),
            row.get("player_id", "").strip(),
        )
        team_id = row.get("team_id", "").strip()
        if all(key) and team_id:
            rosters[key] = team_id
    return rosters


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    numeric = float(value)
    return numeric if math.isfinite(numeric) else None


def _mapping(value: object) -> dict[str, object] | None:
    return value if isinstance(value, dict) else None


def _point(value: object) -> tuple[float, float] | None:
    if isinstance(value, (list, tuple)) and len(value) >= 2:
        x, y = _number(value[0]), _number(value[1])
    else:
        record = _mapping(value)
        if record is None:
            return None
        x, y = _number(record.get("x")), _number(record.get("y"))
    return (x, y) if x is not None and y is not None else None


def _heading(record: dict[str, object]) -> float | None:
    interpolated = _mapping(record.get("interpolated")) or {}
    view = interpolated.get("view")
    if isinstance(view, (int, float)) and not isinstance(view, bool):
        heading = _number(view)
        return heading % 360 if heading is not None else None
    view_record = _mapping(view)
    if view_record is not None:
        yaw = _number(view_record.get("yaw"))
        if yaw is not None:
            return yaw % 360
    vector = _point(view)
    if vector is not None and vector != (0.0, 0.0):
        return math.degrees(math.atan2(vector[1], vector[0])) % 360

    before = _mapping(record.get("frame_before")) or {}
    after = _mapping(record.get("frame_after")) or {}
    before_position = _point(before.get("position"))
    after_position = _point(after.get("position"))
    if before_position is None or after_position is None:
        return None
    delta_x = after_position[0] - before_position[0]
    delta_y = after_position[1] - before_position[1]
    if delta_x == 0 and delta_y == 0:
        return None
    return math.degrees(math.atan2(delta_y, delta_x)) % 360


def _offset_and_weight(record: dict[str, object]) -> tuple[float, float] | None:
    before = _mapping(record.get("frame_before")) or {}
    after = _mapping(record.get("frame_after")) or {}
    interpolated = _mapping(record.get("interpolated")) or {}
    before_offset = _number(before.get("offset_ms"))
    after_offset = _number(after.get("offset_ms"))
    offset = _number(interpolated.get("offset_ms"))
    if offset is None:
        offset = after_offset
    if offset is None or offset < 0:
        return None
    frame_gap = None if before_offset is None or after_offset is None else after_offset - before_offset
    return offset, 0.5 if frame_gap is not None and frame_gap >= LOW_RATE_FRAME_MS else 1.0


def _stream_casts(
    series_id: str,
    path: Path,
    games: set[tuple[str, str]],
    rosters: dict[tuple[str, str, str], str],
    cloud9_team_ids: set[str],
) -> Iterator[Cast]:
    if not path.is_file():
        raise RuntimeError(f"Ability supplement does not exist for matched series {series_id}")
    with _open_zstd_text(path) as handle:
        for line_number, line in enumerate(handle, 1):
            if not line.strip():
                continue
            try:
                record = json.loads(line)
            except json.JSONDecodeError as error:
                raise RuntimeError(f"Invalid JSONL in matched supplement at line {line_number}") from error
            if not isinstance(record, dict) or record.get("in_grid") is not True or record.get("quality") != "ok":
                continue
            record_series = str(record.get("series_id") or record.get("seriesId") or series_id)
            game_id = str(record.get("game_id") or record.get("gameId") or "")
            player_id = str(record.get("player_id") or record.get("playerId") or "")
            if (record_series, game_id) not in games:
                continue
            team_id = rosters.get((record_series, game_id, player_id))
            if team_id not in cloud9_team_ids:
                continue
            timing = _offset_and_weight(record)
            if timing is None:
                continue
            offset_ms, angular_weight = timing
            yield Cast(record_series, game_id, team_id, offset_ms, _heading(record), angular_weight)


def _phase_index(offset_ms: float) -> int | None:
    seconds = offset_ms / 1000
    for index, (start, end) in enumerate(PHASES):
        if start <= seconds < end or (index == len(PHASES) - 1 and seconds == end):
            return index
    return None


def _angle_delta(left: float, right: float) -> float:
    return abs((right - left + 180) % 360 - 180)


def _weighted_mean(values: list[tuple[float, float]]) -> float | None:
    total_weight = sum(weight for _, weight in values)
    if total_weight <= 0:
        return None
    return sum(value * weight for value, weight in values) / total_weight


def _aggregate(casts: list[Cast]) -> tuple[list[float], list[float], list[float]]:
    phase_counts = [0, 0, 0]
    phase_intervals: list[list[float]] = [[], [], []]
    phase_angles: list[list[tuple[float, float]]] = [[], [], []]
    all_intervals: list[float] = []
    all_angles: list[tuple[float, float]] = []

    grouped: dict[tuple[str, str, str], list[Cast]] = defaultdict(list)
    for cast in casts:
        grouped[(cast.series_key, cast.game_key, cast.team_key)].append(cast)

    for group in grouped.values():
        group.sort(key=lambda cast: cast.offset_ms)
        bursts: list[list[Cast]] = []
        for cast in group:
            if not bursts or cast.offset_ms - bursts[-1][-1].offset_ms > BURST_GAP_MS:
                bursts.append([cast])
            else:
                bursts[-1].append(cast)

        for burst in bursts:
            burst_start_ms = burst[0].offset_ms
            for cast in burst:
                phase = _phase_index(cast.offset_ms - burst_start_ms)
                if phase is not None:
                    phase_counts[phase] += 1
            for previous, cast in zip(burst, burst[1:]):
                gap = cast.offset_ms - previous.offset_ms
                if 0 < gap <= BURST_GAP_MS:
                    all_intervals.append(gap)
                    phase = _phase_index(cast.offset_ms - burst_start_ms)
                    if phase is not None:
                        phase_intervals[phase].append(gap)
                    if previous.heading_deg is not None and cast.heading_deg is not None:
                        contribution = (_angle_delta(previous.heading_deg, cast.heading_deg), cast.angular_weight)
                        all_angles.append(contribution)
                        if phase is not None:
                            phase_angles[phase].append(contribution)

    fallback_interval = statistics.median(all_intervals) if all_intervals else 1000.0
    fallback_angle = _weighted_mean(all_angles) or 0.0
    intervals = [statistics.median(values) if values else fallback_interval for values in phase_intervals]
    angles = [_weighted_mean(values) if values else fallback_angle for values in phase_angles]
    overall_rate = len(casts) / 60
    densities = [
        (count / (end - start)) / overall_rate if overall_rate > 0 else 0.0
        for count, (start, end) in zip(phase_counts, PHASES, strict=True)
    ]
    return intervals, [angle or 0.0 for angle in angles], densities


def build_profiles(data_dir: Path) -> list[dict[str, object]]:
    team_ids = _find_cloud9_teams(data_dir)
    games = _find_games(data_dir, team_ids)
    series_ids = {series_id for series_id, _ in games}
    supplements = _find_supplements(data_dir, series_ids)
    rosters = _find_rosters(data_dir)
    casts = [
        cast
        for series_id, path in supplements.items()
        for cast in _stream_casts(series_id, path, games, rosters, team_ids)
    ]
    if not casts:
        raise RuntimeError("No valid Cloud9 ability casts found")

    intervals, angles, densities = _aggregate(casts)
    profiles: list[dict[str, object]] = []
    for profile_id, name, tuning, hazard_weights in PROFILE_TUNINGS:
        phases = []
        for index, (start, end) in enumerate(PHASES):
            phases.append(
                {
                    "startSec": start,
                    "endSec": end,
                    "burstIntervalMs": round(max(250.0, min(BURST_GAP_MS, intervals[index] / tuning))),
                    "angularSpreadDeg": round(min(360.0, angles[index] * tuning), 2),
                    "density": round(max(0.0, densities[index] * tuning), 3),
                    "hazardWeights": hazard_weights,
                }
            )
        profiles.append({"id": profile_id, "name": name, "source": "grid-aggregate", "phases": phases})
    return profiles


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path)
    parser.add_argument("--output", type=Path, default=Path("src/data/waveProfiles.local.json"))
    return parser.parse_args()


def main() -> None:
    args = _parse_args()
    data_dir = args.data_dir or Path(os.environ.get("STL_DATA_DIR", "../stl-hackathon-2026-grid-starter"))
    profiles = build_profiles(data_dir)
    payload = (json.dumps(profiles, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    if len(payload) >= MAX_OUTPUT_BYTES:
        raise RuntimeError(f"Generated profile output is {len(payload)} bytes; limit is below {MAX_OUTPUT_BYTES}")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(payload)


if __name__ == "__main__":
    main()
