# MITRA API CONTRACT & FRONTEND INTEGRATION SPECIFICATION

> **Version:** 1.0.0  
> **Base URL:** `http://localhost:8000/api/v1`  
> **Backend Framework:** FastAPI, SQLAlchemy 2.0 (Async), MySQL 8.4, Redis 5.0  
> **Target Frontend Stack:** Next.js (App Router), TypeScript, TanStack Query v5, Axios, Zustand, Tailwind CSS, shadcn/ui, Midtrans Snap.js

---

## 1. Global Conventions & Architecture

### 1.1 Base URL & Environment
- **Development Server:** `http://127.0.0.1:8000`
- **API Prefix:** `/api/v1`
- **OpenAPI Schema:** `http://127.0.0.1:8000/openapi.json`
- **Interactive Swagger UI:** `http://127.0.0.1:8000/docs`

### 1.2 Request Headers
All protected requests require JWT bearer token and tenant context:
```http
Authorization: Bearer <access_token>
X-Tenant-ID: <tenant_uuid>
X-Branch-ID: <branch_uuid>  # Optional: For branch-scoped operations (inventory, POS, PO)
Content-Type: application/json
```

### 1.3 Roles and Permissions (RBAC)
- **`OWNER`**: Full business ownership. Access to billing/subscription, Midtrans keys, branch management, member deletion/role changes, financial approvals.
- **`MANAGER`**: Operations manager. Product & inventory management, purchase orders, financial views, staff management.
- **`STAFF`**: Store front / barista / cashier. Access to POS, order status updates, recording transactions, view stock alerts.

### 1.4 Standard Response & Error Format
All domain errors conform to the following schema:
```json
{
  "error": {
    "code": "ERROR_CODE_STRING",
    "message": "Human-readable explanation in Indonesian or English.",
    "details": null
  }
}
```
Common HTTP Status Codes:
- `200 OK` / `201 Created`: Request succeeded.
- `400 Bad Request`: Validation failure or business logic violation (`VALIDATION_ERROR`, `INSUFFICIENT_STOCK`).
- `401 Unauthorized`: Token missing, expired, or invalid (`INVALID_CREDENTIALS`, `TOKEN_EXPIRED`).
- `403 Forbidden`: User role lacks permission for the tenant/action (`INSUFFICIENT_PERMISSIONS`).
- `404 Not Found`: Resource does not exist or belongs to another tenant (`RESOURCE_NOT_FOUND`).
- `409 Conflict`: Conflict or duplicate resource (`EMAIL_ALREADY_EXISTS`, `DUPLICATE_RESOURCE`).
- `422 Unprocessable Entity`: Pydantic input validation failure.

---

## 2. Authentication & User Profile (`/auth`)

### 2.1 Register Owner
- **Endpoint:** `POST /auth/register`
- **Auth:** Public
- **Request Body:**
  ```json
  {
    "email": "owner@kopinusantara.id",
    "password": "Password123!",
    "full_name": "Budi Santoso",
    "phone": "08123456789",
    "business_name": "Kopi Nusantara"
  }
  ```
- **Response:** `201 Created`
  ```json
  {
    "user": {
      "id": "uuid",
      "email": "owner@kopinusantara.id",
      "full_name": "Budi Santoso",
      "phone": "08123456789",
      "role": "OWNER"
    },
    "tenant": {
      "id": "uuid",
      "name": "Kopi Nusantara",
      "slug": "kopi-nusantara"
    },
    "tokens": {
      "access_token": "jwt_token_string",
      "refresh_token": "jwt_token_string",
      "token_type": "bearer",
      "expires_in": 1800
    }
  }
  ```

### 2.2 Login
- **Endpoint:** `POST /auth/login`
- **Auth:** Public
- **Request Body:**
  ```json
  {
    "email": "owner@kopinusantara.id",
    "password": "Password123!"
  }
  ```
- **Response:** `200 OK` (Same format as Register).

### 2.3 Refresh Token
- **Endpoint:** `POST /auth/refresh`
- **Auth:** Public
- **Request Body:**
  ```json
  {
    "refresh_token": "jwt_refresh_token_string"
  }
  ```
