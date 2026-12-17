# Midtrans integration (MITRA backend)

## Scope and existing domain services

This integration adds merchant credential management, Snap/Core API calls, payment references, and a signed, idempotent notification endpoint. Existing tenant membership and owner authorization are reused.

The current repository has no subscription catalog/pricing, invoices, subscription lifecycle service, or customer cafe order model/service. `tenants.subscription_plan` is only a plan label. The existing `purchase_orders` are supplier restock orders, not customer orders. Therefore there are deliberately no fake subscription/order checkout endpoints and no code that activates a subscription or advances a cafe order. When those existing business services are introduced, they should call `MidtransPaymentService.create_snap_transaction()` with totals and references read from their database records, then consume the verified payment result in their own service.

## Configuration

Set these in `backend/.env` (never commit real keys):

```dotenv
MIDTRANS_PLATFORM_MERCHANT_ID=
MIDTRANS_PLATFORM_CLIENT_KEY=
MIDTRANS_PLATFORM_SERVER_KEY=
MIDTRANS_PLATFORM_ENVIRONMENT=SANDBOX
MIDTRANS_CREDENTIAL_ENCRYPTION_KEY=
```

Use a random secret of at least 32 characters for `MIDTRANS_CREDENTIAL_ENCRYPTION_KEY`; keep it stable and backed up in a secret manager. Changing it makes stored tenant Server Keys undecryptable. Tenant Server Keys use AES-256-GCM with the tenant ID as authenticated additional data. Platform keys stay in environment/secret storage. No API response returns a Server Key.

Install dependencies and apply the migration from `backend`:

```powershell
..\.venv\Scripts\python.exe -m pip install -r requirements.txt
..\.venv\Scripts\alembic.exe upgrade head
```

## Tenant merchant account endpoints

All owner connection routes require the existing Bearer token, tenant header when needed, and `OWNER` role. Credentials are sent only to the backend over HTTPS in deployed environments.

- `POST /api/v1/payment-gateways/midtrans/connect` — validate Server Key against the selected environment and save the tenant connection.
- `GET /api/v1/payment-gateways/midtrans/status` — return merchant ID, environment, status, and verification time only.
- `POST /api/v1/payment-gateways/midtrans/verify` — recheck saved credentials.
- `PUT /api/v1/payment-gateways/midtrans/credentials` — validate and rotate credentials.
- `DELETE /api/v1/payment-gateways/midtrans/disconnect` — deactivate the account without deleting its audit data.

Example request body (replace placeholders; do not use production keys for development):

```json
{
  "merchant_id": "G123456789",
  "client_key": "SB-Mid-client-...",
  "server_key": "SB-Mid-server-...",
  "environment": "SANDBOX"
}
```

The backend verifies that the Server Key can authenticate to the correct Midtrans environment using a random, nonexistent order ID. Midtrans does not return a merchant identity for that missing order, so the submitted Merchant ID is additionally checked against the merchant ID in authoritative transaction status responses before payment state changes.

## Payment endpoints and webhook

- `GET /api/v1/payments/{payment_id}` — tenant-isolated status refresh via Midtrans Get Status API.
- `POST /api/v1/payments/{payment_id}/cancel` — cancel a pending transaction.
- `POST /api/v1/payments/{payment_id}/refund` — request a full or partial refund. Refund is represented as pending until Midtrans reports confirmed refund details.
- `POST /api/v1/webhooks/midtrans` — verify notification signature, resolve credentials from the saved payment snapshot (never from the payload), fetch current Midtrans status, check order/merchant/amount, lock the payment row, and deduplicate the event.

Configure the same HTTPS webhook URL in each Midtrans Merchant Administration Portal: `https://<your-api-host>/api/v1/webhooks/midtrans`. Snap notifications are sent to the URL configured in the merchant dashboard. Subscription payments will use the platform merchant; cafe order payments will require an active tenant merchant and never fall back to platform credentials.

`MidtransPaymentService.create_snap_transaction()` is an internal service method, not a public endpoint. It accepts an amount only from a trusted service caller. Do not expose it directly to a browser or accept client-supplied totals. It returns a payment record containing the Snap token and the selected merchant's Client Key for a future checkout flow.

## Sandbox and production

Connect a merchant with `environment: "SANDBOX"` and sandbox access keys first. Use Snap.js with the returned Snap token and Client Key; never rely on a browser callback to mark a payment successful. Midtrans Sandbox test payment methods are documented in the [Snap integration guide](https://docs.midtrans.com/docs/snap-snap-integration-guide). Switch an account to `PRODUCTION` only with its production keys after the merchant is approved and the owner requests the change.

The code uses Midtrans's documented Snap transaction endpoint, Get Status, cancel, and refund endpoints. Midtrans refund capability can require activation, and available payment types and refund eligibility depend on the merchant's account. See [Midtrans Snap guide](https://docs.midtrans.com/docs/snap-snap-integration-guide), [notification signature verification](https://docs.midtrans.com/reference/handle-notifications), [Get Status API](https://docs.midtrans.com/docs/get-status-api-requests), and [refund API](https://docs.midtrans.com/reference/refund-transaction).

No Partner Account API, submerchant onboarding, or split settlement is claimed as active. Midtrans describes Partner Accounts as a way to manage multiple Merchant IDs; account approval and any platform/partner capabilities must be arranged with Midtrans. See [Merchant vs Partner Account](https://docs.midtrans.com/docs/difference-between-merchant-and-partner-account).
