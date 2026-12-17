# North Wildwood offline flood images

This port uses the Highlands forecast equations, storage release rules, admission curve,
85 hourly levels over exactly 84 hours, and 337 samples per scenario. It keeps
the local 01411360 USGS gauge, 8535581 forecast station and town thresholds in config.json.
The model estimates tidal flooding. It does not predict rainfall, gate operations or pump performance.

## Terrain and depth

The frozen inputs are derived from the municipal conditioned query grid and local
admission sills (hydraulic-half-foot).
The one-time route.cpp pass subdivides each reporting cell into 5 by 5 subcells.
It interpolates elevations while retaining the local sill as a hard lower bound.
Only tidal source cells can initiate the four-neighbor flood. Ground, entry,
outlet, and road travel are sampled together at the earliest admission, then
lowest terrain. The result is 2186 by 2824 nominal five-foot cells.
Interpolation does not add survey detail. No Highlands storm inlets are imported.
Existing municipal sills include only the controls represented in their sources.
Separate pressure flow through undocumented or unmapped grates is excluded.

The SHA-256 digests in grid/grid.json guard little-endian int16 ground, entry,
outlet (tenths of a foot NAVD88) and reference travel seconds in routes.gz.
masks.gz stores road, developed and land flags in bits 0, 1 and 2. A missing height
is -32768. The unreachable value is 32767. The runtime smooths developed fraction
over the same 45-foot neighborhood as Highlands and applies the same travel scaling.

## Six-hour release

Use Node 24 with npm ci in this directory, Python 3.11+ and requests.
Run node test.cjs to check all three traces. Use python3 clock.py from
an authorized publisher with BUNNY_STORAGE_PASSWORD in its environment.
The Mac publisher instead uses its dedicated Keychain account. No secret
is sent to a browser, included in source, or passed to the image renderer.
The gauge initialization uses up to 25 hours of measurements and drops
disconnected observations. A missing or outdated series starts storage dry.

Each forecast image originates as indexed PNG. Both lossless WebP and the PNG
fallback are saved after a decoded pixel comparison. For a clicked pixel, the
RGB group ID indexes its paired numeric PNG. The first two bytes are big-endian
thousandths of a foot. Only the offline builder runs the storage model.

A complete new cycle is uploaded into cycles/RUN before current.json switches.
One older run is kept briefly for open sessions. Incomplete or stale input does
not advance the pointer. The initial Past library is generated with
python3 archive.py north OUTPUT. Its 1,757 keys cover -5.0 to 20.0 feet
NAVD88 by tenths for rising, crest, four ebb amounts and peak-only records.
Past measurements select representative images. The retired forecast is never
substituted for measured history. Run python3 verify_remote.py to test the live
CDN manifests, scenario clock, terrain identity, PNG checksums and WebP headers.

## Point forecasts

For each North Wildwood cycle, `clock.py` runs `node point_series.cjs DIRECTORY`
on the verified query PNGs. It copies the same depth bytes into 2,048-column
PNGs with one row per quarter hour and one column per group. Each scenario
has 337 rows. The cycle's `points-v1.json` lists these images by SHA-256 prefix.
The publisher uploads and verifies the images before publishing their index.
This step does not change the water model, clock, forecast or original images.

The chart checks the run, grid, group map, start time, dimensions and file
digest. It uses the existing query tables if the optional files are unavailable
or fail validation. The map and parcel calculations keep using their original
tables. Run `node test.cjs` for reader tests and `node test_point_series_builder.cjs`
with the renderer's dependencies installed for the byte comparison.
