from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Dict, List, Tuple

# Hari libur nasional tetap dan kalender utama Indonesia (2025-2027)
FIXED_ID_HOLIDAYS: Dict[Tuple[int, int], str] = {
    (1, 1): "Tahun Baru Masehi",
    (5, 1): "Hari Buruh Internasional",
    (6, 1): "Hari Lahir Pancasila",
    (8, 17): "Hari Kemerdekaan RI",
    (12, 25): "Hari Raya Natal",
}

DATED_ID_HOLIDAYS: Dict[date, str] = {
    date(2026, 1, 16): "Isra Mikraj",
    date(2026, 2, 17): "Tahun Baru Imlek",
    date(2026, 3, 19): "Hari Suci Nyepi",
    date(2026, 3, 21): "Hari Raya Idul Fitri",
    date(2026, 3, 22): "Hari Raya Idul Fitri",
    date(2026, 4, 3): "Wafat Yesus Kristus",
    date(2026, 5, 14): "Kenaikan Yesus Kristus",
    date(2026, 5, 27): "Hari Raya Idul Adha",
    date(2026, 5, 31): "Hari Raya Waisak",
    date(2026, 6, 16): "Tahun Baru Islam",
    date(2026, 8, 25): "Maulid Nabi Muhammad SAW",
    date(2026, 12, 26): "Cuti Bersama Natal",
    date(2027, 1, 5): "Isra Mikraj",
    date(2027, 2, 6): "Tahun Baru Imlek",
    date(2027, 3, 9): "Hari Suci Nyepi",
    date(2027, 3, 10): "Hari Raya Idul Fitri",
    date(2027, 3, 11): "Hari Raya Idul Fitri",
    date(2027, 3, 26): "Wafat Yesus Kristus",
    date(2027, 5, 6): "Kenaikan Yesus Kristus",
    date(2027, 5, 17): "Hari Raya Idul Adha",
    date(2027, 5, 20): "Hari Raya Waisak",
    date(2027, 6, 6): "Tahun Baru Islam",
    date(2027, 8, 15): "Maulid Nabi Muhammad SAW",
}


def get_upcoming_demand_context(days_ahead: int = 7) -> Dict[str, object]:
    """
    Calculates an F&B demand multiplier for the upcoming N days in Asia/Jakarta (WIB)
    based on upcoming weekends (+25%) and Indonesian national holidays (+40%).
    """
    window = max(1, int(days_ahead))
    wib_now = datetime.now(timezone(timedelta(hours=7)))
    start_day = wib_now.date()

    total_weight = Decimal("0.00")
    weekend_days = 0
    holidays: List[str] = []

    for offset in range(1, window + 1):
        d = start_day + timedelta(days=offset)
        holiday_name = DATED_ID_HOLIDAYS.get(d) or FIXED_ID_HOLIDAYS.get((d.month, d.day))
        if holiday_name:
            total_weight += Decimal("1.40")
            holidays.append(f"{holiday_name} ({d.strftime('%d/%m')})")
        elif d.weekday() in (5, 6):
            total_weight += Decimal("1.25")
            weekend_days += 1
        else:
            total_weight += Decimal("1.00")

    multiplier = (total_weight / Decimal(str(window))).quantize(Decimal("0.01"))
    notes: List[str] = []
    if holidays:
        notes.append("Libur Nasional: " + ", ".join(holidays[:2]))
    if weekend_days > 0:
        notes.append(f"{weekend_days} hari akhir pekan")

    return {
        "multiplier": multiplier,
        "weekend_days": weekend_days,
        "holidays": holidays,
        "note": " & ".join(notes) if notes else "Hari kerja normal",
    }
