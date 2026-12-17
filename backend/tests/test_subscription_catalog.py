from datetime import datetime

from app.services.subscription_service import add_months, get_subscription_catalog


def test_subscription_catalog_has_editable_month_and_year_prices():
    catalog = get_subscription_catalog()
    assert catalog["currency"] == "IDR"
    assert catalog["plans"]
    assert all("1" in plan["prices"] and "12" in plan["prices"] for plan in catalog["plans"])


def test_add_months_handles_end_of_month():
    assert add_months(datetime(2026, 1, 31), 1) == datetime(2026, 2, 28)

