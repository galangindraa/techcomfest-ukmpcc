import hashlib
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ExternalServiceException, NotFoundException, ValidationException
from app.integrations.midtrans.client import MidtransClient
from app.models.payment_gateway import MidtransPayment, MidtransWebhookEvent
from app.services.merchant_resolver import MerchantResolver
from app.services.midtrans_security import encrypt_server_key, verify_notification_signature


def map_midtrans_status(transaction_status: str, fraud_status: Optional[str] = None) -> str:
    status = (transaction_status or "").lower()
    fraud = (fraud_status or "").lower()
    if status == "settlement":
        return "SUCCESS" if fraud in ("", "accept") else "FAILED"
    if status == "capture":
        return "SUCCESS" if fraud == "accept" else "FAILED"
    return {
        "pending": "PENDING",
        "authorize": "PENDING",
        "deny": "FAILED",
        "failure": "FAILED",
        "expire": "EXPIRED",
        "cancel": "CANCELED",
        "refund": "REFUND_PENDING",
        "partial_refund": "REFUND_PENDING",
    }.get(status, "PENDING")


def _as_decimal(value: Any) -> Decimal:
    try:
        return Decimal(str(value)).quantize(Decimal("0.01"))
    except (InvalidOperation, TypeError) as exc:
        raise ValidationException("Nominal transaksi Midtrans tidak valid.") from exc


