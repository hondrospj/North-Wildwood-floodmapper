# North Wildwood offline flood images

This port uses the Highlands forecast equations, storage release rules, admission curve,
144 hourly leads from the model issue and 573 quarter-hour samples per scenario. It keeps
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
has 573 rows. The cycle's `points-v1.json` lists these images by SHA-256 prefix.
The publisher uploads and verifies the images before publishing their index.
This step does not change the water model, clock, forecast or original images.

The chart checks the run, grid, group map, start time, dimensions and file
digest. It uses the existing query tables if the optional files are unavailable
or fail validation. The map and parcel calculations keep using their original
tables. Run `node test.cjs` for reader tests and `node test_point_series_builder.cjs`
with the renderer's dependencies installed for the byte comparison.

## Open-water depths

The assembled mapper embeds grid/open-water.gz, an aligned 2,186 × 2,824
little-endian uint32 grid. The lower 16 bits store thousandths of a foot
below NAVD88 zero. The upper 16 bits are zero for direct sources or give
the verified water routing group in delayed channel segments.
Zero retains the municipal query. The positive cells are a nearest-cell
sample of the saved 3 m NOAA NCEI CUDEM 2018 v2 Wildwoods grid, using
ncei19_n39x00_w075x00_2018v2 and ncei19_n39x25_w075x00_2018v2. The input
surveys can be older than the tile release. This is an estimate for
visualization only, unsuitable for navigation or emergency decisions.

Run build_open_water.py with the positive-down Wildwoods-Depth-ft-NAVD88.tif
and 91227de34be172960c158e3e.png from a published North Wildwood cycle
to reproduce the bed. The assembler checks the decompressed digest and the
reader requires the matching grid, ground and group IDs. The included cells have no land, development or
road flags and have valid bathymetry. They are either direct tidal sources
with a nonpositive sill or open-water segments with a finite travel time
and identical −3.5 ft placeholder ground, entry and outlet levels. For the
latter the reader recovers the routed surface from the published group
depth plus the original ground. A dry routed cell stays dry. All remaining cells retain
the published coastal model. Parcel summaries count wet cells and report
the deepest cell across the modeled parcel, including any channel water
inside its boundary. A parcel maximum does not indicate depth at a building.
Routing sills and road impact thresholds are unchanged.

For these source cells the browser uses the published NAVD88 surface minus
the historical bed, clamped at zero, for the layer, export, click and time
series. Observed and modeled views use the selected catalog stage. The
display datum is applied only to the tide label. Open water and flooded land
use the same depth colors. The darkest blue represents 5 ft and deeper.
Point readings and charts retain the full depth. The public chart bypasses grouped numeric
blocks for direct tidal sources. For delayed segments, it keeps the original
bytes in cache and applies the bed once when reading each depth. A missing frame does not become a zero-depth reading.

## North Wildwood 3D exports

Open **Export Map** and choose **3D View** for an animated GIF, a single PNG,
or a ZIP of PNGs. Drag the preview to pan. The buttons below it zoom, rotate,
tilt and restore the starting view. With the preview focused, use the arrow
keys to pan, + and − to zoom, Shift with the arrows to rotate or tilt, and
Home to reset. Switching between 2D and 3D keeps each view until you reset
or close the dialog. Adjusting the preview leaves the main map in place.

The preview starts at the current 3D angle. A flat map starts the 3D export
at 60° and respects any explicit choice to hide buildings. **Map View** keeps
the camera framing. Other layouts crop the center, with a separate footer.

The coastal assembler includes export-scene.js and export-3d.js in the
versioned profile renderer. The extra MapLibre instance holds the camera
still while the existing export logic selects each time and flood raster.
The interactive map remains at its selected time. Both 2D and 3D exports omit
temporary road flood highlights because they describe only the current
interactive frame. Street names remain available. Use node tools/coastal/test.cjs
for the frame and cleanup checks. Test the assembled page for preview,
download, cancellation and switching back to 2D.

The export dialog is assembled only for this application. Its preview
controller uses the shared map and time selectors. The map, time and file
format come first. **Continue To Layout** opens the aspect, interval, speed
and area controls. The expand control enlarges the preview without changing
the output size. Escape returns to the settings.

The optimized Leaflet capture copies the rendered panes in z order and
retains each flood image's world-file transform. Satellite tiles and
unsupported layers use the original DOM capture. Both paths draw a common
ShorelySafe footer in output pixel coordinates. Only the discarded GIF
palette sample is reduced. PNG and GIF files retain the requested dimensions.
For a visual check, compare the same forecast hour with road labels, parcels
and satellite imagery, then switch to 3D and verify a multi-hour GIF.
