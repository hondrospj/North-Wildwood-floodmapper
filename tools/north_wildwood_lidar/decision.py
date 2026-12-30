"""Conservative roof release rules. No story extrapolation or borrowing heights."""


def supported(rec):
    return (
        rec.get("n", 0) >= 12
        and 1.85 <= rec["height"] <= 65
        and rec["coverage"] >= 0.55
        and min(rec["extent"]) >= 0.55
        and rec["support"] >= 4
        and rec["ratio"] >= 0.25
        and rec["single"] >= 0.45
        and rec["sectors"] >= 3
        and rec["groundCells"] >= 12
        and rec["groundRange"] <= 1.5
    )
