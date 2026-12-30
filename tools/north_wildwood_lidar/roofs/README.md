# North Wildwood roof reconstruction

Open the mapper in 3D, enable Buildings and zoom to street scale (zoom 15.25 or closer). Facades and roofs appear automatically. The town overview keeps the original level extrusions. The detailed layer loads once on demand. It uses the same true-scale depth buffer and vertical datum as the water and has no effect on flood depths, parcel associations or first floors.

Of 4,622 original records, 41 are nearly coincident duplicates. The model draws the other 4,581 locations. At 225 locations the surveys did not support a height. The renderer uses the original footprints and separate display estimates for these locations. Another 37 retain an estimated height with a level cap. The remaining 4,319 have checked roof surfaces.

| Surface | Buildings |
| --- | ---: |
| Multiple local planes | 2,518 |
| Gable | 1,280 |
| Low slope | 337 |
| Hip | 145 |
| Single slope | 39 |

## Evidence and limits

1. The primary source is the [existing North Wildwood LiDAR archive](../README.md) covering 2019, 2020 and 2022. The input GeoJSON fixes the identity, height, point-cloud year and mapped plan outline. The interior sampling pass rejects adjacent buildings, points below the roof region and isolated returns. Each occupied 25 cm cell contributes one observation.
2. The second source is [NJ Office of GIS 2020 natural-color orthoimagery](https://nj.gov/njgin/edata/imagery/), sampled from 15 local JPEG extracts. The [image manifest](ortho.json) lists exact request extents and SHA-256 hashes. The North Wildwood Flood Mapper project created this derivative by measuring image gradients, estimating local roof displacement, sampling color and generating geometry. The derivative differs from original NJOGIS data. NJOGIS provides the source as is, without warranty. See the [state data policy](https://geoapps.nj.gov/njgin/documents/NJGIN_Disclaimer.pdf).
3. Elevated and lower returns bracket an edge in small strips. The camera correction uses other nearby buildings to infer a direction and displacement per metre of height. The target does not vote on its own correction. This is a local approximation. For near-rectangular plans, all four sides must have support, multiple edges must agree with the imagery, and footprint, spacing and containment checks must pass before adjusting a roof envelope. Only 130 envelopes changed. The underlying plan polygons and their existing associations stay intact. Image color is an approximation and wall material is illustrative.
4. The fit compares a level surface, a single plane, asymmetric gables, hips and an adaptive triangle network. A spatial subset is kept out of parameter fitting and used for selection and validation. The final triangles are independently sampled at those points using barycentric coordinates. These residuals measure internal consistency, not absolute accuracy. They omit rejected returns, unobserved parts, later alterations and unsampled features. The median building-level absolute residual was 0.04 m over accepted models, compared with 0.82 m for level caps, using the same points.
5. These two overhead sources cannot establish exact window locations, sizes, materials or counts. The detailed renderer adds windows automatically in the map and its 3D exports. Their spacing uses wall lengths and available story and foundation metadata. Do not use these graphics to identify openings or for design, insurance, surveying or other safety decisions.

## Offline reproduction

Use the environment and verified point index from the [height build](../README.md). The new working directory must not already exist. No imagery requests are made by the script. The default reuses the reviewed derivative edge measurements and color samples in alignment.json.gz. To repeat that step too, add --ortho followed by a local directory containing the 15 original JPEGs, named by each manifest key plus .jpg. Use Pillow 12.3.0 for that optional step.

```sh
PROJ_NETWORK=OFF OPENBLAS_NUM_THREADS=1 python3 -B tools/north_wildwood_lidar/roofs/reconstruct.py /tmp/nww-rebuild /tmp/nww-roofs
node tools/test_north_wildwood_roof_surfaces.mjs
```

The builder checks the uncompressed deployed bytes and produces a per-ID geometry.csv. The compressed file contains roof vertices, triangle indices, wall segment coordinates and representative color. The worker checks the digest, IDs, ranges, count and index bounds before replacing the overview rendering. The renderer uses original IDs for picking and maintains a separate graphics context for export. The modeled windows are never a source of measurements.

## Display estimates

Run `python3 infill.py` with Shapely 2.2 to reproduce the `roofSurfaces.infill` entries in the town profile. Each entry stores the estimated height in metres, roof color, ridge rise and roof triangle indices. The estimator uses the median height above the foundation of up to nine similar buildings, ranked by size, occupancy and distance within a story group. Regular small buildings may receive a gable. Other footprints use constrained triangles to preserve setbacks. These estimates and the inferred windows are for visualization only. Survey heights, first floors and flood calculations remain unchanged.
