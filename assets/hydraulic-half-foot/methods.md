# North Wildwood terrain and bulkheads

The flood mapper uses a 0.5-foot terrain and tidal-connection grid in New Jersey State Plane coordinates (EPSG:6527), with elevations in feet NAVD88. The grid was computed from the original 2019 South Jersey five-foot LiDAR DEM by bilinear interpolation. The web map and depth clicks use the same sample in each five-foot square. Each sample comes from half-foot row 5, column 5 of its ten-by-ten block (zero-based).

## Where water can enter

The project's hard-structure inventory contains nine line parts totaling 8,122.5 feet. Its model uses a nominal 21-foot corridor and an assumed 7.5-foot crest NAVD88. Terrain already above the assumed crest retains its higher elevation. The width allows adjacent mapped segments to overlap. The parts with coincident ends and endpoints 10.7 and 12.3 feet apart connect inside the existing barrier footprint. Other separate line ends remain open where continuity is unverified. The [modeled centerlines](bulkheads.geojson) are available separately from the default map.

The native model finds the lowest tide level that can reach each half-foot cell along shared edges. Source components are at or below 2.0 feet NAVD88 and cover at least 101 square feet. Each sample retains the ground and the connection elevation from that same native cell. Developed land follows the mapper's stage- and phase-dependent admission rule. Previously routed public-road feeder exceptions may contribute only after there is a connected native water path. Falling-tide depth uses the earlier routed crests and the existing street drainage and retention model.

North Wildwood's municipal inventory reports 45 city-owned outfalls. A receiving-water name and a discharge point cannot establish which side of a bulkhead a pipe drains, its invert elevations or whether a tide flap allows reverse flow. Pipe exchange remains unparameterized pending those records. [City watershed inventory, 2025](https://northwildwood.com/wp-content/uploads/2026/01/City-of-North-Wildwood-Watershed-Inventory-Report-2025.pdf#page=11)

The [native terrain provenance](terrain-provenance.json) identifies the DEM and both masks by checksum. The [five-foot reporting manifest](manifest.json) identifies the checksummed half-foot tile release and road mask. The graph has 246,996,800 valid half-foot terrain cells, including 694,168 bulkhead cells. The reporting raster has 2,469,968 valid five-foot samples.
