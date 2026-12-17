package com.mitra.store.data

import androidx.compose.ui.graphics.Color
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.roundToLong

object MitraConfig {
    const val BASE_WEB_URL = "https://frontend-zeta-one-lkftmiwcdb.vercel.app"
    const val API_BASE_URL = "$BASE_WEB_URL/api/v1"
}

val DefaultBrandRed = Color(0xFFDC2626)
val GroupedBackground = Color(0xFFF2F2F7)
val SecondaryFill = Color(0xFFE5E5EA)

fun formatIDR(amount: Double): String {
    val rounded = amount.roundToLong()
    val fmt = NumberFormat.getNumberInstance(Locale("id", "ID"))
    return "Rp ${fmt.format(rounded)}"
}

fun parseHexColor(hex: String?, fallback: Color = DefaultBrandRed): Color {
    val raw = hex?.trim()?.removePrefix("#") ?: return fallback
    if (raw.length != 6) return fallback
    return try {
        val value = raw.toLong(16)
        Color(
            red = ((value shr 16) and 0xFF).toInt(),
            green = ((value shr 8) and 0xFF).toInt(),
            blue = (value and 0xFF).toInt(),
            alpha = 255
        )
    } catch (_: Exception) {
        fallback
    }
}

fun resolveAssetUrl(raw: String?): String? {
    val trimmed = raw?.trim() ?: return null
    if (trimmed.isEmpty()) return null
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed
    val clean = trimmed.removePrefix("/")
    return "${MitraConfig.BASE_WEB_URL}/$clean"
}

// MARK: - Error Handling

@Serializable
data class ApiErrorEnvelope(
    val error: InnerError? = null,
    val detail: String? = null,
    val message: String? = null
) {
    @Serializable
    data class InnerError(val code: String? = null, val message: String? = null)
}

class MitraApiException(
    val statusCode: Int,
    override val message: String
) : Exception(message)

object MitraErrorSanitizer {
    private val technicalMarkers = listOf(
        "not found", "internal server error", "bad gateway", "service unavailable",
        "gateway timeout", "function_invocation_failed", "unauthorized", "forbidden",
        "bad request", "unprocessable entity", "too many requests", "status code",
        "http 4", "http 5", "traceback", "sqlalchemy", "asyncmy", "sockettimeout",
        "unknownhost", "connectexception", "<!doctype", "<html"
    )

    fun isTechnical(raw: String?): Boolean {
        val t = raw?.trim().orEmpty()
        if (t.isEmpty()) return true
        val lower = t.lowercase(Locale.ROOT)
        if (Regex("\\b(400|401|403|404|405|408|422|429|500|502|503|504)\\b").containsMatchIn(lower)) {
            return true
        }
        return technicalMarkers.any { lower.contains(it) }
    }

    fun friendly(statusCode: Int, serverMessage: String? = null, fallback: String? = null): String {
        val clean = serverMessage?.trim()
        if (!clean.isNullOrEmpty() && !isTechnical(clean)) return clean
        if (!fallback.isNullOrEmpty()) return fallback
        return when (statusCode) {
            400, 422 -> "Data yang dimasukkan belum sesuai. Mohon periksa kembali."
            401 -> "Sesi Anda telah berakhir. Silakan masuk kembali."
            403 -> "Layanan ini belum tersedia saat ini."
            404 -> "Data atau layanan tidak ditemukan saat ini."
            408, 504 -> "Koneksi membutuhkan waktu terlalu lama. Silakan coba lagi."
            429 -> "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi."
            in 500..599 -> "Layanan sedang sibuk sementara. Coba beberapa saat lagi."
            else -> "Terjadi kendala koneksi. Periksa internet Anda lalu coba lagi."
        }
    }

    fun fromThrowable(t: Throwable, fallback: String = "Terjadi kendala sementara. Silakan coba lagi."): String {
        if (t is MitraApiException) {
            return friendly(t.statusCode, t.message, if (t.statusCode == 404) fallback else null)
        }
        val msg = t.message
        return if (isTechnical(msg)) fallback else msg ?: fallback
    }
}

// MARK: - Directory & Storefront Models

