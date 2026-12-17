package com.mitra.store.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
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
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.QrCode
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.RadioButtonUnchecked
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.mitra.store.data.ActivePaymentSession
import com.mitra.store.data.CoreApiChargeResponse
import com.mitra.store.data.GroupedBackground
import com.mitra.store.data.MitraErrorSanitizer
import com.mitra.store.data.MitraStoreApi
import com.mitra.store.data.ParsedQrCode
import com.mitra.store.data.PaymentMethodChoice
import com.mitra.store.data.SplitBillRoomDto
import com.mitra.store.data.SplitBillShareDto
import com.mitra.store.data.formatIDR
import com.mitra.store.data.generateQrBitmap
import com.mitra.store.ui.theme.PaymentLogoBadge
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToLong

private fun copyToClipboard(context: Context, label: String, text: String) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    cm.setPrimaryClip(ClipData.newPlainText(label, text))
    Toast.makeText(context, "$label tersalin", Toast.LENGTH_SHORT).show()
}

// MARK: - Single Order Native QRIS / VA Payment Sheet

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CorePaymentBottomSheet(
    session: ActivePaymentSession,
    accentColor: Color,
    onDismiss: () -> Unit,
    onPaid: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var remainingSeconds by remember { mutableIntStateOf(1800) }
    var checking by remember { mutableStateOf(false) }
    var statusFeedback by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(session.orderId) {
        var tick = 0
        while (remainingSeconds > 0) {
            delay(1000)
            remainingSeconds--
            tick++
            if (tick % 3 == 0) {
                runCatching {
                    MitraStoreApi.syncOrderPayment(session.orderId, session.accessToken, session.customerToken)
                }.onSuccess { res ->
                    if (res.isPaid) {
                        onPaid()
                        return@LaunchedEffect
                    }
                }
            }
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = GroupedBackground
    ) {
        PaymentContentBody(
            title = "Pembayaran ${session.paymentMethod.shortName}",
            subtitle = "${session.storeName} · ${session.orderNumber}",
            amount = session.totalAmount,
            method = session.paymentMethod,
            charge = session.chargeData,
            accentColor = accentColor,
            remainingSeconds = remainingSeconds,
            checking = checking,
            statusFeedback = statusFeedback,
            onCopy = { lbl, txt -> copyToClipboard(context, lbl, txt) },
            onClose = onDismiss,
            onManualCheck = {
                scope.launch {
                    checking = true
                    try {
                        val res = MitraStoreApi.syncOrderPayment(session.orderId, session.accessToken, session.customerToken)
                        if (res.isPaid) onPaid()
                        else statusFeedback = "Pembayaran belum terdeteksi. Coba lagi sebentar."
                    } catch (e: Exception) {
                        statusFeedback = MitraErrorSanitizer.fromThrowable(e)
                    } finally {
                        checking = false
                    }
                }
            }
        )
    }
}

@Composable
private fun PaymentContentBody(
    title: String,
    subtitle: String,
    amount: Double,
    method: PaymentMethodChoice,
    charge: CoreApiChargeResponse,
    accentColor: Color,
    remainingSeconds: Int,
    checking: Boolean,
    statusFeedback: String?,
    onCopy: (String, String) -> Unit,
    onClose: () -> Unit,
    onManualCheck: () -> Unit
) {
    val mins = (remainingSeconds.coerceAtLeast(0)) / 60
    val secs = (remainingSeconds.coerceAtLeast(0)) % 60
    val countdown = String.format("%02d:%02d", mins, secs)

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
            Text(title, fontWeight = FontWeight.Bold, fontSize = 17.sp)
            TextButton(onClick = onClose) { Text("Tutup") }
        }

        // Amount Header Card
        Surface(shape = RoundedCornerShape(16.dp), color = Color.White) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.weight(1f)) {
                        PaymentLogoBadge(method, width = 58.dp, height = 32.dp)
                        Text(subtitle, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF475569))
                    }
                    Surface(shape = CircleShape, color = Color(0xFFFFF7ED)) {
                        Text(
                            countdown,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                            color = Color(0xFFD97706),
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                        )
                    }
                }
                HorizontalDivider(color = Color(0xFFF1F5F9))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column {
                        Text("Total Tagihan", fontSize = 11.sp, color = Color(0xFF64748B))
                        Text(formatIDR(amount), fontSize = 24.sp, fontWeight = FontWeight.Bold, color = accentColor, fontFamily = FontFamily.Monospace)
                    }
                    OutlinedButton(
                        onClick = { onCopy("Nominal", amount.roundToLong().toString()) },
                        shape = CircleShape
                    ) {
                        Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(14.dp))
                        Spacer(Modifier.width(5.dp))
                        Text("Salin", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        // QRIS or VA Card
        Surface(shape = RoundedCornerShape(16.dp), color = Color.White, modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (method == PaymentMethodChoice.QRIS) {
                    Text("Scan Kode QRIS", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    val qrBitmap = remember(charge.qrString) { charge.qrString?.let { generateQrBitmap(it, 560) } }
                    if (qrBitmap != null) {
                        Image(
                            bitmap = qrBitmap.asImageBitmap(),
                            contentDescription = "Kode QRIS",
                            modifier = Modifier
                                .size(220.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(Color.White)
                                .padding(8.dp)
                        )
                    } else if (!charge.qrCodeUrl.isNullOrBlank()) {
                        AsyncImage(
                            model = charge.qrCodeUrl,
                            contentDescription = "QRIS",
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.size(220.dp)
                        )
                    }
                    Text(
                        "Mendukung GoPay, OVO, DANA, ShopeePay, BCA Mobile, Livin', BRImo, BNI Mobile, dan aplikasi QRIS lainnya.",
                        fontSize = 11.sp,
                        color = Color(0xFF64748B)
                    )
                } else {
                    val va = charge.vaNumbers?.firstOrNull()
                    if (va != null) {
                        Text("Nomor Virtual Account (${va.bank.uppercase()})", fontSize = 12.sp, color = Color(0xFF64748B))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(va.vaNumber, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                            Button(
                                onClick = { onCopy("Nomor VA", va.vaNumber) },
                                colors = ButtonDefaults.buttonColors(containerColor = accentColor),
                                shape = CircleShape
                            ) { Text("Salin", fontSize = 12.sp, fontWeight = FontWeight.Bold) }
                        }
                    } else if (!charge.billKey.isNullOrBlank()) {
                        if (!charge.billerCode.isNullOrBlank()) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column {
                                    Text("Kode Perusahaan (Biller Code)", fontSize = 11.sp, color = Color(0xFF64748B))
                                    Text(charge.billerCode, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                                }
                                TextButton(onClick = { onCopy("Biller Code", charge.billerCode) }) { Text("Salin") }
                            }
                            HorizontalDivider()
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Column {
                                Text("Kode Pembayaran (Bill Key)", fontSize = 11.sp, color = Color(0xFF64748B))
                                Text(charge.billKey, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                            }
                            TextButton(onClick = { onCopy("Bill Key", charge.billKey) }) { Text("Salin") }
                        }
                    }
                }
            }
        }

        Text(
            statusFeedback ?: "Mengecek status pembayaran secara otomatis setiap 3 detik...",
            fontSize = 12.sp,
            color = Color(0xFF475569)
        )

        Button(
            onClick = onManualCheck,
            enabled = !checking,
            colors = ButtonDefaults.buttonColors(containerColor = accentColor),
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier
                .fillMaxWidth()
                .height(50.dp)
        ) {
            Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text(if (checking) "Memeriksa Status..." else "Saya Sudah Bayar · Cek Status", fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(18.dp))
    }
}

// MARK: - Join Split Bill Dialog

@Composable
fun JoinSplitBillDialog(
    accentColor: Color,
    onDismiss: () -> Unit,
    onScanQr: () -> Unit,
    onJoined: (SplitBillRoomDto) -> Unit
) {
    val scope = rememberCoroutineScope()
    var codeInput by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    fun submitCode() {
        val raw = codeInput.trim()
        val parsed = ParsedQrCode.parse(raw)
        val cleanCode = (parsed?.splitCode ?: raw).trim().uppercase()
        if (cleanCode.isEmpty()) {
            errorMsg = "Masukkan kode Split Bill terlebih dahulu."
            return
        }
        scope.launch {
            loading = true
            errorMsg = null
            try {
                val room = MitraStoreApi.fetchSplitBillRoom(cleanCode)
                onJoined(room)
            } catch (e: Exception) {
                errorMsg = MitraErrorSanitizer.fromThrowable(e, "Kode Split Bill tidak ditemukan.")
            } finally {
                loading = false
            }
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Gabung Ruang Split Bill", fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Masukkan kode patungan dari teman (Web atau iPhone), atau pindai QR Split Bill.", fontSize = 12.sp, color = Color(0xFF475569))
                OutlinedTextField(
                    value = codeInput,
                    onValueChange = { codeInput = it.uppercase() },
                    placeholder = { Text("Contoh: KOPI-7F3A9") },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedButton(
                    onClick = onScanQr,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.QrCodeScanner, contentDescription = null, tint = accentColor, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Scan QR Split Bill", fontWeight = FontWeight.Bold, color = accentColor)
                }
                if (!errorMsg.isNullOrBlank()) {
                    Text(errorMsg!!, fontSize = 12.sp, color = Color(0xFFDC2626))
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { submitCode() },
                enabled = !loading && codeInput.isNotBlank(),
                colors = ButtonDefaults.buttonColors(containerColor = accentColor)
            ) {
                Text(if (loading) "Mencari..." else "Buka Ruang")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Batal") }
        }
    )
}

// MARK: - Real-Time Cross-Platform Split Bill Room Screen

private data class ActiveSplitShareCharge(
    val share: SplitBillShareDto,
    val method: PaymentMethodChoice,
    val charge: CoreApiChargeResponse
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SplitBillRoomScreen(
    initialRoom: SplitBillRoomDto,
    defaultPayerName: String? = null,
    onClose: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var room by remember { mutableStateOf(initialRoom) }
    var showQr by remember { mutableStateOf(true) }
    var refreshing by remember { mutableStateOf(false) }
    var pickingShare by remember { mutableStateOf<SplitBillShareDto?>(null) }
    var activeShareCharge by remember { mutableStateOf<ActiveSplitShareCharge?>(null) }
    var feedbackMsg by remember { mutableStateOf<String?>(null) }

    val accentColor = room.accentColor

    suspend fun refreshRoom(manual: Boolean) {
        if (manual) refreshing = true
        runCatching { MitraStoreApi.fetchSplitBillRoom(room.splitCode) }
            .onSuccess { latest ->
                room = latest
                if (manual) feedbackMsg = "Status terbaru sudah diperbarui."
            }
            .onFailure {
                if (manual) feedbackMsg = MitraErrorSanitizer.fromThrowable(it)
            }
        if (manual) refreshing = false
    }

    // Live 3-second polling so Web and iOS payments appear immediately on Android
    LaunchedEffect(room.splitCode, room.allPaid) {
        while (!room.allPaid) {
            delay(3000)
            refreshRoom(manual = false)
        }
    }

    Scaffold(
        containerColor = GroupedBackground,
        topBar = {
            Surface(color = GroupedBackground) {
                Column {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(54.dp)
                            .padding(horizontal = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        IconButton(onClick = onClose) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Tutup", tint = accentColor)
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Ruang Split Bill", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            Text(room.businessName, fontSize = 11.sp, color = Color(0xFF64748B))
                        }
                        IconButton(onClick = {
                            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(
                                    Intent.EXTRA_TEXT,
                                    "Yuk patungan bayar pesanan ${room.orderNumber} di ${room.businessName}. Kode: ${room.splitCode}\n${room.shareUrl}"
                                )
                            }
                            context.startActivity(Intent.createChooser(shareIntent, "Bagikan Split Bill"))
                        }) {
                            Icon(Icons.Default.Share, contentDescription = "Bagikan", tint = accentColor)
                        }
                    }
                    HorizontalDivider(color = Color(0x14000000))
                }
            }
        },
        bottomBar = {
            Surface(color = Color.White, shadowElevation = 4.dp) {
                Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        feedbackMsg ?: if (room.allPaid) "Semua patungan lunas. Pesanan otomatis masuk ke dapur."
                        else "Sinkronisasi real-time Android, iOS & Web aktif setiap 3 detik",
                        fontSize = 11.sp,
                        color = Color(0xFF64748B)
                    )
                    Button(
                        onClick = {
                            if (room.allPaid) onClose()
                            else scope.launch { refreshRoom(manual = true) }
                        },
                        enabled = !refreshing,
                        colors = ButtonDefaults.buttonColors(containerColor = if (room.allPaid) Color(0xFF16A34A) else accentColor),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                    ) {
                        Text(
                            if (room.allPaid) "Selesai · Kembali ke Toko"
                            else if (refreshing) "Menyegarkan..."
                            else "Segarkan Status Patungan",
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Room Progress Card
            Surface(shape = RoundedCornerShape(18.dp), color = Color.White) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text(room.orderNumber, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text(room.branchName ?: room.tableLabel ?: "Patungan Bayar", fontSize = 12.sp, color = Color(0xFF64748B))
                        }
                        Surface(
                            onClick = { copyToClipboard(context, "Kode Split Bill", room.splitCode) },
                            shape = CircleShape,
                            color = accentColor.copy(alpha = 0.14f)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                            ) {
                                Text(room.splitCode, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, fontSize = 12.sp, color = accentColor)
                                Icon(Icons.Default.ContentCopy, contentDescription = null, tint = accentColor, modifier = Modifier.size(13.dp))
                            }
                        }
                    }

                    HorizontalDivider(color = Color(0xFFF1F5F9))

                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Progres Patungan", fontSize = 12.sp, color = Color(0xFF64748B))
                        Text(
                            "${room.paidCount} dari ${room.totalShares} bagian lunas",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (room.allPaid) Color(0xFF16A34A) else accentColor
                        )
                    }

                    LinearProgressIndicator(
                        progress = { room.progressFraction.coerceAtLeast(0.04f) },
                        color = if (room.allPaid) Color(0xFF16A34A) else accentColor,
                        trackColor = Color(0xFFE5E5EA),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(8.dp)
                            .clip(CircleShape)
                    )

                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text("Sudah Terkumpul", fontSize = 11.sp, color = Color(0xFF64748B))
                            Text(formatIDR(room.paidAmount), fontWeight = FontWeight.Bold, color = Color(0xFF16A34A), fontFamily = FontFamily.Monospace)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("Sisa Tagihan", fontSize = 11.sp, color = Color(0xFF64748B))
                            Text(
                                formatIDR(room.remainingAmount),
                                fontWeight = FontWeight.Bold,
                                color = if (room.remainingAmount > 0) Color(0xFF0F172A) else Color(0xFF16A34A),
                                fontFamily = FontFamily.Monospace
                            )
                        }
                    }
                }
            }

            // All Paid Banner OR Invite QR Card
            if (room.allPaid) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = Color(0xFFECFDF5),
                    border = BorderStroke(1.dp, Color(0xFF6EE7B7))
                ) {
                    Row(modifier = Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Color(0xFF16A34A), modifier = Modifier.size(28.dp))
                        Column {
                            Text("Semua Bagian Sudah Lunas", fontWeight = FontWeight.Bold, fontSize = 14.sp, color = Color(0xFF065F46))
                            Text("Total ${formatIDR(room.totalAmount)} terkonfirmasi. Pesanan langsung diproses dapur outlet.", fontSize = 12.sp, color = Color(0xFF047857))
                        }
                    }
                }
            } else {
                Surface(shape = RoundedCornerShape(18.dp), color = Color.White) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Ajak Teman (Android, iOS & Web)", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                Text("Scan QR pakai kamera HP apa saja atau bagikan tautan", fontSize = 11.sp, color = Color(0xFF64748B))
                            }
                            TextButton(onClick = { showQr = !showQr }) {
                                Text(if (showQr) "Sembunyikan" else "Tampilkan QR", color = accentColor, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }

                        if (showQr) {
                            val inviteBitmap = remember(room.shareUrl) { generateQrBitmap(room.shareUrl, 480) }
                            if (inviteBitmap != null) {
                                Image(
                                    bitmap = inviteBitmap.asImageBitmap(),
                                    contentDescription = "QR Undang Split Bill",
                                    modifier = Modifier
                                        .size(185.dp)
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(Color.White)
                                        .padding(6.dp)
                                )
                            }
                        }

                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = {
                                    val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                        type = "text/plain"
                                        putExtra(Intent.EXTRA_TEXT, "Yuk patungan bayar pesanan ${room.orderNumber} di ${room.businessName}. Kode: ${room.splitCode}\n${room.shareUrl}")
                                    }
                                    context.startActivity(Intent.createChooser(shareIntent, "Bagikan Link"))
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = accentColor),
                                shape = RoundedCornerShape(11.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Bagikan Link", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                            OutlinedButton(
                                onClick = { copyToClipboard(context, "Link Split Bill", room.shareUrl) },
                                shape = RoundedCornerShape(11.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text("Salin Link", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            // Shares List Card
            Surface(shape = RoundedCornerShape(18.dp), color = Color.White) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Daftar Bagian Patungan", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text(if (room.splitMode.equals("BY_ITEM", true)) "Per Item" else "Bagi Rata", fontSize = 11.sp, color = Color(0xFF64748B))
                    }

                    room.shares.forEach { share ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = GroupedBackground
                        ) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Box(
                                        modifier = Modifier
                                            .size(32.dp)
                                            .clip(CircleShape)
                                            .background(if (share.isPaid) Color(0xFFDCFCE7) else accentColor.copy(alpha = 0.14f)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        if (share.isPaid) {
                                            Icon(Icons.Default.Check, contentDescription = null, tint = Color(0xFF16A34A), modifier = Modifier.size(16.dp))
                                        } else {
                                            Text("${share.shareNumber}", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = accentColor)
                                        }
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                            Text(share.label, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                            Text(
                                                formatIDR(share.amount),
                                                fontWeight = FontWeight.Bold,
                                                fontFamily = FontFamily.Monospace,
                                                fontSize = 14.sp,
                                                color = if (share.isPaid) Color(0xFF16A34A) else Color(0xFF0F172A)
                                            )
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                            Text(
                                                if (share.isPaid) "Lunas" else "Belum Bayar",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = if (share.isPaid) Color(0xFF16A34A) else Color(0xFFD97706)
                                            )
                                            if (!share.paidByName.isNullOrBlank()) {
                                                Text(
                                                    if (share.isPaid) "· oleh ${share.paidByName}" else "· dipilih ${share.paidByName}",
                                                    fontSize = 11.sp,
                                                    color = Color(0xFF64748B)
                                                )
                                            }
                                        }
                                        share.items.forEach { it ->
                                            Text("${it.quantity.toInt()}x ${it.name} (${formatIDR(it.subtotal)})", fontSize = 11.sp, color = Color(0xFF64748B))
                                        }
                                    }
                                }

                                if (!share.isPaid && !room.allPaid) {
                                    Button(
                                        onClick = { pickingShare = share },
                                        colors = ButtonDefaults.buttonColors(containerColor = accentColor),
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Icon(Icons.Default.QrCode, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("Bayar Bagian Ini · ${formatIDR(share.amount)}", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Share Method Selector Sheet
    pickingShare?.let { share ->
        var payerName by remember(share.id) { mutableStateOf(share.paidByName ?: defaultPayerName.orEmpty()) }
        var method by remember(share.id) { mutableStateOf(PaymentMethodChoice.QRIS) }
        var charging by remember { mutableStateOf(false) }
        var errMsg by remember { mutableStateOf<String?>(null) }

        ModalBottomSheet(onDismissRequest = { if (!charging) pickingShare = null }, containerColor = GroupedBackground) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text("Bayar ${share.label}", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                Text("Nominal: ${formatIDR(share.amount)}", fontWeight = FontWeight.Bold, color = accentColor, fontSize = 15.sp)

                OutlinedTextField(
                    value = payerName,
                    onValueChange = { payerName = it },
                    label = { Text("Nama pembayar (opsional)") },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Surface(shape = RoundedCornerShape(14.dp), color = Color.White) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        PaymentMethodChoice.entries.forEach { m ->
                            val sel = method == m
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { method = m }
                                    .padding(vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                PaymentLogoBadge(m)
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(m.shortName, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Text(m.subtitle, fontSize = 11.sp, color = Color(0xFF64748B))
                                }
                                Icon(
                                    if (sel) Icons.Default.CheckCircle else Icons.Default.RadioButtonUnchecked,
                                    contentDescription = null,
                                    tint = if (sel) accentColor else Color(0xFF94A3B8)
                                )
                            }
                        }
                    }
                }

                if (!errMsg.isNullOrBlank()) {
                    Text(errMsg!!, fontSize = 12.sp, color = Color(0xFFDC2626))
                }

                Button(
                    onClick = {
                        scope.launch {
                            charging = true
                            errMsg = null
                            try {
                                val charge = MitraStoreApi.chargeSplitBillShare(
                                    splitCode = room.splitCode,
                                    shareId = share.id,
                                    method = method,
                                    payerName = payerName
                                )
                                pickingShare = null
                                activeShareCharge = ActiveSplitShareCharge(share, method, charge)
                            } catch (e: Exception) {
                                errMsg = MitraErrorSanitizer.fromThrowable(e, "Gagal membuat tagihan.")
                            } finally {
                                charging = false
                            }
                        }
                    },
                    enabled = !charging,
                    colors = ButtonDefaults.buttonColors(containerColor = accentColor),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp)
                ) {
                    Text(if (charging) "Menyiapkan Tagihan..." else "Bayar ${formatIDR(share.amount)} · ${method.shortName}", fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }

    // Active Share Payment Sheet (QRIS / VA + 3s Auto Sync)
    activeShareCharge?.let { sc ->
        var remainingSeconds by remember(sc.charge.paymentId) { mutableIntStateOf(1800) }
        var checking by remember { mutableStateOf(false) }
        var statusFeedback by remember { mutableStateOf<String?>(null) }

        LaunchedEffect(sc.charge.paymentId) {
            var tick = 0
            while (remainingSeconds > 0) {
                delay(1000)
                remainingSeconds--
                tick++
                if (tick % 3 == 0) {
                    runCatching { MitraStoreApi.syncSplitBillSharePayment(room.splitCode, sc.share.id) }
                        .onSuccess { sync ->
                            if (sync.isSharePaid) {
                                room = sync.room
                                activeShareCharge = null
                                feedbackMsg = if (sync.room.allPaid) "Semua bagian lunas. Pesanan diteruskan ke dapur."
                                else "${sc.share.label} berhasil dibayar lunas."
                                return@LaunchedEffect
                            }
                        }
                }
            }
        }

        ModalBottomSheet(
            onDismissRequest = { activeShareCharge = null },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = GroupedBackground
        ) {
            PaymentContentBody(
                title = "Bayar ${sc.share.label}",
                subtitle = "${room.businessName} · ${room.orderNumber}",
                amount = sc.share.amount,
                method = sc.method,
                charge = sc.charge,
                accentColor = accentColor,
                remainingSeconds = remainingSeconds,
                checking = checking,
                statusFeedback = statusFeedback,
                onCopy = { lbl, txt -> copyToClipboard(context, lbl, txt) },
                onClose = { activeShareCharge = null },
                onManualCheck = {
                    scope.launch {
                        checking = true
                        try {
                            val sync = MitraStoreApi.syncSplitBillSharePayment(room.splitCode, sc.share.id)
                            if (sync.isSharePaid) {
                                room = sync.room
                                activeShareCharge = null
                                feedbackMsg = "${sc.share.label} berhasil dibayar lunas."
                            } else {
                                statusFeedback = "Pembayaran belum terdeteksi. Coba lagi sebentar."
                            }
                        } catch (e: Exception) {
                            statusFeedback = MitraErrorSanitizer.fromThrowable(e)
                        } finally {
                            checking = false
                        }
                    }
                }
            )
        }
    }
}
