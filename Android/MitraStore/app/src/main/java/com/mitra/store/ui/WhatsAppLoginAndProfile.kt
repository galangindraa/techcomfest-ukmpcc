package com.mitra.store.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.QrCode
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mitra.store.data.ActivePaymentSession
import com.mitra.store.data.AuthStorage
import com.mitra.store.data.CustomerOrderHistoryDto
import com.mitra.store.data.CustomerProfileDto
import com.mitra.store.data.DefaultBrandRed
import com.mitra.store.data.GroupedBackground
import com.mitra.store.data.MitraErrorSanitizer
import com.mitra.store.data.MitraStoreApi
import com.mitra.store.data.PaymentMethodChoice
import com.mitra.store.data.StoreVoucherDto
import com.mitra.store.data.WaLoginInitResponse
import com.mitra.store.data.formatIDR
import com.mitra.store.ui.theme.WhatsAppBadgeIcon
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun WhatsAppLoginContent(
    slug: String?,
    accentColor: Color,
    onAuthenticated: (CustomerProfileDto, String, List<StoreVoucherDto>?) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var challenge by remember { mutableStateOf<WaLoginInitResponse?>(null) }
    var isStarting by remember { mutableStateOf(false) }
    var isChecking by remember { mutableStateOf(false) }
    var statusText by remember { mutableStateOf<String?>(null) }
    var errorText by remember { mutableStateOf<String?>(null) }

    suspend fun startChallenge(openWaImmediately: Boolean) {
        isStarting = true
        errorText = null
        try {
            val init = MitraStoreApi.initWhatsAppLogin(slug)
            challenge = init
            statusText = "Kirim pesan di WhatsApp, lalu kembali ke aplikasi ini."
            if (openWaImmediately && init.waUrl.isNotBlank()) {
                runCatching {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(init.waUrl)))
                }
            }
        } catch (e: Exception) {
            errorText = MitraErrorSanitizer.fromThrowable(e, "Gagal menyiapkan verifikasi WhatsApp.")
        } finally {
            isStarting = false
        }
    }

    suspend fun checkStatus(manual: Boolean) {
        val ch = challenge ?: return
        if (manual) isChecking = true
        try {
            val res = MitraStoreApi.checkWhatsAppLoginStatus(ch.challengeId, slug)
            if (res.status.equals("verified", true) && res.customer != null && !res.token.isNullOrBlank()) {
                onAuthenticated(res.customer, res.token, res.vouchers)
            } else if (manual) {
                statusText = res.message ?: "Pesan WhatsApp belum diterima. Pastikan sudah menekan Kirim."
            }
        } catch (e: Exception) {
            if (manual) {
                errorText = MitraErrorSanitizer.fromThrowable(e)
            }
        } finally {
            if (manual) isChecking = false
        }
    }

    LaunchedEffect(challenge?.challengeId) {
        val ch = challenge ?: return@LaunchedEffect
        repeat(90) {
            delay(2500)
            checkStatus(manual = false)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        WhatsAppBadgeIcon(whiteGlyph = false, size = 54.dp)
        Text("Masuk Tanpa Password via WhatsApp", fontWeight = FontWeight.Bold, fontSize = 18.sp)
        Text(
            "Cukup kirim 1 pesan verifikasi lewat WhatsApp. Satu akun otomatis aktif di semua kedai MITRA.",
            fontSize = 13.sp,
            color = Color(0xFF64748B)
        )

        if (challenge == null) {
            Button(
                onClick = { scope.launch { startChallenge(openWaImmediately = true) } },
                enabled = !isStarting,
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF15803D)),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
            ) {
                if (isStarting) {
                    CircularProgressIndicator(color = Color.White, modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.width(8.dp))
                    Text("Menyiapkan WhatsApp...")
                } else {
                    WhatsAppBadgeIcon(whiteGlyph = true, size = 20.dp)
                    Spacer(Modifier.width(8.dp))
                    Text("Buka WhatsApp untuk Masuk", fontWeight = FontWeight.Bold)
                }
            }
        } else {
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = Color.White,
                border = BorderStroke(1.dp, Color(0xFFE2E8F0)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Menunggu Verifikasi WhatsApp", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text(
                        statusText ?: "Setelah pesan terkirim di WhatsApp, kembali ke sini dan ketuk Refresh.",
                        fontSize = 12.sp,
                        color = Color(0xFF475569)
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = {
                                val url = challenge?.waUrl.orEmpty()
                                if (url.isNotBlank()) {
                                    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                                }
                            },
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Buka WA Lagi", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color(0xFF15803D))
                        }
                        Button(
                            onClick = { scope.launch { checkStatus(manual = true) } },
                            enabled = !isChecking,
                            colors = ButtonDefaults.buttonColors(containerColor = accentColor),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(if (isChecking) "Cek..." else "Refresh", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }

        if (!errorText.isNullOrBlank()) {
            Text(errorText!!, fontSize = 12.sp, color = Color(0xFFDC2626))
        }
        Spacer(Modifier.height(16.dp))
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GlobalAccountBottomSheet(
    authStorage: AuthStorage,
    firstStoreSlug: String?,
    onDismiss: () -> Unit
) {
    val profile by authStorage.profile.collectAsState()

    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = GroupedBackground) {
        if (profile == null) {
            WhatsAppLoginContent(
                slug = firstStoreSlug ?: "kopi-kina",
                accentColor = DefaultBrandRed,
                onAuthenticated = { cust, tok, _ ->
                    authStorage.saveSession(cust, tok)
                    onDismiss()
                }
            )
        } else {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(62.dp)
                        .clip(CircleShape)
                        .background(DefaultBrandRed.copy(alpha = 0.14f)),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        profile!!.name.take(1).uppercase(),
                        fontSize = 24.sp,
                        fontWeight = FontWeight.Bold,
                        color = DefaultBrandRed
                    )
                }
                Text(profile!!.name, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                Text(profile!!.phone, fontFamily = FontFamily.Monospace, fontSize = 14.sp, color = Color(0xFF475569))
                Surface(shape = CircleShape, color = Color(0xFFDCFCE7)) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        WhatsAppBadgeIcon(whiteGlyph = false, size = 15.dp)
                        Text("Terverifikasi via WhatsApp", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color(0xFF15803D))
                    }
                }
                OutlinedButton(
                    onClick = {
                        authStorage.logout()
                        onDismiss()
                    },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.Logout, contentDescription = null, tint = Color(0xFFDC2626), modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Keluar Akun Member", color = Color(0xFFDC2626), fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileAndOrdersSheet(
    storeSlug: String,
    storeName: String,
    accentColor: Color,
    authStorage: AuthStorage,
    storeCustomer: CustomerProfileDto?,
    onDismiss: () -> Unit,
    onAuthenticated: (CustomerProfileDto, String, List<StoreVoucherDto>?) -> Unit,
    onOpenSplitCode: (String) -> Unit,
    onResumePayment: (ActivePaymentSession) -> Unit
) {
    val scope = rememberCoroutineScope()
    val token by authStorage.token.collectAsState()
    var activeOrders by remember { mutableStateOf<List<CustomerOrderHistoryDto>>(emptyList()) }
    var pastOrders by remember { mutableStateOf<List<CustomerOrderHistoryDto>>(emptyList()) }
    var loadingOrders by remember { mutableStateOf(false) }
    var busyOrderId by remember { mutableStateOf<String?>(null) }

    suspend fun loadOrders() {
        val tok = token ?: return
        loadingOrders = true
        runCatching {
            val res = MitraStoreApi.fetchCustomerOrders(
                slug = storeSlug,
                token = tok,
                phone = storeCustomer?.phone,
                customerId = storeCustomer?.id
            )
            activeOrders = res.activeOrders
            pastOrders = res.pastOrders
        }
        loadingOrders = false
    }

    LaunchedEffect(token, storeCustomer?.id) {
        if (!token.isNullOrBlank()) loadOrders()
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = GroupedBackground
    ) {
        if (storeCustomer == null || token.isNullOrBlank()) {
            WhatsAppLoginContent(
                slug = storeSlug,
                accentColor = accentColor,
                onAuthenticated = onAuthenticated
            )
        } else {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Profil & Pesanan", fontWeight = FontWeight.Bold, fontSize = 18.sp)
                    TextButton(onClick = onDismiss) { Text("Tutup") }
                }

                // Member Card
                Surface(shape = RoundedCornerShape(16.dp), color = Color.White) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            modifier = Modifier
                                .size(46.dp)
                                .clip(CircleShape)
                                .background(accentColor.copy(alpha = 0.14f)),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(storeCustomer.name.take(1).uppercase(), fontWeight = FontWeight.Bold, color = accentColor, fontSize = 18.sp)
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(storeCustomer.name, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            Text(storeCustomer.phone, fontSize = 12.sp, fontFamily = FontFamily.Monospace, color = Color(0xFF64748B))
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("${storeCustomer.points}", fontWeight = FontWeight.Bold, fontSize = 20.sp, color = accentColor)
                            Text("Poin $storeName", fontSize = 10.sp, color = Color(0xFF64748B))
                        }
                    }
                }

                // Active Orders
                Text("PESANAN AKTIF (${activeOrders.size})", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color(0xFF64748B))
                if (loadingOrders && activeOrders.isEmpty()) {
                    CircularProgressIndicator(modifier = Modifier.size(24.dp), color = accentColor)
                } else if (activeOrders.isEmpty()) {
                    Surface(shape = RoundedCornerShape(14.dp), color = Color.White, modifier = Modifier.fillMaxWidth()) {
                        Text("Belum ada pesanan aktif.", fontSize = 13.sp, color = Color(0xFF64748B), modifier = Modifier.padding(14.dp))
                    }
                } else {
                    activeOrders.forEach { order ->
                        OrderHistoryCard(
                            order = order,
                            accentColor = accentColor,
                            isBusy = busyOrderId == order.id,
                            onOpenSplit = { code -> onOpenSplitCode(code) },
                            onPayNow = {
                                scope.launch {
                                    busyOrderId = order.id
                                    runCatching {
                                        val charge = MitraStoreApi.chargeCorePayment(
                                            orderId = order.id,
                                            accessToken = null,
                                            method = PaymentMethodChoice.QRIS,
                                            customerToken = token
                                        )
                                        ActivePaymentSession(
                                            orderId = order.id,
                                            orderNumber = order.orderNumber,
                                            accessToken = null,
                                            customerToken = token,
                                            storeName = storeName,
                                            totalAmount = order.totalAmount,
                                            branchName = null,
                                            fulfillmentSummary = order.tableNumber ?: order.fulfillmentMethod ?: "Takeaway",
                                            paymentMethod = PaymentMethodChoice.QRIS,
                                            chargeData = charge
                                        )
                                    }.onSuccess { onResumePayment(it) }
                                    busyOrderId = null
                                }
                            }
                        )
                    }
                }

                // Past Orders
                if (pastOrders.isNotEmpty()) {
                    Text("RIWAYAT SELESAI (${pastOrders.size})", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color(0xFF64748B))
                    pastOrders.take(10).forEach { order ->
                        OrderHistoryCard(
                            order = order,
                            accentColor = accentColor,
                            isBusy = false,
                            onOpenSplit = {},
                            onPayNow = {}
                        )
                    }
                }

                OutlinedButton(
                    onClick = {
                        authStorage.logout()
                        onDismiss()
                    },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Keluar Akun Member", color = Color(0xFFDC2626), fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }
}

@Composable
private fun OrderHistoryCard(
    order: CustomerOrderHistoryDto,
    accentColor: Color,
    isBusy: Boolean,
    onOpenSplit: (String) -> Unit,
    onPayNow: () -> Unit
) {
    val isPending = order.status.equals("PENDING_PAYMENT", true)
    val splitCode = order.splitCode?.trim()?.ifEmpty { null }

    Surface(
        shape = RoundedCornerShape(14.dp),
        color = Color.White,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = isPending) {
                if (splitCode != null) onOpenSplit(splitCode) else onPayNow()
            }
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text(order.orderNumber, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (isPending) {
                        Icon(
                            if (splitCode != null) Icons.Default.Groups else Icons.Default.Schedule,
                            contentDescription = null,
                            tint = Color(0xFFD97706),
                            modifier = Modifier.size(14.dp)
                        )
                    }
                    Text(
                        order.statusLabel ?: order.status,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (isPending) Color(0xFFD97706) else accentColor
                    )
                }
            }
            order.items.take(3).forEach { it ->
                Text("${it.quantity.toInt()}x ${it.productName}", fontSize = 12.sp, color = Color(0xFF64748B))
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(order.createdAt.take(16), fontSize = 11.sp, color = Color(0xFF94A3B8))
                Text(formatIDR(order.totalAmount), fontWeight = FontWeight.Bold, fontSize = 13.sp, fontFamily = FontFamily.Monospace)
            }
            if (isPending) {
                HorizontalDivider(color = Color(0xFFF1F5F9))
                Button(
                    onClick = { if (splitCode != null) onOpenSplit(splitCode) else onPayNow() },
                    enabled = !isBusy,
                    colors = ButtonDefaults.buttonColors(containerColor = accentColor),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(
                        if (splitCode != null) Icons.Default.Groups else Icons.Default.QrCode,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        if (splitCode != null) "Buka Split Bill ($splitCode)"
                        else if (isBusy) "Menyiapkan QRIS..."
                        else "Lanjutkan Bayar",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }
    }
}