@Serializable
data class StoreDirectoryItem(
    val id: String,
    @SerialName("business_name") val businessName: String,
    @SerialName("business_type") val businessType: String = "coffee_shop",
    @SerialName("logo_url") val logoUrl: String? = null,
    @SerialName("promo_banner_url") val promoBannerUrl: String? = null,
    @SerialName("store_accent_color") val storeAccentColor: String? = null,
    @SerialName("store_hours") val storeHours: String? = null,
    @SerialName("store_description") val storeDescription: String? = null,
    @SerialName("business_address") val businessAddress: String? = null,
    @SerialName("branches_count") val branchesCount: Int? = null,
    @SerialName("online_store_enabled") val onlineStoreEnabled: Boolean? = true,
    val slug: String
) {
    val accentColor: Color get() = parseHexColor(storeAccentColor)
    val shareUrl: String get() = "${MitraConfig.BASE_WEB_URL}/store/$slug"
    val displayTypeLabel: String
        get() = when (businessType.lowercase(Locale.ROOT)) {
            "coffee_shop" -> "Kedai Kopi"
            "cafe" -> "Kafe & Bistro"
            "restaurant" -> "Restoran"
            "bakery" -> "Bakery & Pastry"
            "retail" -> "Toko Ritel"
            else -> "Kuliner & Kopi"
        }
}

@Serializable
data class StoreBranchDto(
    val id: String,
    val name: String,
    val code: String? = null,
    val address: String? = null,
    @SerialName("phone_number") val phoneNumber: String? = null,
    @SerialName("is_main") val isMain: Boolean? = false
) {
    val displayName: String
        get() = name.replace("(Pusat)", "", ignoreCase = true).trim().ifEmpty { name }
}

@Serializable
data class StoreProductDto(
    val id: String,
    val name: String,
    val description: String? = null,
    val category: String? = null,
    val unit: String? = null,
    val price: Double = 0.0,
    @SerialName("image_url") val imageUrl: String? = null,
    @SerialName("is_available") val isAvailable: Boolean? = null,
    val available: Boolean? = null,
    @SerialName("is_delivery_available") val isDeliveryAvailable: Boolean? = true,
    @SerialName("max_producible") val maxProducible: Int? = null
) {
    val inStock: Boolean get() = available ?: isAvailable ?: true
    val canDeliver: Boolean get() = isDeliveryAvailable ?: true
    val isDrink: Boolean
        get() {
            val c = (category ?: "").lowercase(Locale.ROOT)
            val n = name.lowercase(Locale.ROOT)
            return listOf("minum", "kopi", "coffee", "beverage", "tea", "drink").any { c.contains(it) } ||
                listOf("americano", "latte", "kopi", "espresso", "matcha", "chocolate").any { n.contains(it) }
        }
}

@Serializable
data class StorefrontPayload(
    @SerialName("business_name") val businessName: String = "MITRA Store",
    @SerialName("logo_url") val logoUrl: String? = null,
    @SerialName("promo_banner_url") val promoBannerUrl: String? = null,
    val description: String? = null,
    val address: String? = null,
    @SerialName("opening_hours") val openingHours: String? = null,
    @SerialName("accent_color") val accentColorHex: String? = null,
    val whatsapp: String? = null,
    @SerialName("payment_enabled") val paymentEnabled: Boolean? = true,
    @SerialName("delivery_enabled") val deliveryEnabled: Boolean? = false,
    @SerialName("delivery_origin_area") val deliveryOriginArea: String? = null,
    @SerialName("active_voucher_count") val activeVoucherCount: Int? = 0,
    @SerialName("has_active_vouchers") val hasActiveVouchers: Boolean? = false,
    @SerialName("selected_branch_id") val selectedBranchId: String? = null,
    @SerialName("selected_branch_name") val selectedBranchName: String? = null,
    val branches: List<StoreBranchDto> = emptyList(),
    val products: List<StoreProductDto> = emptyList()
) {
    val accentColor: Color get() = parseHexColor(accentColorHex)
}

// MARK: - Cart

data class CartLineItem(
    val id: String,
    val productId: String,
    val name: String,
    val price: Double,
    val quantity: Int,
    val imageUrl: String?,
    val temperature: String?,
    val sugar: String?,
    val ice: String?,
    val notes: String?,
    val isDeliveryAvailable: Boolean
) {
    val customizationSummary: String?
        get() = listOfNotNull(temperature, sugar, ice, notes)
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .joinToString(" · ")
            .ifEmpty { null }

    val subtotal: Double get() = price * quantity
}

