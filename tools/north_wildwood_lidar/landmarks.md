# North Wildwood landmark models

These 26 site models are visual interpretations of the buildings at the survey dates. They supply the detailed 3D map, its exports and the selected-building flood illustration. Elevations, geometry and wall finishes are illustrative. They are unsuitable for design, surveying or assessing flood risk. They do not alter the water surface, gauges, terrain, floor estimates, flood records or reported building heights. The overview and fallback continue to use the existing generalized inventory.

## Geometry and evidence

- The primary observations are USGS southern New Jersey airborne LiDAR distributed by [NOAA Digital Coast](https://coast.noaa.gov/dataviewer/). [Tile URLs and checksums](sources.json) identify the [2019](https://www.fisheries.noaa.gov/inport/item/63238), [2020](https://www.fisheries.noaa.gov/inport/item/66979) and [2022](https://www.fisheries.noaa.gov/inport/item/70177) flights. The new roof and facade polygons were drawn in local metric frames from those returns. Existing mapping records provide click identifiers only.
- The site centers use municipal block and lot references in the existing New Jersey Office of GIS parcel inventory. Coordinates use NAD83(2011) UTM zone 18N and NAVD88 metres. The local axes follow the street grid, with a separate rotation at St. Demetrios. The first two numbers in each transform are metres from the map origin. The remaining four transform the two site axes into projected map coordinates.
- The ground value uses the median ground-classified elevation around the roof mass. Roof breaks, eaves and ridge elevations were estimated using cross sections, local medians and changes in roof return density. This is a manual interpretation. A survey does not establish a building’s current condition, and some sites have incomplete later coverage.
- The references below support identification and selected architectural details. They do not establish every opening. Window counts, placement, doors, railings, finishes, lettering, occluded walls, rooftop equipment and small trim are estimates unless specifically documented. No third-party photos, photo textures, logos, Google imagery or new map tiles are embedded in these models. The references apply to this addition only.
- [Geometry](../../assets/3d/landmarks.js) and [materials](../../assets/3d/landmark-facades.js) are source code. The roof worker replaces coincident records before upload. Aliases resolve to a single model. Distinct school and motel wings retain separate flood identities. Standalone selection and the WebGL pass share the same indexed vertices and texture coordinates. The model controls are local to the building renderer.

## Site references

| Site | Reference | Modeling notes |
| --- | --- | --- |
| City Hall | [Municipal roof packet, view and plan](https://northwildwood.com/wp-content/uploads/2024/12/AgendaPacket.pdf#page=52) | Atlantic Avenue brickwork, pilasters, entrance arch, landing and stepped crest. The roof field is inside the parapet. |
| Police headquarters | [Police contact](https://nwpd.org/contact) | Separate L-shaped mass facing 10th Avenue behind City Hall. The canopy and windows are inferred. |
| Community Center | [Cape May County](https://capemaycountynj.gov/facilities/facility/details/North-Wildwood-Senior-Center-2) | Brick perimeter wing and raised gymnasium. The county image identifies the frontage. |
| Margaret Mace School | [School](https://www.mmace.com/) and [exterior](https://www.homes.com/school/north-wildwood-nj/margaret-mace-elementary-school/zv9bkn6x3xmgp/) | Pale brick, classroom banks, projecting entrance, double-height rear section, pitched gym and separately selectable annex. |
| Hereford Inlet Lighthouse | [Architectural description](https://www.historic-structures.com/nj/north_wildwood/hereford_lighthouse1.php) and [visitor guide](https://wildwoodsnj.com/attraction/hereford-inlet-lighthouse/) | Crossed gables, paired windows, stick trim, porch braces and a square tower. Gallery from 2019. The lantern and cap use 2020 and 2022 returns. |
| Wildwood Catholic Academy | [School](https://www.wildwoodcatholicacademy.org/) and [exterior](https://en.wikipedia.org/wiki/Wildwood_Catholic_Academy) | Separate elevations for the classroom bar, end wings and stepped tower. |
| Fire Headquarters | [Station directory](https://northwildwood.com/public-safety/fire-department/) and [study p. 27](https://wildwoodcrest.org/pressdocuments/Fire-EMS%20Consolidation%20Study%20-%20March%202022.pdf#page=27) | Five garage bays and low ridge. Bay spacing, finishes and antenna are estimates. |
| Volunteer Fire Company No. 1 | [Study p. 28](https://wildwoodcrest.org/pressdocuments/Fire-EMS%20Consolidation%20Study%20-%20March%202022.pdf#page=28) | Three apparatus bays and a curved roof behind a front parapet. |
| Anglesea Volunteer Fire Company | [Study p. 28](https://wildwoodcrest.org/pressdocuments/Fire-EMS%20Consolidation%20Study%20-%20March%202022.pdf#page=28) | Separate four-bay and two-bay sections, side extension. |
| St. Demetrios | [Church](https://www.stdemetriosnewjersey.com/) and [local directory](https://sunbythesea.com/ww/wp-content/uploads/2023/11/SUN-HOL23-WEB-1.pdf#page=30) | Angled local frame, green pitched roofs and small raised belfry. |
| St. Simeon’s by-the-Sea | [Diocese](https://dioceseofnj.org/church/north-wildwood-st-simeons-by-the-sea/) and [local directory](https://sunbythesea.com/ww/wp-content/uploads/2023/11/SUN-HOL23-WEB-1.pdf#page=30) | Folded sanctuary roof and adjoining gable wings. |
| North Wildwood United Methodist | [Church history](https://northwildwoodumc.com/history/) and [exterior](https://www.gnjumc.org/news/north-wildwood-adds-105k-to-foundation-investment/) | Cross gables, red brick and front steeple. |
| Christ the King | [Church](https://www.christthekingwildwood.org/) | 301 Atlantic building group with intersecting ridges. Finish and openings are illustrative. |
| Anglesea Pub | [History](https://www.theangleseapub.com/about) and [frontage](https://dotheshore.com/content/the-story-of-anglesea-pub-from-janitor-to-owner-ireland-to-north-wildwood/) | Tall hip, lower wing, shaded porch and projecting awnings. |
| Keenan’s Irish Pub | [Operator](https://wildisland.wixsite.com/keenansnew) | Mixed roof heights with green-trimmed entrance. |
| Acropolis Oceanfront Resort | [Operator](https://www.acropolisoceanfront.com/contact) | Bowed oceanfront with stepped balcony runs and inland stair projection. |
| Aloha Oceanfront Motel | [Operator](https://www.alohaoceanfrontmotel.com/contact/) | Three-story pool frontage and lower projection. |
| Athens II Motor Inn | [Operator](https://www.athensiimotorinn.com/) | Angled roof levels, pool-facing balconies and lower front volume. |
| Condor Motel | [Room descriptions](https://www.condormotel.com/rooms-rates) | Poolside and office wings, connecting lift and turquoise rail details. |
| Matador Oceanfront Resort | [Operator](https://matadoroceanfrontresort.com/) and [building account](https://wildwoodmotels.blogspot.com/2011/11/matador-motel.html) | Four levels in the west wing, lower perpendicular wing, parking and upper deck. |
| Florentine Family Motel | [Operator](https://florentinemotel.com/Contact/contact-us.htm) and [architecture](https://doowopcity.wordpress.com/2022/08/29/the-mcm-exterior-of-florentine-family-motel/) | Different two- and three-story runs with independent selection of the smaller wing. |
| Montego Bay Resort | [Location](https://wildwoodsnj.com/accommodation/montego-bay-resort/) and [suites](https://www.montegobayresortnj.com/portfolio/family-suite-ocean-view) | Boardwalk frontage, six-level hotel and inland wing surrounding an open court. |
| 1900 Boardwalk | [Property profile](https://www.homes.com/building/1900-boardwalk-north-wildwood-nj/b-fnc1dpd4586l7/) | Ten levels, projecting wings, elevator housing and raised terrace. Pool outline is approximate. |
| Gateway 26 | [Visitor guide](https://wildwoodsnj.com/attraction/gateway-26/) | Diagonal storefront, marquee and curved southern hall roof. Interior shops are generalized. |
| American Inn | [Gallery](https://americaninn.com/gallery/) and [building account](https://wildwoodmotels.blogspot.com/2012/01/american-inn-formerly-lou-booth-motel.html) | Three levels along the beach, cantilevered ends and lower wing with roof deck. |
| ACME Markets | [Store directory](https://local.acmemarkets.com/nj/north-wildwood/2400-delaware-ave.html) | Stepped commercial box, front canopy and rear service volumes. Glazing and doors inferred. |

Run `node tools/test_north_wildwood_landmarks.mjs` from the repository root to check the landmark meshes, texture coordinates and click identities.