- **Response:** `200 OK` (New tokens).

### 2.4 Get Current User Profile
- **Endpoint:** `GET /auth/me`
- **Auth:** Bearer Token
- **Response:** `200 OK`
  ```json
  {
    "id": "uuid",
    "email": "owner@kopinusantara.id",
    "full_name": "Budi Santoso",
    "phone": "08123456789",
    "is_active": true,
    "tenants": [
      {
        "tenant_id": "uuid",
        "tenant_name": "Kopi Nusantara",
        "tenant_slug": "kopi-nusantara",
        "role": "OWNER",
        "is_default": true
      }
    ]
  }
  ```

---

## 3. Business & Branch Management (`/tenants`, `/branches`)

### 3.1 List User Businesses
- **Endpoint:** `GET /tenants`
- **Auth:** Bearer Token
- **Response:** `200 OK` (List of business tenants the user is a member of).

### 3.2 Create New Business
- **Endpoint:** `POST /tenants`
- **Auth:** Bearer Token
- **Request Body:**
  ```json
  {
    "name": "Cabang Baru Roastery",
    "business_type": "FNB",
    "phone": "08123456780",
    "address": "Jl. Gatot Subroto No. 45"
  }
  ```

### 3.3 List Employees / Members
- **Endpoint:** `GET /tenants/{tenant_id}/members`
- **Auth:** Bearer Token + `X-Tenant-ID` (Role: `OWNER`, `MANAGER`)
- **Response:** `200 OK`
  ```json
  [
    {
      "id": "member_uuid",
      "user_id": "user_uuid",
      "email": "barista@kopinusantara.id",
      "full_name": "Siti Barista",
      "role": "STAFF",
      "created_at": "2026-11-18T00:00:00Z"
    }
  ]
  ```

### 3.4 Invite / Add Employee
- **Endpoint:** `POST /tenants/{tenant_id}/members`
- **Auth:** Bearer Token + `X-Tenant-ID` (Role: `OWNER`, `MANAGER`)
- **Request Body:**
  ```json
  {
    "email": "barista@kopinusantara.id",
    "role": "STAFF"
  }
  ```

### 3.5 Update Employee Role
- **Endpoint:** `PATCH /tenants/{tenant_id}/members/{member_id}`
- **Auth:** Bearer Token + `X-Tenant-ID` (Role: `OWNER`)
- **Request Body:**
  ```json
  {
    "role": "MANAGER"
  }
  ```

### 3.6 Remove Employee
- **Endpoint:** `DELETE /tenants/{tenant_id}/members/{member_id}`
- **Auth:** Bearer Token + `X-Tenant-ID` (Role: `OWNER`)
- **Response:** `200 OK` (`{"message": "Member removed successfully"}`)

### 3.7 Branch CRUD (`/branches`)
- **List Branches:** `GET /branches` (Header: `X-Tenant-ID`)
- **Create Branch:** `POST /branches` (Header: `X-Tenant-ID`, Role: `OWNER`)
  ```json
  {
    "name": "Cabang Dago",
    "address": "Jl. Ir. H. Juanda No. 12, Bandung",
    "phone": "022-2501234",
    "is_main": false
  }
  ```
- **Get Branch Detail:** `GET /branches/{branch_id}`
- **Update Branch:** `PATCH /branches/{branch_id}`
- **Delete Branch:** `DELETE /branches/{branch_id}` (Cannot delete main branch).

---

## 4. Product, Inventory & Recipe Management (`/inventory`)

### 4.1 List Products & Inventory
- **Endpoint:** `GET /inventory`
- **Auth:** Bearer Token + `X-Tenant-ID`
- **Query Params:**
  - `page` (default: 1)
  - `limit` (default: 20)
  - `category` (optional)
  - `search` (optional)
  - `branch_id` (optional)
- **Response:** `200 OK`
  ```json
  {
    "items": [
      {
        "id": "uuid",
        "name": "Kopi Susu Gula Aren",
        "sku": "KOP-001",
        "category": "COFFEE",
        "price": 18000.0,
        "cost_price": 7500.0,
        "current_stock": 50.0,
        "unit": "cup",
        "min_stock": 10.0,
        "is_active": true,
        "has_recipe": true
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 20
  }
  ```

