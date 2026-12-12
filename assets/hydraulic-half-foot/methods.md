# North Wildwood terrain and bulkheads

The flood mapper uses a 0.5-foot terrain and tidal-connection grid in New Jersey State Plane coordinates (EPSG:6527), with elevations in feet NAVD88. The grid was computed from the original 2019 South Jersey five-foot LiDAR DEM by bilinear interpolation. The web map and depth clicks use the same sample in each five-foot square. Each sample comes from half-foot row 5, column 5 of its ten-by-ten block (zero-based).

## Where water can enter

The project's hard-structure inventory contains nine line parts totaling 8,122.5 feet. Its model uses a nominal 21-foot corridor and an assumed 7.5-foot crest NAVD88. Terrain already above the assumed crest retains its higher elevation. The width allows adjacent mapped segments to overlap. The parts with coincident ends and endpoints 10.7 and 12.3 feet apart connect inside the existing barrier footprint. Other separate line ends remain open where continuity is unverified. The [modeled centerlines](bulkheads.geojson) are available separately from the default map.

The native model finds the lowest tide level that can reach each half-foot cell along shared edges. Candidate low terrain extends over at least 101 square feet at or below 2.0 feet NAVD88. Only candidates inside confirmed tidal source areas supply water to the model. Each sample retains the ground and the connection elevation from that same native cell. Developed land follows the mapper's stage- and phase-dependent admission rule. Previously routed public-road feeder exceptions may contribute only after there is a connected native water path. Falling-tide depth uses the earlier routed crests and the existing street drainage and retention model.

North Wildwood's municipal inventory reports 45 city-owned outfalls. A receiving-water name and a discharge point cannot establish which side of a bulkhead a pipe drains, its invert elevations or whether a tide flap allows reverse flow. Pipe exchange remains unparameterized pending those records. [City watershed inventory, 2025](https://northwildwood.com/wp-content/uploads/2026/01/City-of-North-Wildwood-Watershed-Inventory-Report-2025.pdf#page=11)

The [native terrain provenance](terrain-provenance.json) identifies the DEM and both masks by checksum. The [five-foot reporting manifest](manifest.json) identifies the checksummed half-foot tile release and road mask. The graph has 246,996,800 valid half-foot terrain cells, including 694,168 bulkhead cells. The reporting raster has 2,469,968 valid five-foot samples.

### Tidal boundary and reproducible rebuild

Low terrain starts flooding only when the native grid can reach a tidal water source. Sources are qualified low cells in the interior of a mapped ocean or bay, plus three reviewed water-side locations. The ocean/bay mask uses the Census 2025 Cape May County area-water polygons with a 40-foot shoreline inset. Two supplemental locations represent exposed Atlantic swash on the survey-era beach. A third represents the tidal slough that enters under the highway bridge. The original low-terrain mask misses part of that narrow channel. Its water-side sample is about 174 feet upstream of the bridge opening. Each supplemental location admits only original low-water candidates within eight feet. Beach nourishment in summer 2024 moved the Atlantic waterline. The boundary locations describe the 2019 terrain used here. [City beach-monitoring report](https://northwildwood.com/wp-content/uploads/2025/08/AgendaPacket-1.pdf#page=18) [Reviewed source coordinates](reviewed-open-shore.geojson) · [County water polygons](https://www2.census.gov/geo/tiger/TIGER2025/AREAWATER/tl_2025_34009_areawater.zip)

The native solver starts from those five-foot sample locations on the conditioned half-foot DEM. At each shared cell edge it propagates the higher of the current entry stage and the neighboring ground. A basin receives the lowest entry stage of all possible paths. The five-foot map and point query read the same central half-foot cell. As a control, the build first runs the same solver with the original low-area sources and checks the result against every original reporting pixel. The manifest records the counts and input hashes.

To reproduce, run the existing native tile packer into a new directory, then run the boundary calculation. The two commands below assume a GDAL installation with C++ headers, along with GDAL's Python bindings, NumPy, SciPy and Pillow.

```sh
c++ -O3 -std=c++17 $(gdal-config --cflags) tools/marine_half_foot.cpp -o /tmp/marine_half_foot $(gdal-config --libs)
python tools/route_north_wildwood_tides.py --catalog /path/to/unmodified/packed-grid --terrain /path/to/conditioned/terrain.tif --water /path/to/tl_2025_34009_areawater.zip --open-shore assets/hydraulic-half-foot/reviewed-open-shore.geojson --router /tmp/marine_half_foot --output assets/hydraulic-half-foot
```

The [native first-tide GeoTIFF](north-wildwood-first-tide-0p5ft.tif) contains the revised half-foot connection stages. The [archived equilibrium preview](../half-foot/) shows the earlier source assumptions for comparison.
