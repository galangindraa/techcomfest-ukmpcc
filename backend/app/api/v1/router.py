from fastapi import APIRouter
from app.api.v1 import (
    admin,
    ai,
    auth,
    branches,
    delivery,
    finance,
    fraud,
    health,
    inventory,
    notifications,
    payments,
    pos,
    reporting,
    store,
    subscriptions,
    suppliers,
    tenants,
    upload,
    whatsapp,
    attendance,
    vouchers,
    customers,
)

api_v1_router = APIRouter()

# Health endpoints
api_v1_router.include_router(health.router)

# Authentication & User Management
api_v1_router.include_router(auth.router)

# Multi-Tenant & Membership Management
api_v1_router.include_router(tenants.router)
api_v1_router.include_router(branches.router)
api_v1_router.include_router(customers.router)

# Core Business Modules
api_v1_router.include_router(inventory.router)
api_v1_router.include_router(pos.router)
api_v1_router.include_router(vouchers.router)
api_v1_router.include_router(payments.router)
api_v1_router.include_router(finance.router)
api_v1_router.include_router(reporting.router)
api_v1_router.include_router(suppliers.router)
api_v1_router.include_router(store.router)
api_v1_router.include_router(subscriptions.router)
api_v1_router.include_router(notifications.router)
api_v1_router.include_router(attendance.router)

# AI Multi-Agent & OCR
api_v1_router.include_router(ai.router)
api_v1_router.include_router(fraud.router)

# WhatsApp Integration (WAHA & Cloud API)
api_v1_router.include_router(whatsapp.router)

# Delivery & Logistics (Biteship)
api_v1_router.include_router(delivery.router)

# Super Admin Platform Management
api_v1_router.include_router(admin.router)

# File & Image Upload
api_v1_router.include_router(upload.router)