### 4.2 Create Product / Material
- **Endpoint:** `POST /inventory`
- **Auth:** Bearer Token + `X-Tenant-ID` (Role: `OWNER`, `MANAGER`)
- **Request Body:**
  ```json
  {
    "name": "Espresso Roast Beans",
    "sku": "RAW-001",
    "category": "RAW_MATERIAL",
    "cost_price": 120000.0,
    "price": 0.0,
    "current_stock": 10000.0,
    "unit": "gram",
    "min_stock": 2000.0,
    "branch_id": null
  }
  ```

### 4.3 Configure Recipe (BOM - Bill of Materials)
- **Endpoint:** `POST /inventory/{product_id}/recipe`
- **Auth:** Bearer Token + `X-Tenant-ID` (Role: `OWNER`, `MANAGER`)
- **Request Body:**
  ```json
  {
    "items": [
      {
        "raw_material_id": "uuid_espresso_beans",
        "quantity": 18.0,
        "unit": "gram"
      },
      {
        "raw_material_id": "uuid_fresh_milk",
        "quantity": 150.0,
        "unit": "ml"
      },
      {
        "raw_material_id": "uuid_gula_aren",
        "quantity": 25.0,
        "unit": "ml"
      }
    ]
  }
  ```

### 4.4 Adjust Stock / Manual In-Out
- **Stock In:** `POST /inventory/{product_id}/add` (`{"quantity": 100, "notes": "Restock"}`)
- **Stock Out:** `POST /inventory/{product_id}/reduce` (`{"quantity": 5, "notes": "Spill/Damaged"}`)
- **Stock Audit Adjustment:** `POST /inventory/{product_id}/adjust` (`{"actual_stock": 95, "notes": "Opname"}`)
- **Movement History:** `GET /inventory/{product_id}/history`

### 4.5 Low Stock Alerts & AI Predictions
- **Endpoint:** `GET /inventory/alerts` (Returns items below `min_stock`).
- **Endpoint:** `GET /inventory/predictions` (AI runout predictions based on consumption rate).

---

## 5. POS (Point of Sale) Application (`/pos`)

### 5.1 Fetch POS Catalog
- **Endpoint:** `GET /pos/products`
- **Auth:** Bearer Token + `X-Tenant-ID`
- **Query Params:** `branch_id` (optional), `category` (optional)
- **Response:** `200 OK`
  ```json
  [
    {
      "id": "uuid",
      "name": "Kopi Susu Gula Aren",
      "category": "COFFEE",
      "price": 18000.0,
      "unit": "cup",
      "in_stock": true,
      "max_producible": 55,
      "recipe_available": true
    }
  ]
  ```

### 5.2 Direct POS Cash / QRIS Checkout
- **Endpoint:** `POST /pos/checkout`
- **Auth:** Bearer Token + `X-Tenant-ID` (Role: `OWNER`, `MANAGER`, `STAFF`)
- **Request Body:**
  ```json
  {
    "branch_id": null,
    "payment_method": "CASH",
    "amount_paid": 50000.0,
    "customer_name": "Dimas",
    "notes": "Less ice",
    "items": [
      {
        "product_id": "uuid_kopi_susu",
        "quantity": 2,
        "unit_price": 18000.0
      }
    ]
  }
  ```
- **Response:** `200 OK`
  ```json
  {
    "order_id": "uuid_finance_trx",
    "transaction_number": "TRX-20261118-001",
    "total_amount": 36000.0,
    "amount_paid": 50000.0,
    "change": 14000.0,
    "payment_method": "CASH",
    "status": "COMPLETED",
    "created_at": "2026-11-18T07:00:00Z",
    "items": [
      {
        "product_id": "uuid_kopi_susu",
        "product_name": "Kopi Susu Gula Aren",
        "quantity": 2,
        "unit_price": 18000.0,
        "subtotal": 36000.0
      }
    ]
  }
  ```
  *(Note: Inventory stock and BOM raw materials are automatically deducted atomically upon checkout).*

