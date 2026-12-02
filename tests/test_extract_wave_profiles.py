import csv
import json
import math
import subprocess
import sys
import tempfile
import unittest
from compression import zstd
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[1]
EXTRACTOR = REPO_ROOT / "tools" / "extract_wave_profiles.py"


class ExtractWaveProfilesTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        self.data_dir = Path(self.temp_dir.name) / "grid"
        (self.data_dir / "meta").mkdir(parents=True)
        (self.data_dir / "val").mkdir()
        (self.data_dir / "val-ability-supplements").mkdir()
        self.output = Path(self.temp_dir.name) / "waveProfiles.local.json"

        self._write_csv(
            "meta/teams.csv",
            ["team_id", "title", "name", "other_names"],
            [
                {"team_id": "team-cloud9", "title": "val", "name": "Cloud9", "other_names": "C9"},
                {"team_id": "team-cloud9-gc", "title": "val", "name": "Unrelated", "other_names": "Cloud9 GC"},
                {"team_id": "team-wrong-title", "title": "lol", "name": "Cloud9", "other_names": ""},
                {"team_id": "team-other", "title": "val", "name": "Other", "other_names": ""},
            ],
        )
        self._write_csv(
            "meta/games.csv",
            ["series_id", "game_id", "title", "session_valid", "team1_id", "team2_id"],
            [
                {"series_id": "series-fast", "game_id": "game-fast", "title": "val", "session_valid": "TRUE", "team1_id": "team-cloud9", "team2_id": "team-other"},
                {"series_id": "series-slow", "game_id": "game-slow", "title": "val", "session_valid": "1", "team1_id": "team-other", "team2_id": "team-cloud9-gc"},
                {"series_id": "series-no-supplement", "game_id": "game-no-supplement", "title": "val", "session_valid": "true", "team1_id": "team-cloud9", "team2_id": "team-other"},
                {"series_id": "series-invalid", "game_id": "game-invalid", "title": "val", "session_valid": "false", "team1_id": "team-cloud9", "team2_id": "team-other"},
                {"series_id": "series-other-title", "game_id": "game-other-title", "title": "lol", "session_valid": "true", "team1_id": "team-cloud9", "team2_id": "team-other"},
            ],
        )
        self._write_csv(
            "val/series.csv",
            ["series_id", "ability_supplement"],
            [
                {"series_id": "series-fast", "ability_supplement": "true"},
                {"series_id": "series-slow", "ability_supplement": "val-ability-supplements/series-slow.jsonl.zst"},
                {"series_id": "series-no-supplement", "ability_supplement": "false"},
                {"series_id": "series-invalid", "ability_supplement": "val-ability-supplements/series-invalid.jsonl.zst"},
                {"series_id": "series-other-title", "ability_supplement": ""},
            ],
        )
        self._write_csv(
            "meta/rosters.csv",
            ["series_id", "game_id", "player_id", "team_id"],
            [
                {"series_id": "series-fast", "game_id": "game-fast", "player_id": "player-fast", "team_id": "team-cloud9"},
                {"series_id": "series-fast", "game_id": "game-fast", "player_id": "player-other", "team_id": "team-other"},
                {"series_id": "series-slow", "game_id": "game-slow", "player_id": "player-slow", "team_id": "team-cloud9-gc"},
                {"series_id": "series-invalid", "game_id": "game-invalid", "player_id": "player-invalid", "team_id": "team-cloud9"},
            ],
        )

        fast_records = [
            self._cast("series-fast", "game-fast", "player-fast", 185_000, 200, 0),
            self._cast("series-fast", "game-fast", "player-fast", 189_000, 200, 60),
            self._cast("series-fast", "game-fast", "player-fast", 189_000, 200, 80),
            self._cast("series-fast", "game-fast", "player-fast", 200_000, 200, 30),
            self._cast("series-fast", "game-fast", "player-fast", 210_000, 200, 45),
            self._cast("series-fast", "game-fast", "player-fast", 222_000, 200, 90),
            self._cast("series-fast", "game-fast", "player-fast", 230_000, 200, 105),
            self._cast("series-fast", "game-fast", "player-fast", 187_000, 200, 170, in_grid=False),
            self._cast("series-fast", "game-fast", "player-fast", 188_000, 200, 175, quality="bad"),
            self._cast("series-fast", "game-fast", "player-other", 190_000, 200, 180),
        ]
        slow_records = [
            self._cast("series-slow", "game-slow", "player-slow", 306_000, 1_000, 0),
            self._cast("series-slow", "game-slow", "player-slow", 310_000, 1_000, 120),
        ]
        invalid_records = [self._cast("series-invalid", "game-invalid", "player-invalid", 12_000, 200, 180)]
        self._write_zstd("series-fast", fast_records)
        self._write_zstd("series-slow", slow_records)
        self._write_zstd("series-invalid", invalid_records)

    def _write_csv(self, relative_path: str, fieldnames: list[str], rows: list[dict[str, str]]) -> None:
        with (self.data_dir / relative_path).open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(rows)

    @staticmethod
    def _cast(
        series_id: str,
        game_id: str,
        player_id: str,
        offset_ms: int,
        sample_gap_ms: int,
        angle_deg: float,
        *,
        in_grid: bool = True,
        quality: str = "ok",
    ) -> dict[str, object]:
        radians = math.radians(angle_deg)
        return {
            "series_id": series_id,
            "game_id": game_id,
            "player_id": player_id,
            "map_name": "SECRET_MAP",
            "agent_name": "SECRET_AGENT",
            "in_grid": in_grid,
            "quality": quality,
            "frame_before": {"offset_ms": offset_ms - sample_gap_ms, "position": {"x": 1234, "y": 5678}},
            "frame_after": {"offset_ms": offset_ms, "position": {"x": 2345, "y": 6789}},
            "interpolated": {
                "offset_ms": offset_ms,
                "view": {"x": math.cos(radians), "y": math.sin(radians)},
                "position": {"x": 3456, "y": 7890},
            },
        }

    def _write_zstd(self, series_id: str, records: list[dict[str, object]]) -> None:
        payload = "".join(json.dumps(record) + "\n" for record in records).encode()
        path = self.data_dir / "val-ability-supplements" / f"{series_id}.jsonl.zst"
        path.write_bytes(zstd.compress(payload))

    def _run_extractor(self) -> list[dict[str, object]]:
        result = subprocess.run(
            [sys.executable, str(EXTRACTOR), "--data-dir", str(self.data_dir), "--output", str(self.output)],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(self.output.read_text(encoding="utf-8"))

    def test_extracts_six_schema_valid_aggregate_profiles_under_size_limit(self) -> None:
        profiles = self._run_extractor()

        self.assertEqual(len(profiles), 6)
        self.assertLess(self.output.stat().st_size, 15 * 1024)
        self.assertEqual(len({profile["id"] for profile in profiles}), 6)
        for profile in profiles:
            self.assertEqual(set(profile), {"id", "name", "source", "phases"})
            self.assertEqual(profile["source"], "grid-aggregate")
            self.assertEqual(
                [(phase["startSec"], phase["endSec"]) for phase in profile["phases"]],
                [(0, 15), (15, 40), (40, 60)],
            )
            for phase in profile["phases"]:
                self.assertEqual(
                    set(phase),
                    {"startSec", "endSec", "burstIntervalMs", "angularSpreadDeg", "density", "hazardWeights"},
                )
                self.assertGreater(phase["burstIntervalMs"], 0)
                self.assertTrue(math.isfinite(phase["angularSpreadDeg"]))
                self.assertGreaterEqual(phase["angularSpreadDeg"], 0)
                self.assertLessEqual(phase["angularSpreadDeg"], 360)
                self.assertTrue(math.isfinite(phase["density"]))
                self.assertGreaterEqual(phase["density"], 0)
                self.assertTrue(phase["hazardWeights"])
                self.assertLessEqual(
                    set(phase["hazardWeights"]),
                    {"sweepBeam", "pulseRing", "crossfireVector", "staticFogZone"},
                )
                self.assertTrue(all(math.isfinite(weight) and weight >= 0 for weight in phase["hazardWeights"].values()))

    def test_filters_invalid_records_and_downweights_one_hz_angular_contributions(self) -> None:
        profiles = self._run_extractor()
        early_spreads = [profile["phases"][0]["angularSpreadDeg"] for profile in profiles]

        # Valid 5 Hz contribution is 60 degrees (weight 1); valid 1 Hz contribution
        # is 120 degrees (weight 0.5), so the unscaled aggregate is 80 degrees.
        self.assertAlmostEqual(sum(early_spreads) / len(early_spreads), 80.0, places=1)
        self.assertGreater(sum(profile["phases"][0]["density"] for profile in profiles) / len(profiles), 2.1)

    def test_output_leaks_no_grid_identifiers_names_or_coordinates(self) -> None:
        self._run_extractor()
        output_text = self.output.read_text(encoding="utf-8")

        for forbidden in (
            "series_id", "game_id", "player_id", "team_id", "map_name", "agent_name",
            "series-fast", "game-fast", "player-fast", "team-cloud9",
            "SECRET_MAP", "SECRET_AGENT", '"x"', '"y"', "position", "view",
        ):
            self.assertNotIn(forbidden, output_text)


if __name__ == "__main__":
    unittest.main()
