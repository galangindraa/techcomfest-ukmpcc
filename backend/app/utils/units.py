from decimal import Decimal


def convert_quantity(quantity: Decimal, from_unit: str, to_unit: str) -> Decimal:
    """
    Converts quantity between compatible units.
    Supports weight (kg <-> gram) and volume (liter <-> ml).
    Falls back to original quantity if units match or cannot be converted.
    """
    f = (from_unit or "").strip().lower()
    t = (to_unit or "").strip().lower()
    if f == t or not f or not t:
        return quantity

    # Weight
    if f == "kg" and t in ("gram", "gr", "g"):
        return quantity * Decimal("1000")
    if f in ("gram", "gr", "g") and t == "kg":
        return quantity / Decimal("1000")

    # Volume
    if f in ("liter", "l") and t in ("ml", "mililiter"):
        return quantity * Decimal("1000")
    if f in ("ml", "mililiter") and t in ("liter", "l"):
        return quantity / Decimal("1000")

    return quantity