// MARK: - Vouchers

@Serializable
data class StoreVoucherDto(
    val code: String,
    val title: String,
    val description: String? = null,
    @SerialName("discount_type") val discountType: String = "FIXED",
    @SerialName("discount_value") val discountValue: Double = 0.0,
    @SerialName("min_order") val minOrder: Double? = null,
    @SerialName("max_discount") val maxDiscount: Double? = null
) {
    val isPercent: Boolean get() = discountType.equals("PERCENT", ignoreCase = true)
    val shortBadgeValue: String
        get() = when {
            isPercent -> "${discountValue.roundToLong()}%"
            discountValue >= 1000 && discountValue.roundToLong() % 1000L == 0L -> "Rp ${discountValue.roundToLong() / 1000}rb"
            else -> formatIDR(discountValue)
        }
}

@Serializable
data class VoucherListResponse(val vouchers: List<StoreVoucherDto> = emptyList())

@Serializable
data class VoucherValidateResponse(
    val valid: Boolean = false,
    val code: String = "",
    val title: String = "",
    @SerialName("discount_amount") val discountAmount: Double = 0.0,
    @SerialName("final_subtotal") val finalSubtotal: Double = 0.0,
    val message: String = ""
)

// MARK: - Customer Auth & History

@Serializable
data class CustomerProfileDto(
    val id: String,
    val name: String,
    val phone: String,
    val email: String? = null,
    val points: Int = 0,
    @SerialName("membership_tier") val membershipTier: String = "MEMBER_REGULER",
    @SerialName("total_orders") val totalOrders: Int? = null,
    @SerialName("total_spent") val totalSpent: Double? = null,
    @SerialName("joined_at") val joinedAt: String? = null
)

@Serializable
data class CustomerProfileResponse(
    val status: String = "ok",
    val customer: CustomerProfileDto,
    val vouchers: List<StoreVoucherDto>? = null
)

@Serializable
data class GlobalCustomerMeResponse(
    val status: String = "ok",
    val customer: CustomerProfileDto
)

@Serializable
data class WaLoginInitResponse(
    val status: String = "pending",
    @SerialName("challenge_id") val challengeId: String,
    @SerialName("bot_phone") val botPhone: String = "",
    @SerialName("message_text") val messageText: String = "",
    @SerialName("wa_url") val waUrl: String = "",
    @SerialName("expires_in_seconds") val expiresInSeconds: Int = 300
)

@Serializable
data class WaLoginStatusResponse(
    val status: String = "pending",
    val message: String? = null,
    val customer: CustomerProfileDto? = null,
    val token: String? = null,
    val vouchers: List<StoreVoucherDto>? = null
)

@Serializable
data class CustomerOrderItemDto(
    val id: String,
    @SerialName("product_name") val productName: String,
    val quantity: Double = 1.0,
    val subtotal: Double = 0.0
)

@Serializable
data class CustomerOrderHistoryDto(
    val id: String,
    @SerialName("order_number") val orderNumber: String,
    val status: String,
    @SerialName("status_label") val statusLabel: String? = null,
    @SerialName("payment_status") val paymentStatus: String? = null,
    @SerialName("total_amount") val totalAmount: Double = 0.0,
    @SerialName("fulfillment_method") val fulfillmentMethod: String? = null,
    @SerialName("table_number") val tableNumber: String? = null,
    @SerialName("courier_service_name") val courierServiceName: String? = null,
    @SerialName("driver_name") val driverName: String? = null,
    @SerialName("tracking_url") val trackingUrl: String? = null,
    @SerialName("split_code") val splitCode: String? = null,
    @SerialName("split_mode") val splitMode: String? = null,
    @SerialName("created_at") val createdAt: String = "",
    val items: List<CustomerOrderItemDto> = emptyList()
)

@Serializable
data class CustomerOrdersResponse(
    val status: String = "ok",
    @SerialName("active_orders") val activeOrders: List<CustomerOrderHistoryDto> = emptyList(),
    @SerialName("past_orders") val pastOrders: List<CustomerOrderHistoryDto> = emptyList()
)

// MARK: - Delivery

@Serializable
data class DeliveryAreaOption(
    val id: String,
    val name: String,
    @SerialName("postal_code") val postalCode: String? = null
)

