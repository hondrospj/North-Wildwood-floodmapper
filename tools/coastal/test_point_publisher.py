"""Exercise scheduled publication and recovery locally, without storage credentials."""
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import TestCase, main
from unittest.mock import Mock, patch

import clock
from publish import sha


def encoded(obj):
    return json.dumps(obj).encode()


def digest(blob):
    return sha(blob)[:24].lower()


class PointPublication(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.scratch = Path(tmp.name)
        now = datetime.now(timezone.utc)
        issue = now.replace(hour=now.hour//6*6, minute=0, second=0, microsecond=0)
        start = issue+timedelta(hours=1)
        self.forecast = {
            "sourceType": "SHORELYSAFE_V41_WEIGHTED_ECMWF_103_PATHS", "sourceCycleUtc": issue.isoformat(),
            "weatherPaths":103, "sourceCsvSha256":"a"*64, "sourceDatum":"MLLW", "mapDatum":"NAVD88",
            "hours":[None]*144,"scenarioForecasts":{k:{"hours":[None]*144} for k in ("mean","lowEnd","highEnd")},
            "issuedUtc": start.isoformat(), "forecastStartUtc": start.isoformat(),
            "forecastEndUtc": (start + timedelta(hours=143)).isoformat(),
        }
        self.query = b"original depth table"
        self.block = b"point forecast block"
        scenarios = ("mean", "lowEnd", "highEnd")
        self.folder = "cycles/" + digest(b"run") + "/"
        self.pack = {
            "town": "north", "run": digest(b"run"), "folder": self.folder,
            "gridId": digest(b"grid"), "groupId": digest(b"groups"),
            "queryWidth": 768, "queryHeight": 1, "forecast": self.forecast,
            "frames": {f"{s}/{int(start.timestamp()) + step * 900}": {"query": digest(self.query)}
                       for s in scenarios for step in range(573)},
        }
        self.index = {
            "version": 1, "run": self.pack["run"], "gridId": self.pack["gridId"],
            "groupId": self.pack["groupId"], "forecastStartUtc": start.isoformat(),
            "steps": 573, "blockSize": 2048, "scenarios": {s: [digest(self.block)] for s in scenarios},
        }
        self.key = self.folder + "points-v1.json"
        self.storage = {"current.json": encoded(self.pack)}
        self.zone = Mock()
        self.zone.read.side_effect = self.storage.get
        self.zone.request.return_value = self.query
        self.zone.store.side_effect = self.storage.__setitem__
        self.run = Mock(side_effect=self.build)
        self.enterContext(patch.object(clock, "runner", return_value=self.run))
        self.disk = self.enterContext(patch.object(clock.shutil, "disk_usage",
                                                    return_value=SimpleNamespace(free=1024**3)))
        self.stage = self.enterContext(patch.object(clock, "stage", return_value=self.pack))
        self.release = self.enterContext(patch.object(clock, "release"))

    def build(self, executable, script, directory, *args):
        if script.name == "forecast_source.cjs":
            directory.write_bytes(encoded(self.forecast))
        elif script.name == "build_raster_catalog.cjs":
            directory.mkdir()
            (directory / "current.json").write_bytes(encoded(self.pack))
        elif script.name == "point_series.cjs":
            files = directory / "files"
            self.assertEqual((files / (digest(self.query) + ".png")).read_bytes(), self.query)
            (files / (digest(self.block) + ".png")).write_bytes(self.block)
            (directory / "points-v1.json").write_bytes(encoded(self.index))

    def test_repair_without_rendering_or_moving_pointer(self):
        clock.produce(self.zone, scratch=self.scratch)
        self.stage.assert_not_called()
        self.release.assert_not_called()
        self.zone.request.assert_called_once_with("GET", self.folder + digest(self.query) + ".png", cdn=True)
        self.assertEqual([call.args[0] for call in self.zone.store.call_args_list],
                         [self.folder + digest(self.block) + ".png", self.key])
        self.assertEqual(self.storage["current.json"], encoded(self.pack))
        self.assertEqual(self.storage[self.key], encoded(self.index))
        self.assertEqual(list(self.scratch.iterdir()), [])
        # A subsequent same-issue check should not download or rebuild any PNG.
        clock.produce(self.zone, scratch=self.scratch)
        self.assertEqual(self.zone.request.call_count, 1)
        self.assertEqual(self.zone.store.call_count, 2)

    def test_reject_corrupt_input_before_build(self):
        self.zone.request.return_value = b"corrupted"
        with self.assertRaisesRegex(ValueError, "checksum mismatch"):
            clock.repair_points(self.zone, scratch=self.scratch)
        self.run.assert_not_called()
        self.zone.store.assert_not_called()

    def test_no_index_on_race_or_upload_failure(self):
        def advance(key, data):
            self.storage["current.json"] = encoded(dict(self.pack, run=digest(b"new")))
        self.zone.store.side_effect = advance
        with self.assertRaisesRegex(RuntimeError, "Forecast changed"):
            clock.repair_points(self.zone, scratch=self.scratch)
        self.assertEqual(self.zone.store.call_count, 1)
        self.assertNotIn(self.key, self.storage)
        self.storage["current.json"] = encoded(self.pack)
        self.zone.store.side_effect = OSError("upload failed")
        with self.assertRaisesRegex(OSError, "upload failed"):
            clock.repair_points(self.zone, scratch=self.scratch)
        self.assertNotIn(self.key, self.storage)

    def test_reject_foreign_index(self):
        self.storage[self.key] = encoded(dict(self.index, run=digest(b"other")))
        with self.assertRaisesRegex(ValueError, "Incompatible"):
            clock.repair_points(self.zone, scratch=self.scratch)
        self.zone.store.assert_not_called()

    def test_full_render_keeps_disk_guard(self):
        self.storage.clear()
        with self.assertRaisesRegex(RuntimeError, "Insufficient disk space"):
            clock.produce(self.zone, scratch=self.scratch)
        self.stage.assert_not_called()
        self.release.assert_not_called()

    def test_failed_points_preserve_previous_complete_release(self):
        self.storage.clear()
        self.disk.return_value.free = 6 * 1024**3
        def fail_points(node, script, *args):
            if script.name == "point_series.cjs":
                raise RuntimeError("unavailable")
            self.build(node, script, *args)
        self.run.side_effect = fail_points
        with self.assertRaisesRegex(RuntimeError, "unavailable"):
            clock.produce(self.zone, scratch=self.scratch)
        self.release.assert_not_called()
        self.zone.store.assert_not_called()


if __name__ == "__main__":
    main()
