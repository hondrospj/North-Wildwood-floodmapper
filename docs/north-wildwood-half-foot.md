# North Wildwood half-foot flood preview

Open Flood Data help in the mapper and select **Open the half-foot flood preview**. The preview displays equilibrium flood connectivity at a selectable NAVD88 water level. It does not include the operational mapper’s tide replay, drainage history, road routing, or developed-land admission adjustments. Keep it labeled as a preview until those behaviors are rebuilt and validated at half-foot spacing.

## Terrain and storage

The terrain is the original 5-foot South New Jersey LiDAR elevation DEM bilinearly sampled at 0.5 feet. The supplied bulkhead and developed masks retain their input footprints; their checksums are in the [terrain manifest](../assets/half-foot/data/terrain-provenance.json). The four-neighbor graph retains a 2.00-ft NAVD88 source threshold and the existing 101-square-foot minimum source area. At 0.5 feet that is 404 cells. The half-foot graph is rebuilt at the finer resolution. Its inputs do not include the inferred gutter candidates.

The dataset covers 21,860 × 28,240 cells, including 246,996,800 valid terrain cells. The preview stores 1,364 content-addressed, lossless WebP tiles across five scales, totaling 18,201,642 tile bytes. The same dataset serves all water levels. The renderer reads tiles in view, colors the tiles and encodes them as lossless WebP in a worker, and limits the decoded terrain cache to 24 tiles. At zoom 20 and closer, each rendered pixel corresponds to one half-foot model cell. A point query uses the native grid at any zoom.

The three bytes of a terrain pixel pack unsigned 10-bit ground (bits 0–9) and connection stage (bits 10–19), in NAVD88 decifeet plus 301. Zero means no terrain or connection. Bits 20 and 21 mark developed terrain and qualified source. All stored terrain WebP tiles are lossless and opaque. Entirely empty tiles have no file. Visible flood tiles use transparency for dry cells.

## Gutter observations

The [city engineer range table](../assets/half-foot/north-wildwood-city-gutter-ranges.csv) records eight avenue flow-line elevation ranges published by the city. The [city draft map](https://northwildwood.com/flood-map/) gives ranges rather than individual surveyed coordinates. Its flood thresholds and estimated cross-street results are separate from the flow-line elevations.

The [candidate table](../assets/half-foot/north-wildwood-gutter-candidates.csv) contains 3,476 estimates from the 2019 classified NOAA/USGS ground returns and 855 from NOAA’s 2022 coastal collection. The table preserves the position and elevation of a measured return near each inferred gutter. It also contains the gutter and crown estimates, cross-street side and offset, sample count, and source tile. The [source manifest](../assets/half-foot/north-wildwood-gutter-provenance.json) includes raw public tile URLs and hashes. Use it to distinguish survey-supported observations from interpreted features, especially along roads reconstructed since acquisition.

The median estimated crown-to-gutter difference was 7.5 inches in 2019 and 7.1 inches in 2022. Both collections identified 705 pairs at matching locations within two feet laterally. In 669 pairs the two estimated gutter heights agreed within a quarter foot. That is a repeatability check, and an as-built survey is still needed to confirm gutter inverts before applying them to the flood model.

## Build

Run the following with the existing North Wildwood source DEM and aligned bulkhead and developed masks. GDAL, NumPy and Pillow are required for the raster pipeline. The optional gutter sampler also uses SciPy, laspy with lazrs, and pyproj.

```sh
python tools/prepare_north_wildwood_half_foot.py \
  --dem /path/to/unconditioned-5ft-dem.tif --hard /path/to/bulkhead-1ft.tif \
  --developed /path/to/developed-1ft.tif --output /path/to/build/terrain
c++ -std=c++17 -O3 $(gdal-config --cflags) tools/north_wildwood_hydraulic_graph.cpp \
  -o /path/to/build/connectivity $(gdal-config --libs)
/path/to/build/connectivity --dem /path/to/build/terrain/terrain.tif \
  --hard /path/to/build/terrain/bulkhead.tif --developed /path/to/build/terrain/developed.tif \
  --output /path/to/build/graph --connectivity-only
python tools/pack_north_wildwood_half_foot.py --graph /path/to/build/graph \
  --output assets/half-foot/data
```
