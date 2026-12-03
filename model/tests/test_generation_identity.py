#!/usr/bin/env python3
"""Exercise generation reuse/validation on tiny fixtures without running ANUGA."""
from __future__ import annotations

import argparse
import ast
import contextlib
import copy
import io
import json
import math
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest import mock

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "model/src"))
import cache_contract as cache
import publish_bunny as publisher
from output_replacement import recover_directory
import run_pipeline as pipeline
import validate_products as validator

CYCLE = "20261026T0000Z"
ORIGINAL = json.loads((ROOT / "model/config/north_wildwood.json").read_text())


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2) + "\n")


def record(root, path):
    return {"path": path.relative_to(root).as_posix(), "bytes": path.stat().st_size,
            "sha256": cache.sha256_file(path)}


def make_fixture(root):
    config = copy.deepcopy(ORIGINAL)
    for name in ("prepare_terrain.py", "run_anuga.py", "render_physics.py", "frame_alignment.py", "validate_products.py",
                 "output_replacement.py", "cache_contract.py"):
        target = root / "model/src" / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / "model/src" / name, target)
    terrain = []
    for key in ("computationalDem", "displayDem", "bulkheadMask"):
        target = root / config["terrain"][key]
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(b"tiny identity fixture; not a hydraulic raster")
        terrain.append(target)
    write_json(root / "model/cache/terrain_manifest.json", {
        "configSha256": cache.terrain_config_fingerprint(config),
        "builderSha256": cache.sha256_file(root / "model/src/prepare_terrain.py"),
        "inputs": {"dem": record(root, terrain[0])},
        "outputs": {str(i): record(root, p) for i, p in enumerate(terrain)},
        "tileFingerprints": [record(root, terrain[0])],
    })
    frames = [{"timeUtc": f"2026-10-26T04:{minute:02d}:00Z", "secondsFromModelStart": minute * 60,
               "navd88M": 1., "navd88Ft": 1. / .3048} for minute in (0, 15)]
    guidance = {"cycleId": CYCLE, "scenarios": {s: frames for s in config["petss"]["scenarios"]}}
    write_json(root / "model/state/latest_petss.json", guidance)
    for scenario in config["petss"]["scenarios"]:
        simulation = cache.simulation_identity(root, config, guidance, scenario)
        rendered = cache.render_identity(root, config, simulation)
        run = root / "model/runs" / CYCLE / scenario
        public = run / "public"
        public.mkdir(parents=True)
        write_json(run / "run_manifest.json", {
            "status": "complete", "cycleId": CYCLE, "scenario": scenario,
            "simulationIdentity": simulation, "output": {"frameCount": 2, "intervalSeconds": 900},
            "qualitySummary": {"maximumSpeedMps": .1},
            "domain": {"triangleCount": 1, "openBoundaryEdgeCount": 1},
        })
        # Only the pipeline's availability check reads these sentinel files.
        hydraulic = run / "hydraulic"
        hydraulic.mkdir()
        (hydraulic / "stage_centroid_m.npy").write_bytes(b"not executed")
        (hydraulic / "mesh.npz").write_bytes(b"not executed")
        write_json(hydraulic / "frame_statistics.json", [{"modelTimeSeconds": frame["secondsFromModelStart"]} for frame in frames])
        products = []
        for i, frame in enumerate(frames):
            files = {}
            for kind in ("visible", "impact", "query"):
                path = public / f"{i}-{kind}.png"
                values = np.array([[[0, 100 * (i + 1), 1]]], dtype=np.uint8) if kind == "query" else np.ones((1, 1), dtype=np.uint8)
                if kind == "visible":
                    values[:] = 3 + i  # 100 mm lies between 0.25 and 0.5 ft, 200 mm between 0.5 and 1 ft.
                Image.fromarray(values).save(path)
                files[kind] = record(public, path)
            products.append({"timeUtc": frame["timeUtc"], "modelTimeSeconds": frame["secondsFromModelStart"],
                "boundaryStageNavd88M": frame["navd88M"], "boundaryStageNavd88Ft": frame["navd88Ft"],
                "wetPixelCount": 1, "maximumDepthM": (i + 1) / 10, **files})
        write_json(public / "manifest.json", {
            "schema": "north-wildwood-physics-forecast-v2",
            "status": "complete", "cycleId": CYCLE, "scenario": scenario,
            "simulationIdentitySha256": simulation["sha256"], "renderIdentity": rendered,
            "frameCount": 2, "frameIntervalSeconds": 900, "frames": products,
            "visibleEncoding": {"breaksFt": [0.1, 0.25, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0]},
            "dailyMaximums": [{"dateLocal": "2026-10-26", **{k: products[-1][k] for k in ("visible", "impact", "query")}}],
            "image": {"width": 1, "height": 1, "crs": "EPSG:3857", "coordinateSystem": "web-mercator",
                      "transform": [6378137 * math.radians(.04), 0, 6378137 * math.radians(-74.82), 0,
                                    6378137 * math.log(math.tan(math.pi/4 + math.radians(38.99)/2)) -
                                    6378137 * math.log(math.tan(math.pi/4 + math.radians(39.03)/2)),
                                    6378137 * math.log(math.tan(math.pi/4 + math.radians(39.03)/2))]},
            "boundsWgs84": [[38.99, -74.82], [39.03, -74.78]],
        })
    return config, guidance