@Serializable
data class DeliveryAreasResponse(val areas: List<DeliveryAreaOption> = emptyList())

@Serializable
data class DeliveryRateOption(
    @SerialName("courier_code") val courierCode: String,
    @SerialName("courier_name") val courierName: String,
    @SerialName("courier_service_code") val courierServiceCode: String,
    @SerialName("courier_service_name") val courierServiceName: String,
    val duration: String? = null,
    val price: Double = 0.0
) {
    val id: String get() = "$courierCode-$courierServiceCode"
}

@Serializable
data class DeliveryRatesResponse(val rates: List<DeliveryRateOption> = emptyList())

// MARK: - Checkout & Midtrans Core API Payment

enum class PaymentMethodChoice(
    val rawValue: String,
    val shortName: String,
    val subtitle: String
) {
    QRIS("qris", "QRIS Instan", "GoPay, OVO, DANA, ShopeePay, M-Banking"),
    BCA_VA("bca_va", "BCA VA", "BCA Virtual Account"),
    BNI_VA("bni_va", "BNI VA", "BNI Virtual Account"),
    BRI_VA("bri_va", "BRI VA", "BRI Virtual Account"),
    MANDIRI("mandiri", "Mandiri", "Mandiri Bill Payment")
}

@Serializable
data class CreateOrderItemRequest(
    @SerialName("product_id") val productId: String,
    val quantity: Int,
    val notes: String? = null
)

@Serializable
data class CreateOrderRequest(
    @SerialName("customer_name") val customerName: String,
    @SerialName("customer_phone") val customerPhone: String,
    @SerialName("table_number") val tableNumber: String? = null,
    @SerialName("branch_id") val branchId: String? = null,
    @SerialName("fulfillment_method") val fulfillmentMethod: String = "COUNTER_PICKUP",
    @SerialName("delivery_address") val deliveryAddress: String? = null,
    @SerialName("delivery_area_id") val deliveryAreaId: String? = null,
    @SerialName("delivery_postal_code") val deliveryPostalCode: String? = null,
    @SerialName("delivery_note") val deliveryNote: String? = null,
    @SerialName("courier_company") val courierCompany: String? = null,
    @SerialName("courier_type") val courierType: String? = null,
    @SerialName("courier_service_name") val courierServiceName: String? = null,
    val notes: String? = null,
    @SerialName("voucher_code") val voucherCode: String? = null,
    val items: List<CreateOrderItemRequest>
)

@Serializable
data class CreateOrderResponse(
    val id: String,
    @SerialName("order_number") val orderNumber: String,
    @SerialName("access_token") val accessToken: String,
    @SerialName("total_amount") val totalAmount: Double,
    @SerialName("shipping_fee") val shippingFee: Double? = 0.0,
    @SerialName("fulfillment_method") val fulfillmentMethod: String? = null,
    val status: String
)

@Serializable
data class VirtualAccountInfo(
    val bank: String,
    @SerialName("va_number") val vaNumber: String
)

@Serializable
data class CoreApiChargeResponse(
    @SerialName("payment_id") val paymentId: String,
    @SerialName("order_id") val orderId: String,
    @SerialName("payment_type") val paymentType: String = "",
    @SerialName("payment_method") val paymentMethod: String = "",
    val status: String = "PENDING",
    val amount: Double = 0.0,
    val currency: String = "IDR",
    @SerialName("qr_code_url") val qrCodeUrl: String? = null,
    @SerialName("qr_string") val qrString: String? = null,
    @SerialName("va_numbers") val vaNumbers: List<VirtualAccountInfo>? = null,
    @SerialName("bill_key") val billKey: String? = null,
    @SerialName("biller_code") val billerCode: String? = null,
    @SerialName("expiry_time") val expiryTime: String? = null
)

@Serializable
data class OrderStatusResponse(
    val id: String,
    @SerialName("order_number") val orderNumber: String,
    val status: String,
    @SerialName("payment_status") val paymentStatus: String,
    @SerialName("total_amount") val totalAmount: Double = 0.0
) {
    val isPaid: Boolean
        get() = status.equals("CONFIRMED", true) ||
            status.equals("PREPARING", true) ||
            paymentStatus.equals("SUCCESS", true) ||
            paymentStatus.equals("PAID", true)
}

// MARK: - Cross-Platform Split Bill Models