class MidtransPaymentService:
    """Snap API orchestration. Callers must derive amount/reference from trusted DB records."""

    def __init__(self, session: AsyncSession):
        self.session = session
        self.resolver = MerchantResolver(session)

    @staticmethod
    def _reconcile_item_details(
        amount: Decimal,
        item_details: Optional[list[dict]],
        prefix: str,
        description: str,
    ) -> list[dict]:
        """Ensures sum(price * quantity) strictly equals Midtrans gross_amount."""
        target_total = int(amount)
        if not item_details:
            return [{"id": prefix, "price": target_total, "quantity": 1, "name": description[:50]}]
        normalized = [dict(item) for item in item_details]
        items_sum = sum(int(item.get("price", 0)) * int(item.get("quantity", 1)) for item in normalized)
        if items_sum != target_total:
            diff = target_total - items_sum
            normalized.append(
                {
                    "id": "DISCOUNT" if diff < 0 else "ADJUSTMENT",
                    "price": diff,
                    "quantity": 1,
                    "name": "Diskon Voucher" if diff < 0 else "Penyesuaian",
                }
            )
        return normalized

    async def create_snap_transaction(
        self,
        *,
        tenant_id: str,
        payment_type: str,
        amount: Decimal,
        description: str,
        business_reference_id: Optional[str] = None,
        item_details: Optional[list[dict]] = None,
        customer_details: Optional[dict] = None,
        expiry_minutes: Optional[int] = None,
        expiry_start_time: Optional[datetime] = None,
    ) -> MidtransPayment:
        kind = payment_type.upper()
        if kind not in {"SUBSCRIPTION", "CAFE_ORDER", "POS_ORDER", "SPLIT_SHARE"}:
            raise ValidationException("payment_type harus SUBSCRIPTION, CAFE_ORDER, POS_ORDER, atau SPLIT_SHARE.")
        amount = _as_decimal(amount)
        if amount <= 0 or amount != amount.to_integral_value():
            raise ValidationException("Nominal IDR harus bilangan bulat yang lebih besar dari nol.")

        credentials = await self.resolver.resolve(kind, tenant_id)
        prefix = "MITRA-SUB" if kind == "SUBSCRIPTION" else ("POS" if kind == "POS_ORDER" else "CAFE-ORD")
        order_id = f"{prefix}-{uuid.uuid4().hex[:28]}"
        aad = "platform" if credentials.gateway_id is None else tenant_id
        payment = MidtransPayment(
            tenant_id=tenant_id,
            payment_type=kind,
            business_reference_id=business_reference_id,
            order_id=order_id,
            gateway_id=credentials.gateway_id,
            merchant_id_used=credentials.merchant_id,
            client_key_used=credentials.client_key,
            encrypted_server_key_snapshot=encrypt_server_key(credentials.server_key, aad),
            environment=credentials.environment,
            amount=amount,
            currency="IDR",
            status="PENDING",
        )
        self.session.add(payment)
        await self.session.flush()

        reconciled_items = self._reconcile_item_details(amount, item_details, prefix, description)
        payload: dict[str, Any] = {
            "transaction_details": {"order_id": order_id, "gross_amount": int(amount)},
            "item_details": reconciled_items,
        }
        if customer_details:
            payload["customer_details"] = customer_details
        if expiry_minutes is not None:
            if expiry_minutes < 5:
                raise ValidationException("Masa berlaku pembayaran Midtrans minimal 5 menit.")
            jakarta_tz = timezone(timedelta(hours=7))
            start = expiry_start_time or datetime.now(timezone.utc)
            if start.tzinfo is None:
                start = start.replace(tzinfo=timezone.utc)
            start = start.astimezone(jakarta_tz)
            expiry = {
                "start_time": start.strftime("%Y-%m-%d %H:%M:%S %z"),
                "unit": "minutes",
                "duration": expiry_minutes,
            }
            payload["expiry"] = expiry
            payload["page_expiry"] = {"unit": "minutes", "duration": expiry_minutes}
        result = await MidtransClient(credentials).create_snap_transaction(payload)
        if not result.get("token"):
            raise ExternalServiceException("Midtrans", "Snap tidak mengembalikan token pembayaran.")
        payment.snap_token = result["token"]
        payment.redirect_url = result.get("redirect_url")
        await self.session.flush()
        return payment

    async def create_core_api_charge(
        self,
        *,
        tenant_id: str,
        payment_type: str,
        payment_method: str = "qris",
        amount: Decimal,
        description: str,
        business_reference_id: Optional[str] = None,
        item_details: Optional[list[dict]] = None,
        customer_details: Optional[dict] = None,
    ) -> dict[str, Any]:
        kind = payment_type.upper()
        if kind not in {"SUBSCRIPTION", "CAFE_ORDER", "POS_ORDER", "SPLIT_SHARE"}:
            raise ValidationException("payment_type harus SUBSCRIPTION, CAFE_ORDER, POS_ORDER, atau SPLIT_SHARE.")
        amount = _as_decimal(amount)
        if amount <= 0 or amount != amount.to_integral_value():
            raise ValidationException("Nominal IDR harus bilangan bulat yang lebih besar dari nol.")

        credentials = await self.resolver.resolve(kind, tenant_id)
        prefix = "MITRA-SUB" if kind == "SUBSCRIPTION" else ("POS" if kind == "POS_ORDER" else "CAFE-ORD")
        order_id = f"{prefix}-{uuid.uuid4().hex[:28]}"
        aad = "platform" if credentials.gateway_id is None else tenant_id
        payment = MidtransPayment(
            tenant_id=tenant_id,
            payment_type=kind,
            business_reference_id=business_reference_id,
            order_id=order_id,
            gateway_id=credentials.gateway_id,
            merchant_id_used=credentials.merchant_id,
            client_key_used=credentials.client_key,
            encrypted_server_key_snapshot=encrypt_server_key(credentials.server_key, aad),
            environment=credentials.environment,
            amount=amount,
            currency="IDR",
            status="PENDING",
        )
        self.session.add(payment)
        await self.session.flush()

        method_norm = (payment_method or "qris").lower().strip()
        jakarta_tz = timezone(timedelta(hours=7))
        start_time = datetime.now(timezone.utc).astimezone(jakarta_tz)
        reconciled_items = self._reconcile_item_details(amount, item_details, prefix, description)
        payload: dict[str, Any] = {
            "transaction_details": {"order_id": order_id, "gross_amount": int(amount)},
            "item_details": reconciled_items,
            "custom_expiry": {
                "order_time": start_time.strftime("%Y-%m-%d %H:%M:%S %z"),
                "expiry_duration": 30,
                "unit": "minute",
            },
        }
        if customer_details:
            payload["customer_details"] = customer_details

        if method_norm in {"qris", "gopay_qris"}:
            payload["payment_type"] = "qris"
            payload["qris"] = {"acquirer": "gopay"}
        elif method_norm in {"bca_va", "bca"}:
            payload["payment_type"] = "bank_transfer"
            payload["bank_transfer"] = {"bank": "bca"}
        elif method_norm in {"bni_va", "bni"}:
            payload["payment_type"] = "bank_transfer"
            payload["bank_transfer"] = {"bank": "bni"}
        elif method_norm in {"bri_va", "bri"}:
            payload["payment_type"] = "bank_transfer"
            payload["bank_transfer"] = {"bank": "bri"}
        elif method_norm in {"mandiri", "mandiri_bill", "echannel"}:
            payload["payment_type"] = "echannel"
            payload["echannel"] = {"bill_info1": "Pembayaran:", "bill_info2": description[:30]}
        elif method_norm in {"gopay"}:
            payload["payment_type"] = "gopay"
        else:
            payload["payment_type"] = "qris"
            payload["qris"] = {"acquirer": "gopay"}

        result = await MidtransClient(credentials).charge_transaction(payload)
        raw_status_code = str(result.get("status_code") or "")
        if raw_status_code and raw_status_code[0] in {"4", "5"}:
            raise ExternalServiceException(
                "Midtrans",
                result.get("status_message") or "Gagal membuat transaksi Core API Midtrans.",
            )
        payment.midtrans_transaction_id = result.get("transaction_id")
        await self.session.flush()

        actions = result.get("actions", [])
        qr_url = None
        for a in actions:
            if a.get("name") in {"generate-qr-code", "generate-qr-code-v2"}:
                qr_url = a.get("url")
                break

        va_numbers = result.get("va_numbers", [])
        if not va_numbers and result.get("permata_va_number"):
            va_numbers = [{"bank": "permata", "va_number": result["permata_va_number"]}]

        return {
            "payment_id": payment.id,
            "order_id": order_id,
            "business_reference_id": business_reference_id,
            "client_key": credentials.client_key,
            "environment": credentials.environment,
            "payment_type": payload["payment_type"],
            "payment_method": method_norm,
            "status": payment.status,
            "amount": int(amount),
            "currency": "IDR",
            "qr_code_url": qr_url,
            "qr_string": result.get("qr_string"),
            "va_numbers": va_numbers,
            "bill_key": result.get("bill_key"),
            "biller_code": result.get("biller_code"),
            "expiry_time": result.get("expiry_time"),
            "actions": actions,
            "created_at": payment.created_at,
        }

    async def get_transaction_status(self, payment: MidtransPayment) -> MidtransPayment:
        credentials = self.resolver.resolve_existing_payment(payment)
        try:
            response = await MidtransClient(credentials).get_transaction_status(payment.order_id)
        except ExternalServiceException as exc:
            # Snap can return 404 until the customer selects a payment method.
            if "HTTP 404" in exc.message and payment.status == "PENDING":
                return payment
            raise
        self._validate_provider_reference(payment, response)
        self._apply_status(payment, response)
        await self.session.flush()
        return payment

    async def cancel_transaction(self, payment: MidtransPayment) -> MidtransPayment:
        if payment.status != "PENDING":
            raise ValidationException("Hanya pembayaran pending yang dapat dibatalkan.")
        credentials = self.resolver.resolve_existing_payment(payment)
        response = await MidtransClient(credentials).cancel_transaction(payment.order_id)
        self._apply_status(payment, response)
        if payment.status == "PENDING":
            payment.status = "CANCELED"
        await self.session.flush()
        return payment

    async def refund_transaction(
        self,
        payment: MidtransPayment,
        amount: Optional[Decimal] = None,
        reason: Optional[str] = None,
    ) -> MidtransPayment:
        if payment.status not in {"SUCCESS", "PARTIALLY_REFUNDED"}:
            raise ValidationException("Refund hanya dapat diajukan untuk pembayaran yang sudah sukses.")
        if payment.status == "REFUND_PENDING":
            raise ValidationException("Refund sebelumnya masih menunggu konfirmasi Midtrans.")
        remaining = payment.amount - payment.refunded_amount - payment.pending_refund_amount
        refund_amount = _as_decimal(amount) if amount is not None else remaining
        if refund_amount <= 0 or refund_amount > remaining:
            raise ValidationException("Nominal refund melebihi sisa dana yang dapat dikembalikan.")
        credentials = self.resolver.resolve_existing_payment(payment)
        refund_id = f"RF-{uuid.uuid4().hex[:24]}"
        response = await MidtransClient(credentials).refund_transaction(
            payment.order_id, refund_id, int(refund_amount), reason
        )
        if str(response.get("status_code", "")) != "200":
            raise ExternalServiceException("Midtrans", "refund belum diterima oleh provider.")
        payment.pending_refund_amount += refund_amount
        payment.status = "REFUND_PENDING"
        await self.session.flush()
        return payment

    async def verify_notification(self, body: dict[str, Any]) -> dict[str, Any]:
        order_id = str(body.get("order_id", ""))
        if not order_id:
            raise ValidationException("order_id tidak ada pada notifikasi Midtrans.")
        payment = await self.session.scalar(
            select(MidtransPayment).where(MidtransPayment.order_id == order_id).with_for_update()
        )
        if not payment:
            raise NotFoundException("Pembayaran Midtrans tidak ditemukan.")

        credentials = self.resolver.resolve_existing_payment(payment)
        if not verify_notification_signature(body, credentials.server_key):
            raise ValidationException("Signature notifikasi Midtrans tidak valid.")

        event_key = hashlib.sha256(
            "|".join(str(body.get(k, "")) for k in ("order_id", "transaction_id", "transaction_status", "status_code", "signature_key")).encode()
        ).hexdigest()
        previous_event = await self.session.scalar(
            select(MidtransWebhookEvent).where(MidtransWebhookEvent.event_key == event_key)
        )
        if previous_event:
            return {"status": "duplicate", "payment_id": payment.id, "payment_status": payment.status}

        # Trust the notification only after checking current status with this payment's merchant.
        current = await MidtransClient(credentials).get_transaction_status(order_id)
        self._validate_provider_reference(payment, current)
        event = MidtransWebhookEvent(
            payment_id=payment.id,
            event_key=event_key,
            transaction_status=str(current.get("transaction_status", "")),
            status_code=str(current.get("status_code", "")),
            gross_amount=str(current.get("gross_amount", "")),
            fraud_status=current.get("fraud_status"),
            processed_at=datetime.now(timezone.utc).replace(tzinfo=None),
        )
        self.session.add(event)
        self._apply_status(payment, current)
        if payment.payment_type == "CAFE_ORDER" and payment.business_reference_id:
            # Reconcile the customer order and financial/inventory records only
            # after Midtrans has been queried and its signed notification verified.
            from app.api.v1.store import _record_paid_order
            from app.models.customer_order import CustomerOrder

            order = await self.session.scalar(
                select(CustomerOrder).where(
                    CustomerOrder.id == payment.business_reference_id,
                    CustomerOrder.tenant_id == payment.tenant_id,
                ).with_for_update()
            )
            if order:
                await _record_paid_order(self.session, order, payment)
        elif payment.payment_type == "SPLIT_SHARE" and payment.business_reference_id:
            from app.api.v1.store import _reconcile_split_share_payment
            from app.models.customer_order import OrderSplitShare

            share = await self.session.scalar(
                select(OrderSplitShare).where(
                    OrderSplitShare.id == payment.business_reference_id,
                    OrderSplitShare.tenant_id == payment.tenant_id,
                ).with_for_update()
            )
            if share:
                await _reconcile_split_share_payment(self.session, share, payment)
        elif payment.payment_type == "SUBSCRIPTION":
            from app.services.subscription_service import apply_verified_subscription

            await apply_verified_subscription(self.session, payment)
        await self.session.flush()
        return {"status": "processed", "payment_id": payment.id, "payment_status": payment.status}

    @staticmethod
    def _validate_provider_reference(payment: MidtransPayment, response: dict[str, Any]) -> None:
        if str(response.get("order_id", "")) != payment.order_id:
            raise ValidationException("order_id respons Midtrans tidak cocok.")
        if _as_decimal(response.get("gross_amount")) != payment.amount:
            raise ValidationException("Nominal pembayaran Midtrans tidak cocok dengan catatan backend.")
        resp_merchant = str(response.get("merchant_id", "")).strip()
        if resp_merchant:
            if payment.merchant_id_used and resp_merchant != payment.merchant_id_used:
                raise ValidationException("merchant_id respons Midtrans tidak cocok.")
            if not payment.merchant_id_used:
                payment.merchant_id_used = resp_merchant
        currency = str(response.get("currency", payment.currency)).upper()
        if currency != payment.currency:
            raise ValidationException("Mata uang transaksi Midtrans tidak cocok.")

    @staticmethod
    def _apply_status(payment: MidtransPayment, response: dict[str, Any]) -> None:
        new_status = map_midtrans_status(response.get("transaction_status", ""), response.get("fraud_status"))
        if str(response.get("transaction_status", "")).lower() in {"settlement", "capture"} and str(response.get("status_code", "")) != "200":
            new_status = "FAILED"
        # Never let a stale notification/status lookup downgrade a successful payment.
        terminal_success = {"SUCCESS", "REFUNDED", "PARTIALLY_REFUNDED", "REFUND_PENDING"}
        if payment.status in terminal_success and new_status in {"PENDING", "FAILED", "EXPIRED", "CANCELED"}:
            return
        if payment.status == "REFUND_PENDING" and new_status == "SUCCESS":
            return
        if new_status == "REFUND_PENDING":
            refund_rows = response.get("refunds") or []
            cumulative_refund = _as_decimal(response.get("refund_amount", "0.00"))
            rows_total = sum((_as_decimal(row.get("refund_amount", "0.00")) for row in refund_rows), Decimal("0.00"))
            cumulative_refund = max(cumulative_refund, rows_total)
            confirmed_refund = sum(
                (_as_decimal(row.get("refund_amount", "0.00")) for row in refund_rows if row.get("bank_confirmed_at")),
                Decimal("0.00"),
            )
            payment.refunded_amount = min(confirmed_refund, payment.amount)
            payment.pending_refund_amount = max(Decimal("0.00"), cumulative_refund - payment.refunded_amount)
            payment.status = (
                "REFUNDED" if payment.refunded_amount >= payment.amount
                else "PARTIALLY_REFUNDED" if payment.refunded_amount > 0 and payment.pending_refund_amount == 0
                else "REFUND_PENDING"
            )
        else:
            payment.status = new_status
        payment.midtrans_transaction_id = response.get("transaction_id") or payment.midtrans_transaction_id
        payment.fraud_status = response.get("fraud_status") or payment.fraud_status
