# North Wildwood building profiles

Only the assembled site uses this feature. Run `python3 tools/coastal/assemble.py <site>/index.html` with the release files and selected observation snapshot already in place, followed by `python3 tools/coastal/history/check.py <site>/building-history-v1.json`. The profile index loads on demand. The tide portion refreshes on every Pages assembly. The original UI and hydraulic lookup tables remain immutable.

## Construction dates

Use the [2026 and 2025 NJ MOD-IV real property files](https://www.nj.gov/treasury/taxation/lpt/statdata.shtml), Cape May County, district 0507. The fixed-width year is positions 416–419. From this directory run `python3 buildings.py CURRENT_ROLL PRIOR_ROLL` with GDAL Python and NumPy installed. Only identifiers, inferred construction year, attribution codes and elevations are deployed. No owner fields are used.

The join checks block, lot, unit, location, consistent condo years, and unanimous subdivision years. For retired IDs, `address-links.json` comes from `addresses.py CURRENT_ROLL RESPONSE_FILES...` with [NJOGIS address points](https://services2.arcgis.com/XVOqAjTOJ5P6ngMu/arcgis/rest/services/AddressPoints/FeatureServer/0). Use active addresses in municipality 885328, geometry in EPSG:4326, fields OBJECTID, FULLADDR, INC_MUNI and STATUS. The December 2026 snapshot used an envelope of −74.824, 38.981, −74.78, 39.025, ordered by OBJECTID in pages of 2,000. The match requires a unique normalized tax address association in the same base block.

Tax years can describe a whole parcel, conversions or redevelopment. An undated building shows site history. A roof without an NSI ID uses median ground around its interior point. Only near-complete, unique parcel containment allows a parcel year there. The NSI neighborhood median year is never used. For a parcel, ranked cell thresholds are the greater of tidal admission and ground plus 0.10 ft. These are static thresholds, not storm simulations.

## Observations

`timeline.py` selects distinct local peaks with at least 0.20 ft prominence, six hours apart within contiguous source segments. It breaks at missing samples. Published crests replace daily peaks, giving priority to local city data. Before October 2007 it uses NOAA Lewes with the canonical gauge correction and [NOAA Atlantic City](https://tidesandcurrents.noaa.gov/stationhome.html?id=8534720) hourly observations in NAVD88 only on missing days. Rebuild the latter with `atlantic.py` from an empty cache directory. Subsequent observations come from the mapper's city/Stone Harbor composite including its flagged reconstructions. Coverage measures available sample time including interpolated values. Missing days, different tidal regimes and changes in terrain, connections, barriers and floor elevations limit inference. No observation demonstrates actual damage or water entry.

## Projections

Run `python3 variability.py` with NumPy. The original expected counts are unchanged. Reference years prior to 2026 require at least 90% coverage and 600 peaks. Each complete qualifying year has equal weight. Normalize tide heights to the 2026 baseline using the existing fitted trend and annualize to the model's 705 tides per year.

The [NOAA Cape May 2022 station series](https://api.tidesandcurrents.noaa.gov/dpapi/prod/webapi/product/slr_projections.json?units=metric&station=8536110&report_year=2022) supplies year, lower, central and upper heights in cm. Treat the spread as a likely range (17th and 83rd percentiles), interpolate in time, subtract starting spreads and retain nondecreasing uncertainty. Use separate normal scales below and above the central trajectory at 128 equally spaced probability midpoints, crossed with each tide year. The trend-only scenario varies the tide year alone. Compute the 2.5th and 97.5th percentiles of annual counts, retain the original confidence limits if wider, and round outward to whole events. This is a conditional model envelope, not a calibrated property-specific probability. It excludes unknown building and infrastructure changes, elevation errors and changes in storm climatology.
