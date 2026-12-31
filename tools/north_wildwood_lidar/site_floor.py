"""North Wildwood site-specific occupied-floor data, in feet NAVD88."""

# Shore Fitness at 10th, 1003 New Jersey Ave, parcel 0507_210_3.
# Project-supplied floor elevation. The neighboring 1005 parcel is separate.
def apply_site_floor(p):
    if p["footprintId"] != "34009_63710":
        return
    if p["buildingId"] != "87F72632+346-7-7-7-7" or p.get("parcelId", "0507_210_3") != "0507_210_3":
        raise ValueError("Review the 1003 New Jersey Avenue footprint association")
    floor = 5.50
    ground = p["localGroundNavd88Ft"]
    if not 0 < ground <= floor:
        raise ValueError("Review the gym ground datum before deriving its floor rise")
    # The flood reader derives the floor from ground + effective rise. Keep
    # the original NSI height and NSI-only elevation available for provenance.
    p.setdefault("nsiFoundationHeightFt", p["foundationHeightFt"])
    p["foundationHeightFt"] = round(floor - ground, 2)
    p["modeledFirstFloorNavd88Ft"] = floor
    p["method"] = "siteSpecifiedFirstFloorNavd88"