---

## 6. Customer Online Ordering (`/store`)

### 6.1 Public Storefront Catalog
- **Endpoint:** `GET /store/{tenant_id}`
- **Auth:** Public (Customer does not need an account)
- **Response:** `200 OK`
  ```json
  {
    "business_name": "Kopi Nusantara",
    "slug": "kopi-nusantara",
    "logo_url": null,
    "products": [
      {
        "id": "uuid",
        "name": "Kopi Susu Gula Aren",
        "description": "Espresso blend with fresh milk and palm sugar",
        "price": 18000.0,
        "image_url": null,
        "is_available": true
      }
    ]
  }
  ```

### 6.2 Customer Create Order
- **Endpoint:** `POST /store/{tenant_id}/orders`
- **Auth:** Public
- **Request Body:**
  ```json
  {
    "customer_name": "Budi Customer",
    "customer_phone": "081234567890",
    "table_number": "Meja 05",
    "notes": "Pisahkan gula",
    "items": [
      {
        "product_id": "uuid_kopi_susu",
        "quantity": 2
      }
    ]
  }
  ```
- **Response:** `201 Created`
  ```json
  {
    "order_id": "uuid_order",
    "order_number": "ORD-20261118-XXXX",
    "total_amount": 36000.0,
    "status": "PENDING_PAYMENT"
  }
  ```

### 6.3 Customer Pay with Midtrans Snap
- **Endpoint:** `POST /store/orders/{order_id}/payment`
- **Auth:** Public
- **Response:** `200 OK`
  ```json
  {
    "snap_token": "snap_token_string_from_midtrans",
    "redirect_url": "https://app.sandbox.midtrans.com/snap/v2/vtweb/...",
    "order_id": "uuid_order",
    "gross_amount": 36000.0
  }
  ```
  *Frontend action: Call `window.snap.pay(snap_token, { onSuccess, onPending, onError })`.*

### 6.4 Check Customer Order Status
- **Endpoint:** `GET /store/orders/{order_id}/status`
- **Auth:** Public
- **Response:** `200 OK` (`status`: `PENDING_PAYMENT`, `PAID`, `PROCESSING`, `READY`, `COMPLETED`, `CANCELLED`).

### 6.5 Merchant Order Management (`/orders`)
- **List Orders:** `GET /orders` (Auth: Bearer Token + `X-Tenant-ID`)
  - Filter: `status`, `page`, `limit`
- **Update Status:** `PATCH /orders/{order_id}/status`
  - Body: `{"status": "PROCESSING"}` (Options: `PROCESSING`, `READY`, `COMPLETED`, `CANCELLED`)

---

## 7. Midtrans Payment Gateways & Webhooks (`/payment-gateways`, `/webhooks`)

### 7.1 Cafe Owner Midtrans Configuration (For Customer Ordering)
- **Get Status:** `GET /payment-gateways/midtrans/status` (Header: `X-Tenant-ID`, Role: `OWNER`)
- **Connect / Set Credentials:** `POST /payment-gateways/midtrans/connect`
  ```json
  {
    "server_key": "SB-Mid-server-xxxxxxxxxxxx",
    "client_key": "SB-Mid-client-xxxxxxxxxxxx",
    "merchant_id": "Gxxxxxxx",
    "is_production": false
  }
  ```
  *(Server Key is encrypted with authenticated Fernet encryption in database).*
- **Verify Connection:** `POST /payment-gateways/midtrans/verify`
- **Disconnect Gateway:** `DELETE /payment-gateways/midtrans/disconnect`

