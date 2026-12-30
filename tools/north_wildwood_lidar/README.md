# North Wildwood building measurements

The 2026-12-30 release contains a separate plan polygon and stable ID for each of the 4,622 original records. The overview draws level tops at estimated roof heights. See [detailed roofs and facades](roofs/README.md) for the street-scale model. A roof can extend beyond the walls. These historical estimates are unsuitable for construction, elevation certification, flood insurance or establishing floor levels.

## Interpreting the layer

| Source | Heights used |
| --- | ---: |
| [2019 survey](https://www.fisheries.noaa.gov/inport/item/63238) | 1,934 |
| [2020 survey](https://www.fisheries.noaa.gov/inport/item/66979) | 453 |
| [2022 survey](https://www.fisheries.noaa.gov/inport/item/70177) | 2,010 |
| Unresolved | 225 |

The public renderer hides 41 nearly identical overlapping source records with matching roof heights. Their measurements remain available under their original IDs. This leaves 4,356 structures with survey heights and 225 with display-only estimates. Heights for those 225 remain unknown in the survey inventory. The inventory stores height and plan dimensions, survey year and review flags separately from the flood popups. Matched NSI records retain their original first-floor data. A roof selection without a matching structure never borrows a nearby building's ID.

* NOAA Digital Coast distributes the 23 COPC LAZ files listed in [sources.json](sources.json). The build checks tile contents, point counts and coordinate systems. Plan coordinates are NAD83(2011) / UTM 18N and elevations are NAVD88, both in metres. GeoJSON lacks a WGS84 realization. The horizontal transformation assumes G1762 at each acquisition epoch. This affects registration and is a source of uncertainty. LAS elevations are used without a second datum shift.
* The estimator masks adjacent structures, samples ground returns in a surrounding band and gives each occupied metre cell one vote. It tests roof returns for local plane support. The 97th percentile of the supported elevations minus median grade gives the relative height. A second estimator uses inset first returns and ground 0.9–6 m away. Both estimators use the same point cloud. Agreement is a consistency check only.
* The most recent qualifying survey is preferred. Checks include ground coverage, roof coverage, later conflicting returns, different years and available construction dates. Unresolved heights stay null even if the inventory contains a story count. Review flags include weak edge coverage, multiple roof levels and uneven ground. Historical buildings may have changed since the last survey.
* Plan length and width are the long and short sides of a minimum-area oriented rectangle. Polygon area excludes cutouts. Local projection scale is removed and 1 ft equals 0.3048 m. The build adjusts 222 outlines using the denser 2019 survey. Four edges must be bracketed by elevated and lower returns. Changes are rejected if they introduce overlaps or change structure membership or parcel associations. The other 4,400 outlines retain the source OSM/Daylight geometry. Decimal places indicate numerical precision only.
* Terrain, buildings and water use the same 1× display scale. The build leaves the hydraulic grids, first-floor elevations, depth calculations and projection bands alone.

## Reproduce the release

Use the repository at this release, Python 3.14 and a new output directory. Run from the repository root. The previous published application commit must be available locally. The rebuild never writes to the checked-in map.

```sh
python3 -m venv /tmp/nww-lidar-env
. /tmp/nww-lidar-env/bin/activate
python3 -m pip install -r tools/north_wildwood_lidar/requirements.txt
git show 878d5122ea2729e5bd235836e8d74edcda5fab7b:assets/3d/NorthWildwoodBuildings3D.geojson > /tmp/nww-before.geojson
```

Download the exact public URLs in the manifest into a survey folder. Put the 2019 files under laz, 2020 under laz-2020 and 2022 under laz-2022. Use the original file names. Then run the following with the survey path in place of /path/to/survey.

```sh
OPENBLAS_NUM_THREADS=1 python3 tools/north_wildwood_lidar/rebuild.py /tmp/nww-before.geojson /path/to/survey /tmp/nww-rebuild
node tools/test_north_wildwood_lidar.mjs
```

The output directory contains the rebuilt GeoJSON, measurements.csv and intermediate checks by survey. The CSV includes candidate heights by epoch before final selection, the second estimate, flags and the representative ID for suppressed duplicates. The validator independently recomputes area on the ellipsoid and enumerates convex hull edge orientations to check both dimensions. It checks all IDs, protected attributes, valid geometry, the city limit and overlaps. Reproduction requires byte equality with the released GeoJSON. Library, platform and datum-grid differences can change rounding and require review.
