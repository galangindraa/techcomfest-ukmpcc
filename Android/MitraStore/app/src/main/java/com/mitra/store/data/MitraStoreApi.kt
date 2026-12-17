package com.mitra.store.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

object MitraStoreApi {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        encodeDefaults = true
        explicitNulls = false
    }

    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    private suspend inline fun <reified T> execute(
        path: String,
        method: String = "GET",
        query: Map<String, String?> = emptyMap(),
        bodyJson: String? = null,
        bearerToken: String? = null
    ): T = withContext(Dispatchers.IO) {
        val cleanPath = path.trimStart('/')
        val urlBuilder = "${MitraConfig.API_BASE_URL}/$cleanPath".toHttpUrl().newBuilder()
        for ((k, v) in query) {
            if (!v.isNullOrBlank()) {
                urlBuilder.addQueryParameter(k, v)
            }
        }

        val reqBuilder = Request.Builder()
            .url(urlBuilder.build())
            .header("Accept", "application/json")

        if (!bearerToken.isNullOrBlank()) {
            reqBuilder.header("Authorization", "Bearer $bearerToken")
        }

        when (method.uppercase()) {
            "POST" -> reqBuilder.post((bodyJson ?: "{}").toRequestBody(jsonMediaType))
            "PATCH" -> reqBuilder.patch((bodyJson ?: "{}").toRequestBody(jsonMediaType))
            "PUT" -> reqBuilder.put((bodyJson ?: "{}").toRequestBody(jsonMediaType))
            "DELETE" -> reqBuilder.delete(bodyJson?.toRequestBody(jsonMediaType))
            else -> reqBuilder.get()
        }

        val response = client.newCall(reqBuilder.build()).execute()
        response.use { res ->
            val rawBody = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                val parsedErr = runCatching { json.decodeFromString<ApiErrorEnvelope>(rawBody) }.getOrNull()
                val rawMsg = parsedErr?.error?.message ?: parsedErr?.detail ?: parsedErr?.message
                val friendly = MitraErrorSanitizer.friendly(res.code, rawMsg)
                throw MitraApiException(res.code, friendly)
            }
            json.decodeFromString<T>(rawBody)
        }
    }

    // MARK: - Public Store Directory & Storefront

    suspend fun fetchDirectory(): List<StoreDirectoryItem> =
        execute("store/directory/list")

    suspend fun fetchStorefront(slug: String, branchId: String? = null): StorefrontPayload =
        execute("store/$slug", query = mapOf("branch_id" to branchId))

    // MARK: - Vouchers

    suspend fun fetchVouchers(
        slug: String,
        token: String? = null,
        phone: String? = null,
        customerId: String? = null
    ): List<StoreVoucherDto> {
        val res: VoucherListResponse = execute(
            path = "store/$slug/vouchers",
            query = mapOf("phone" to phone, "customer_id" to customerId),
            bearerToken = token
        )
        return res.vouchers
    }

    suspend fun validateVoucher(
        slug: String,
        code: String,
        subtotal: Double,
        phone: String? = null
    ): VoucherValidateResponse {
        @Serializable
        data class Payload(
            val code: String,
            val subtotal: Int,
            @SerialName("customer_phone") val customerPhone: String? = null
        )
        return execute(
            path = "store/$slug/vouchers/validate",
            method = "POST",
            bodyJson = json.encodeToString(Payload(code.trim(), subtotal.roundToInt(), phone))
        )
    }

    // MARK: - WhatsApp Global Customer Auth & Orders

    suspend fun initWhatsAppLogin(slug: String? = null): WaLoginInitResponse {
        @Serializable
        data class Payload(@SerialName("business_slug") val businessSlug: String? = null)
        return execute(
            path = "store/auth/wa/init",
            method = "POST",
            bodyJson = json.encodeToString(Payload(slug))
        )
    }

    suspend fun checkWhatsAppLoginStatus(challengeId: String, slug: String? = null): WaLoginStatusResponse =
        execute(
            path = "store/auth/wa/status/$challengeId",
            query = mapOf("business_slug" to slug)
        )

    suspend fun fetchGlobalCustomerMe(token: String): GlobalCustomerMeResponse =
        execute("store/global/customer/me", bearerToken = token)

    suspend fun fetchCustomerProfile(slug: String, token: String): CustomerProfileResponse =
        execute("store/$slug/customer/profile", bearerToken = token)

    suspend fun fetchCustomerOrders(
        slug: String,
        token: String,
        phone: String? = null,
        customerId: String? = null
    ): CustomerOrdersResponse =
        execute(
            path = "store/$slug/customer/orders",
            query = mapOf("phone" to phone, "customer_id" to customerId),
            bearerToken = token
        )

    // MARK: - Biteship Delivery

    suspend fun searchDeliveryAreas(slug: String, queryText: String): List<DeliveryAreaOption> {
        val res: DeliveryAreasResponse = execute(
            path = "store/$slug/delivery/areas",
            query = mapOf("q" to queryText)
        )
        return res.areas
    }

    suspend fun fetchDeliveryRates(
        slug: String,
        branchId: String?,
        areaId: String?,
        postalCode: String?,
        items: List<CartLineItem>
    ): List<DeliveryRateOption> {
        @Serializable
        data class RateItem(val name: String, val value: Int, val quantity: Int, val weight: Int = 350)
        @Serializable
        data class Payload(
            @SerialName("branch_id") val branchId: String? = null,
            @SerialName("destination_area_id") val areaId: String? = null,
            @SerialName("destination_postal_code") val postalCode: String? = null,
            val items: List<RateItem>
        )
        val mapped = items.map {
            RateItem(it.name, maxOf(1000, it.price.roundToInt()), it.quantity)
        }
        val res: DeliveryRatesResponse = execute(
            path = "store/$slug/delivery/rates",
            method = "POST",
            bodyJson = json.encodeToString(Payload(branchId, areaId, postalCode, mapped))
        )
        return res.rates
    }

    // MARK: - Order & Core API Payment

    suspend fun createOrder(
        slug: String,
        payload: CreateOrderRequest,
        customerToken: String?
    ): CreateOrderResponse =
        execute(
            path = "store/$slug/orders",
            method = "POST",
            bodyJson = json.encodeToString(payload),
            bearerToken = customerToken
        )

    suspend fun chargeCorePayment(
        orderId: String,
        accessToken: String?,
        method: PaymentMethodChoice,
        customerToken: String?
    ): CoreApiChargeResponse {
        @Serializable
        data class Payload(
            @SerialName("access_token") val accessToken: String? = null,
            @SerialName("payment_method") val paymentMethod: String
        )
        return execute(
            path = "store/orders/$orderId/charge",
            method = "POST",
            bodyJson = json.encodeToString(Payload(accessToken, method.rawValue)),
            bearerToken = customerToken
        )
    }

    suspend fun syncOrderPayment(
        orderId: String,
        accessToken: String?,
        customerToken: String?
    ): OrderStatusResponse {
        @Serializable
        data class Payload(@SerialName("access_token") val accessToken: String? = null)
        return execute(
            path = "store/orders/$orderId/sync-payment",
            method = "POST",
            bodyJson = json.encodeToString(Payload(accessToken)),
            bearerToken = customerToken
        )
    }

    // MARK: - Cross-Platform Split Bill

    suspend fun createOrderSplitBill(
        orderId: String,
        payload: CreateSplitBillRequest,
        customerToken: String?
    ): SplitBillRoomDto =
        execute(
            path = "store/orders/$orderId/split",
            method = "POST",
            bodyJson = json.encodeToString(payload),
            bearerToken = customerToken
        )

    suspend fun fetchSplitBillRoom(splitCode: String): SplitBillRoomDto =
        execute("store/split/${splitCode.trim().uppercase()}")

    suspend fun chargeSplitBillShare(
        splitCode: String,
        shareId: String,
        method: PaymentMethodChoice,
        payerName: String?
    ): CoreApiChargeResponse {
        @Serializable
        data class Payload(
            @SerialName("payment_method") val paymentMethod: String,
            @SerialName("payer_name") val payerName: String? = null
        )
        return execute(
            path = "store/split/${splitCode.trim().uppercase()}/shares/$shareId/charge",
            method = "POST",
            bodyJson = json.encodeToString(Payload(method.rawValue, payerName?.trim()?.ifEmpty { null }))
        )
    }

    suspend fun syncSplitBillSharePayment(
        splitCode: String,
        shareId: String
    ): SplitShareSyncResponse =
        execute(
            path = "store/split/${splitCode.trim().uppercase()}/shares/$shareId/sync-payment",
            method = "POST"
        )
}