def main_body(name, root, config_path):
    """Execute the real CLI body only up to its reuse/rejection boundary.

    ANUGA, rasterio and SciPy are deliberately unnecessary for these branches.
    No simulated or rendered output is produced by these tests.
    """
    tree = ast.parse((ROOT / "model/src" / name).read_text())
    main = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "main")
    ns = dict(argparse=argparse, Path=Path, ROOT=root, DEFAULT_CONFIG=config_path,
              json=json, np=np, math=math, shutil=shutil,
              simulation_identity=cache.simulation_identity, render_identity=cache.render_identity,
              identity_matches=cache.identity_matches, recover_directory=recover_directory, anuga=None)
    exec(compile(ast.Module(body=[main], type_ignores=[]), name, "exec"), ns)
    return ns["main"]


class GenerationIdentityTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.config, self.guidance = make_fixture(self.root)
        self.config_path = self.root / "model/config/current.json"
        write_json(self.config_path, self.config)
        for module in (pipeline, validator, publisher):
            patch = mock.patch.object(module, "ROOT", self.root)
            patch.start()
            self.addCleanup(patch.stop)

    def test_failed_atomic_write_preserves_state_and_removes_partial_file(self):
        destination = self.root / "state" / "latest.json"
        pipeline.atomic_json(destination, {"version": 1})
        previous = destination.read_bytes()
        with self.assertRaises(TypeError):
            validator.atomic_json(destination, {"invalid": object()})
        self.assertEqual(destination.read_bytes(), previous)
        self.assertEqual(list(destination.parent.iterdir()), [destination])

    def call_pipeline(self, config=None, publish=False, force=False, pointer=None):
        write_json(self.config_path, config or self.config)
        commands = []
        argv = ["run_pipeline.py", "--config", str(self.config_path), "--skip-fetch"]
        if not publish:
            argv.append("--no-publish")
        if force:
            argv.append("--force")
        with mock.patch.object(sys, "argv", argv), mock.patch.object(pipeline, "run_step", side_effect=lambda label, cmd: commands.append((label, cmd)) or 0.), mock.patch.object(pipeline, "remote_pointer", return_value=pointer or {}), contextlib.redirect_stdout(io.StringIO()):
            pipeline.main()
        return commands, json.loads((self.root / "model/state/last_pipeline.json").read_text())

    def validate(self, config=None):
        with contextlib.redirect_stdout(io.StringIO()):
            return [validator.validate_scenario(config or self.config, CYCLE, s) for s in self.config["petss"]["scenarios"]]

    def test_unchanged_reuse_and_actual_validator_acceptance(self):
        commands, status = self.call_pipeline()
        self.assertEqual(status["status"], "complete-local")
        self.assertEqual(len(commands), 1)
        self.assertIn("validate_products.py", commands[0][1][2])
        self.assertEqual(len(self.validate()), 3)

    def test_missing_cached_png_rebuilds_with_or_without_hydraulic_state(self):
        scenario = "mean"
        directory = self.root / "model/runs" / CYCLE / scenario
        public = directory / "public"
        manifest = json.loads((public / "manifest.json").read_text())
        image = public / manifest["frames"][0]["visible"]["path"]
        image.unlink()

        commands, _ = self.call_pipeline()
        simulations = [cmd for _, cmd in commands if "model/src/run_anuga.py" in cmd]
        renders = [cmd for _, cmd in commands if "model/src/render_physics.py" in cmd]
        self.assertEqual(simulations, [])
        self.assertEqual(len(renders), 1)
        self.assertIn("--force", renders[0])

        pipeline.discard_published_hydraulic_states(CYCLE, [scenario])
        commands, _ = self.call_pipeline()
        rebuilds = [cmd for _, cmd in commands if "model/src/run_anuga.py" in cmd or "model/src/render_physics.py" in cmd]
        self.assertEqual(len(rebuilds), 2)
        self.assertTrue(all("--force" in cmd for cmd in rebuilds))

    def test_custom_interval_products_validate_against_actual_solver_times(self):
        self.guidance["scenarios"] = {scenario: copy.deepcopy(curve) for scenario, curve in self.guidance["scenarios"].items()}
        for scenario, curve in self.guidance["scenarios"].items():
            curve.append({**curve[-1], "secondsFromModelStart": 1800, "timeUtc": "2026-10-26T04:30:00Z"})
            run = self.root / "model/runs" / CYCLE / scenario
            options = {"output_interval_seconds": 1800}
            simulation = cache.simulation_identity(self.root, self.config, self.guidance, scenario, options)
            run_manifest = json.loads((run / "run_manifest.json").read_text())
            run_manifest.update(runOptions=options, simulationIdentity=simulation)
            run_manifest["output"]["intervalSeconds"] = 1800
            write_json(run / "run_manifest.json", run_manifest)
            write_json(run / "hydraulic/frame_statistics.json", [{"modelTimeSeconds": 0}, {"modelTimeSeconds": 1800}])
            public = run / "public/manifest.json"
            manifest = json.loads(public.read_text())
            manifest.update(simulationIdentitySha256=simulation["sha256"], renderIdentity=cache.render_identity(self.root, self.config, simulation), frameIntervalSeconds=1800)
            manifest["frames"][-1].update(timeUtc="2026-10-26T04:30:00Z", modelTimeSeconds=1800)
            write_json(public, manifest)
        write_json(self.root / "model/state/latest_petss.json", self.guidance)
        self.assertEqual(len(self.validate()), 3)
        scenario = self.config["petss"]["scenarios"][0]
        public = self.root / "model/runs" / CYCLE / scenario / "public/manifest.json"
        manifest = json.loads(public.read_text())
        manifest["frames"][-1].update(timeUtc="2026-10-26T04:15:00Z", modelTimeSeconds=900)
        write_json(public, manifest)
        with self.assertRaisesRegex(RuntimeError, "interval"):
            self.validate()

    def test_all_five_audit_variants_invalidate_expected_stages(self):
        cases = ("friction", "solver", "domain", "builder", "render")
        for case in cases:
            with self.subTest(case=case):
                config = copy.deepcopy(self.config)
                builder = self.root / "model/src/run_anuga.py"
                original_builder = builder.read_text()
                if case == "friction": config["friction"]["developedManningN"] = .11
                if case == "solver": config["solver"]["flowAlgorithm"] = "DE1"
                if case == "domain": config["domain"]["meshCellM"] = 40.
                if case == "builder": builder.write_text(original_builder.replace('float(friction_config["openWaterManningN"])', 'float(friction_config["openWaterManningN"]) * 2.', 1))
                if case == "render": config["render"]["minimumWetDepthM"] = .5
                try:
                    commands, _ = self.call_pipeline(config)
                    simulations = [cmd for _, cmd in commands if "model/src/run_anuga.py" in cmd]
                    renders = [cmd for _, cmd in commands if "model/src/render_physics.py" in cmd]
                    self.assertEqual(len(simulations), 0 if case == "render" else 3)
                    self.assertEqual(len(renders), 3)
                    self.assertTrue(all("--force" in cmd for cmd in simulations))
                    if case == "render": self.assertTrue(all("--force" in cmd for cmd in renders))
                    with self.assertRaisesRegex(RuntimeError, "identity"):
                        self.validate(config)
                finally:
                    builder.write_text(original_builder)

    def test_force_rebuilds_unchanged_products(self):
        commands, _ = self.call_pipeline(force=True)
        rebuilds = [cmd for _, cmd in commands if "model/src/run_anuga.py" in cmd or "model/src/render_physics.py" in cmd]
        self.assertEqual(len(rebuilds), 6)
        self.assertTrue(all("--force" in cmd for cmd in rebuilds))

    def test_render_change_rebuilds_pruned_hydraulic_states(self):
        for scenario in self.config["petss"]["scenarios"]:
            shutil.rmtree(self.root / "model/runs" / CYCLE / scenario / "hydraulic")
        config = copy.deepcopy(self.config); config["render"]["minimumWetDepthM"] = .5
        commands, _ = self.call_pipeline(config)
        self.assertEqual(sum("model/src/run_anuga.py" in cmd for _, cmd in commands), 3)
        self.assertEqual(sum("model/src/render_physics.py" in cmd for _, cmd in commands), 3)

    def test_pruning_retains_statistics_and_revalidates_actual_products(self):
        self.validate()
        removed = pipeline.discard_published_hydraulic_states(CYCLE, self.config["petss"]["scenarios"])
        self.assertEqual(len(removed), 6)
        for scenario in self.config["petss"]["scenarios"]:
            hydraulic = self.root / "model/runs" / CYCLE / scenario / "hydraulic"
            self.assertEqual([path.name for path in hydraulic.iterdir()], ["frame_statistics.json"])
            self.assertTrue(pipeline.hydraulic_statistics_are_complete(CYCLE, scenario))
            self.assertFalse(pipeline.hydraulic_state_is_renderable(CYCLE, scenario))
        commands = []
        def execute(label, command):
            commands.append(command)
            self.assertIn("model/src/validate_products.py", command)
            self.validate()
            return 0.
        argv = ["run_pipeline.py", "--config", str(self.config_path), "--skip-fetch", "--no-publish"]
        with mock.patch.object(sys, "argv", argv), mock.patch.object(pipeline, "run_step", side_effect=execute), contextlib.redirect_stdout(io.StringIO()):
            pipeline.main()
        self.assertEqual(len(commands), 1)
        self.assertEqual(json.loads((self.root / "model/state/last_pipeline.json").read_text())["status"], "complete-local")

    def test_old_pruned_or_invalid_statistics_rebuild_before_validation(self):
        for kind in ("missing", "truncated", "malformed", "wrong_times"):
            with self.subTest(kind=kind):
                for scenario in self.config["petss"]["scenarios"]:
                    directory = self.root / "model/runs" / CYCLE / scenario / "hydraulic"
                    if directory.exists():
                        shutil.rmtree(directory)
                    if kind != "missing":
                        value = {"truncated": [{"modelTimeSeconds": 0}], "malformed": {},
                                 "wrong_times": [{"modelTimeSeconds": 0}, {"modelTimeSeconds": 450}]}[kind]
                        write_json(directory / "frame_statistics.json", value)
                    self.assertFalse(pipeline.hydraulic_statistics_are_complete(CYCLE, scenario))
                commands, _ = self.call_pipeline()
                runs = [cmd for _, cmd in commands if "model/src/run_anuga.py" in cmd]
                self.assertEqual(len(runs), 3)
                self.assertTrue(all("--force" in cmd for cmd in runs))
                self.assertEqual(sum("model/src/render_physics.py" in cmd for _, cmd in commands), 3)
                self.assertIn("model/src/validate_products.py", commands[-1][1])
                # A direct validator still fails closed until a real solver
                # rebuild replaces the missing/malformed prerequisite.
                with self.assertRaises((FileNotFoundError, RuntimeError, TypeError)):
                    self.validate()

    def test_validator_rejects_native_or_inconsistent_web_grid(self):
        path = self.root / "model/runs" / CYCLE / "mean/public/manifest.json"
        original = json.loads(path.read_text())
        for field, value in (("schema", "north-wildwood-physics-forecast-v1"), ("image", {**original["image"], "crs": "EPSG:6347"}),
                             ("boundsWgs84", [[38.98, -74.82], [39.03, -74.78]]), ("image", {**original["image"], "width": 2})):
            with self.subTest(field=field, value=value):
                write_json(path, {**original, field: value})
                with self.assertRaisesRegex(RuntimeError, "grid|georeferencing"):
                    self.validate()
        write_json(path, original)

    def test_renderer_implementation_change_invalidates_only_render(self):
        path = self.root / "model/src/render_physics.py"
        path.write_text(path.read_text().replace('"#7DF9FF"', '"#7DF9FE"', 1))
        commands, _ = self.call_pipeline()
        self.assertEqual(sum("model/src/run_anuga.py" in cmd for _, cmd in commands), 0)
        self.assertEqual(sum("model/src/render_physics.py" in cmd for _, cmd in commands), 3)
        with self.assertRaisesRegex(RuntimeError, "render identity"):
            self.validate()

    def test_boundary_and_terrain_content_changes_invalidate_same_cycle(self):
        for kind in ("boundary", "terrain"):
            with self.subTest(kind=kind):
                if kind == "boundary":
                    guidance = copy.deepcopy(self.guidance)
                    guidance["scenarios"]["mean"][0]["navd88M"] += .1
                    write_json(self.root / "model/state/latest_petss.json", guidance)
                else:
                    write_json(self.root / "model/state/latest_petss.json", self.guidance)
                    (self.root / self.config["terrain"]["bulkheadMask"]).write_bytes(b"changed terrain")
                commands, _ = self.call_pipeline()
                self.assertTrue(any("model/src/run_anuga.py" in cmd for _, cmd in commands))
                with self.assertRaisesRegex(RuntimeError, "identity"):
                    self.validate()

    def test_direct_runner_reuses_only_matching_effective_arguments(self):
        main = main_body("run_anuga.py", self.root, self.config_path)
        argv = ["run_anuga.py", "--config", str(self.config_path), "--petss", str(self.root / "model/state/latest_petss.json")]
        with mock.patch.object(sys, "argv", argv), contextlib.redirect_stdout(io.StringIO()) as output:
            main()
        self.assertIn("Completed matching run", output.getvalue())
        for override in (("--mesh-cell-m", "40"), ("--constant-stage-m", "9"), ("--threads", "1"), ("--output-interval-seconds", "300")):
            with self.subTest(override=override), mock.patch.object(sys, "argv", argv + list(override)):
                with self.assertRaisesRegex(RuntimeError, "--force"):
                    main()
        self.assertTrue((self.root / "model/runs" / CYCLE / "mean/public/manifest.json").is_file())

    def test_direct_renderer_reuses_only_matching_render_settings(self):
        main = main_body("render_physics.py", self.root, self.config_path)
        argv = ["render_physics.py", "--config", str(self.config_path), "--petss", str(self.root / "model/state/latest_petss.json")]
        with mock.patch.object(sys, "argv", argv), contextlib.redirect_stdout(io.StringIO()) as output:
            main()
        self.assertIn("Completed matching render", output.getvalue())
        config = copy.deepcopy(self.config)
        config["render"]["minimumWetDepthM"] = .5
        write_json(self.config_path, config)
        with mock.patch.object(sys, "argv", argv), self.assertRaisesRegex(RuntimeError, "--force"):
            main()
        config["friction"]["developedManningN"] = .11
        write_json(self.config_path, config)
        with mock.patch.object(sys, "argv", argv), self.assertRaisesRegex(RuntimeError, "Rebuild the simulation"):
            main()

    def test_legacy_manifests_without_identities_fail_closed(self):
        path = self.root / "model/runs" / CYCLE / "mean/run_manifest.json"
        manifest = json.loads(path.read_text()); manifest.pop("simulationIdentity"); write_json(path, manifest)
        commands, _ = self.call_pipeline()
        self.assertTrue(any("model/src/run_anuga.py" in cmd for _, cmd in commands))
        with self.assertRaisesRegex(RuntimeError, "identity"):
            self.validate()

    def test_published_shortcut_requires_current_effective_identities(self):
        identities = cache.product_identities(self.root, self.config, self.guidance)
        pointer = {"status": "complete", "cycleId": CYCLE, "productIdentitySha256ByScenario": identities}
        write_json(self.root / "model/state" / f"published_{CYCLE}_pointer.json", pointer)
        commands, status = self.call_pipeline(publish=True, pointer=pointer)
        self.assertEqual(commands, [])
        self.assertEqual(status["status"], "skipped-current")
        config = copy.deepcopy(self.config); config["friction"]["developedManningN"] = .11
        commands, status = self.call_pipeline(config, publish=True, pointer=pointer)
        self.assertEqual(status["status"], "complete")
        self.assertEqual(sum("model/src/run_anuga.py" in cmd for _, cmd in commands), 3)

    def test_publication_rejects_stale_validation_or_changed_manifests(self):
        results = self.validate()
        identities = cache.product_identities(self.root, self.config, self.guidance)
        validation = {"scenarios": results, "productIdentitySha256ByScenario": identities}
        self.assertEqual(publisher.validate_publication_inputs(self.config, self.guidance, CYCLE, validation), identities)
        config = copy.deepcopy(self.config); config["render"]["minimumWetDepthM"] = .5
        with self.assertRaisesRegex(RuntimeError, "stale"):
            publisher.validate_publication_inputs(config, self.guidance, CYCLE, validation)
        path = self.root / "model/runs" / CYCLE / "mean/public/manifest.json"
        manifest = json.loads(path.read_text()); manifest["extra"] = "changed after validation"; write_json(path, manifest)
        with self.assertRaisesRegex(RuntimeError, "changed since validation"):
            publisher.validate_publication_inputs(self.config, self.guidance, CYCLE, validation)

    def test_dependencies_and_identity_record_tampering_invalidate(self):
        expected = cache.simulation_identity(self.root, self.config, self.guidance, "mean")
        changed = copy.deepcopy(expected); changed["friction"]["developedManningN"] = .11
        self.assertFalse(cache.identity_matches(changed, expected))
        with mock.patch.object(cache, "dependency_versions", return_value={"anuga": "different-engine"}):
            self.assertNotEqual(expected["sha256"], cache.simulation_identity(self.root, self.config, self.guidance, "mean")["sha256"])

    def test_unknown_anuga_package_version_uses_conda_build_identity(self):
        path = self.root / "conda-meta/anuga-fixture.json"
        write_json(path, {"version": "3.3.0", "build": "build-a", "build_number": 0})
        with mock.patch.object(cache.metadata, "version", return_value="0.0.0+unknown"), mock.patch.object(cache.sys, "prefix", str(self.root)):
            before = cache.dependency_versions(("anuga",))
            write_json(path, {"version": "3.3.0", "build": "build-b", "build_number": 1})
            self.assertNotEqual(before, cache.dependency_versions(("anuga",)))
            self.assertEqual(before["anuga"]["version"], "3.3.0")


if __name__ == "__main__":
    unittest.main()