### 7.2 Midtrans Unified Webhook
- **Endpoint:** `POST /webhooks/midtrans`
- **Auth:** Public (Midtrans HTTP POST)
- **Security:** SHA512 Signature Verification (`SHA512(order_id + status_code + gross_amount + server_key)`).
- **Behavior:**
  - Routes automatically between **Platform Subscription payments** (using platform server key) and **Cafe Customer orders** (using cafe owner's encrypted server key).
  - Handles `settlement`, `capture`, `pending`, `deny`, `expire`, `cancel`, `refund`.
  - Atomically records finance income and inventory BOM deductions when cafe order settles.

---

## 8. Platform Subscriptions (`/subscriptions`)

### 8.1 View Subscription Plans
- **Endpoint:** `GET /subscriptions/plans`
- **Auth:** Public / Bearer Token
- **Response:** `200 OK`
  ```json
  {
    "plans": [
      { "id": "FREE", "name": "Free Starter", "price_month": 0, "price_year": 0 },
      { "id": "PRO", "name": "Pro Business", "price_month": 149000, "price_year": 1490000 },
      { "id": "ENTERPRISE", "name": "Enterprise Scale", "price_month": 399000, "price_year": 3990000 }
    ]
  }
  ```

### 8.2 Current Subscription Status
- **Endpoint:** `GET /subscriptions/status`
- **Auth:** Bearer Token + `X-Tenant-ID`
- **Response:** `200 OK`
  ```json
  {
    "tenant_id": "uuid",
    "tier": "PRO",
    "status": "ACTIVE",
    "start_date": "2026-11-18T00:00:00Z",
    "end_date": "2026-12-18T00:00:00Z",
    "days_remaining": 30
  }
  ```

### 8.3 Subscribe / Upgrade Plan (Snap Checkout)
- **Endpoint:** `POST /subscriptions/checkout`
- **Auth:** Bearer Token + `X-Tenant-ID` (Role: `OWNER`)
- **Request Body:**
  ```json
  {
    "plan_id": "PRO",
    "billing_cycle": "MONTHLY"
  }
  ```
- **Response:** `200 OK`
  ```json
  {
    "snap_token": "snap_token_for_platform_sub",
    "redirect_url": "https://app.sandbox.midtrans.com/snap/v2/vtweb/...",
    "payment_id": "uuid_payment"
  }
  ```

### 8.4 Subscription Payment History & Refresh
- **List Payments:** `GET /subscriptions/payments`
- **Manual Refresh Status:** `POST /subscriptions/payments/{payment_id}/refresh`

---

## 9. Finance & Accounting (`/finance`)

### 9.1 Record Income
- **Endpoint:** `POST /finance/income`
- **Auth:** Bearer Token + `X-Tenant-ID` (Role: `OWNER`, `MANAGER`, `STAFF`)
- **Request Body:**
  ```json
  {
    "amount": 250000.0,
    "category": "CATERING_SALES",
    "description": "Pesanan rapat kantor 10 pax",
    "payment_method": "BANK_TRANSFER",
    "transaction_date": "2026-11-18T07:00:00Z"
  }
  ```

### 9.2 Record Expense
- **Endpoint:** `POST /finance/expense`
- **Auth:** Bearer Token + `X-Tenant-ID` (Role: `OWNER`, `MANAGER`)
- **Request Body:**
  ```json
  {
    "amount": 150000.0,
    "category": "SUPPLIES",
    "description": "Beli cup dan sedotan kertas",
    "payment_method": "CASH",
    "transaction_date": "2026-11-18T07:00:00Z"
  }
  ```

### 9.3 Financial Summary & P&L
- **Endpoint:** `GET /finance/summary`
- **Auth:** Bearer Token + `X-Tenant-ID`
- **Query Params:** `start_date`, `end_date`, `branch_id`
- **Response:** `200 OK`
  ```json
  {
    "total_income": 45000000.0,
    "total_expense": 28000000.0,
    "net_profit": 17000000.0,
    "profit_margin": 37.77,
    "transaction_count": 142
  }
  ```

### 9.4 List Transactions
- **Endpoint:** `GET /finance/transactions`
- **Query Params:** `type` (`INCOME`/`EXPENSE`), `start_date`, `end_date`, `category`, `page`, `limit`.

---

## 10. Reports & Analytics (`/reports`)

- **Daily Report:** `GET /reports/daily?date=2026-11-18`
- **Weekly Report:** `GET /reports/weekly?week_start=2026-11-16`
- **Monthly Report:** `GET /reports/monthly?year=2026&month=11`
- **Top Selling Products:** `GET /reports/top-products?limit=5`
- **Expense Breakdown:** `GET /reports/expense-breakdown`
- **Export to Excel:** `GET /reports/export/excel?start_date=2026-11-01&end_date=2026-11-30` (Returns `.xlsx` binary stream).

---

## 11. Suppliers & Procurement (`/suppliers`, `/purchase-orders`)

### 11.1 Supplier CRUD
- **List Suppliers:** `GET /suppliers`
- **Create Supplier:** `POST /suppliers` (`name`, `contact_name`, `phone`, `email`, `address`)
- **Map Supplier Products:** `POST /suppliers/{supplier_id}/products`

### 11.2 Purchase Order Lifecycle
1. **Create PO:** `POST /purchase-orders` (Status: `DRAFT`)
2. **List POs:** `GET /purchase-orders`
3. **Approve PO:** `POST /purchase-orders/{id}/approve` (Role: `OWNER`, `MANAGER` -> Status: `APPROVED`)
4. **Reject PO:** `POST /purchase-orders/{id}/reject` (Status: `REJECTED`)
5. **Receive PO:** `POST /purchase-orders/{id}/receive` (Auto-creates finance expense & restocks inventory -> Status: `RECEIVED`)

---

## 12. Notification Center & Approvals (`/notifications`)

- **List Notifications:** `GET /notifications?limit=20`
- **Mark Single Read:** `PATCH /notifications/{notification_id}/read`
- **Mark All Read:** `POST /notifications/read-all`
- **Pending Approvals:** `GET /notifications/approvals` (e.g. PO requiring Owner sign-off)
- **Action Approval:** `POST /notifications/approvals/{approval_id}/action` (`{"action": "APPROVE" | "REJECT", "notes": "Disetujui"}`)

---

## 13. AI Assistant & OCR (`/ai`)

### 13.1 Multi-Agent Conversational Chat
- **Endpoint:** `POST /ai/chat`
- **Auth:** Bearer Token + `X-Tenant-ID`
- **Request Body:**
  ```json
  {
    "message": "Berapa keuntungan kafe kita minggu ini dan apa stok yang perlu dibeli?",
    "conversation_id": null
  }
  ```
- **Response:** `200 OK`
  ```json
  {
    "reply": "Keuntungan bersih minggu ini mencapai Rp 3.450.000... Stok Susu UHT tersisa 2 liter (di bawah batas minimum 5 liter). Disarankan membuat PO ke Supplier ABC.",
    "agent": "business_analyst",
    "conversation_id": "uuid_conversation",
    "suggested_actions": [
      { "action": "CREATE_PO", "label": "Buat PO Susu UHT" }
    ]
  }
  ```

### 13.2 Receipt OCR Scanner
- **Endpoint:** `POST /ai/chat/image`
- **Auth:** Bearer Token + `X-Tenant-ID`
- **Form Data:** `file: <binary image file (jpg/png/webp)>`
- **Response:** `200 OK`
  ```json
  {
    "receipt_id": "uuid_receipt",
    "merchant_name": "Toko Bahan Kue Sejahtera",
    "total_amount": 185000.0,
    "transaction_date": "2026-11-18",
    "items": [
      { "name": "Sirup Vanila 1L", "quantity": 2, "price": 65000.0 },
      { "name": "Cangkir Kertas 8oz", "quantity": 1, "price": 55000.0 }
    ]
  }
  ```
- **Confirm OCR to Expense:** `POST /ai/chat/image/{receipt_id}/confirm` (Creates verified expense record).

---

## 14. WhatsApp WAHA Integration (`/integrations/whatsapp`)

- **Setup / Connect Session:** `POST /integrations/whatsapp/setup` (`{"phone_number": "08123456789", "session_name": "default"}`)
- **Get QR Code:** `GET /integrations/whatsapp/qr` (Returns QR string/image for web scan)
- **Status Check:** `GET /integrations/whatsapp/status` (`{"status": "WORKING" | "SCAN_QR_CODE" | "DISCONNECTED"}`)
- **Disconnect:** `POST /integrations/whatsapp/disconnect`
- **Incoming Webhook:** `POST /integrations/whatsapp/webhook/{session_name}` (Handles inbound messages to AI agents).