@Serializable
data class SplitBillShareItemDto(
    val name: String,
    val quantity: Double = 1.0,
    val subtotal: Double = 0.0
)

@Serializable
data class SplitBillShareDto(
    val id: String,
    @SerialName("share_number") val shareNumber: Int,
    val label: String,
    val amount: Double,
    val items: List<SplitBillShareItemDto> = emptyList(),
    val status: String = "PENDING",
    @SerialName("payment_method") val paymentMethod: String? = null,
    @SerialName("paid_by_name") val paidByName: String? = null,
    @SerialName("paid_at") val paidAt: String? = null
) {
    val isPaid: Boolean get() = status.equals("PAID", ignoreCase = true)
}

@Serializable
data class SplitBillOrderItemDto(
    val id: String,
    @SerialName("product_name") val productName: String,
    val quantity: Double = 1.0,
    val unit: String? = null,
    @SerialName("unit_price") val unitPrice: Double = 0.0,
    val subtotal: Double = 0.0
)

@Serializable
data class SplitBillRoomDto(
    @SerialName("split_code") val splitCode: String,
    @SerialName("split_mode") val splitMode: String = "EQUAL",
    @SerialName("share_url") val shareUrl: String,
    @SerialName("deep_link_url") val deepLinkUrl: String = "",
    @SerialName("order_id") val orderId: String,
    @SerialName("order_number") val orderNumber: String,
    @SerialName("order_status") val orderStatus: String = "PENDING_PAYMENT",
    @SerialName("payment_status") val paymentStatus: String = "PENDING",
    @SerialName("customer_name") val customerName: String = "",
    @SerialName("fulfillment_method") val fulfillmentMethod: String? = null,
    @SerialName("table_label") val tableLabel: String? = null,
    @SerialName("branch_id") val branchId: String? = null,
    @SerialName("branch_name") val branchName: String? = null,
    @SerialName("business_slug") val businessSlug: String,
    @SerialName("business_name") val businessName: String,
    @SerialName("logo_url") val logoUrl: String? = null,
    @SerialName("accent_color") val accentColorHex: String? = null,
    @SerialName("total_amount") val totalAmount: Double = 0.0,
    @SerialName("paid_amount") val paidAmount: Double = 0.0,
    @SerialName("remaining_amount") val remainingAmount: Double = 0.0,
    @SerialName("paid_count") val paidCount: Int = 0,
    @SerialName("total_shares") val totalShares: Int = 0,
    @SerialName("all_paid") val allPaid: Boolean = false,
    @SerialName("created_at") val createdAt: String? = null,
    val items: List<SplitBillOrderItemDto> = emptyList(),
    val shares: List<SplitBillShareDto> = emptyList()
) {
    val accentColor: Color get() = parseHexColor(accentColorHex)
    val progressFraction: Float
        get() = if (totalShares > 0) (paidCount.toFloat() / totalShares.toFloat()).coerceIn(0f, 1f) else 0f
}

@Serializable
data class SplitBillShareInput(
    val label: String,
    val amount: Double,
    val items: List<SplitBillShareItemDto>? = null
)

@Serializable
data class CreateSplitBillRequest(
    @SerialName("access_token") val accessToken: String? = null,
    val mode: String = "EQUAL",
    val participants: Int? = 2,
    @SerialName("participant_names") val participantNames: List<String>? = null,
    val shares: List<SplitBillShareInput>? = null
)

@Serializable
data class SplitShareSyncResponse(
    @SerialName("share_id") val shareId: String,
    @SerialName("share_status") val shareStatus: String,
    @SerialName("payment_status") val paymentStatus: String,
    @SerialName("all_paid") val allPaid: Boolean,
    @SerialName("order_status") val orderStatus: String,
    val room: SplitBillRoomDto
) {
    val isSharePaid: Boolean
        get() = shareStatus.equals("PAID", true) ||
            paymentStatus.equals("SUCCESS", true) ||
            paymentStatus.equals("PAID", true)
}

data class ActivePaymentSession(
    val orderId: String,
    val orderNumber: String,
    val accessToken: String?,
    val customerToken: String?,
    val storeName: String,
    val totalAmount: Double,
    val branchName: String?,
    val fulfillmentSummary: String,
    val paymentMethod: PaymentMethodChoice,
    val chargeData: CoreApiChargeResponse
)
