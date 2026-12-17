package com.mitra.store.ui

import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ConfirmationNumber
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.LocalCafe
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.RadioButtonUnchecked
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.ShoppingBag
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.mitra.store.data.ActivePaymentSession
import com.mitra.store.data.AuthStorage
import com.mitra.store.data.CartLineItem
import com.mitra.store.data.CreateOrderItemRequest
import com.mitra.store.data.CreateOrderRequest
import com.mitra.store.data.CreateSplitBillRequest
import com.mitra.store.data.CustomerProfileDto
import com.mitra.store.data.DeliveryAreaOption
import com.mitra.store.data.DeliveryRateOption
import com.mitra.store.data.GroupedBackground
import com.mitra.store.data.MitraErrorSanitizer
import com.mitra.store.data.MitraStoreApi
import com.mitra.store.data.ParsedQrCode
import com.mitra.store.data.PaymentMethodChoice
import com.mitra.store.data.SecondaryFill
import com.mitra.store.data.SplitBillRoomDto
import com.mitra.store.data.SplitBillShareInput
import com.mitra.store.data.SplitBillShareItemDto
import com.mitra.store.data.StoreBranchDto
import com.mitra.store.data.StoreDirectoryItem
import com.mitra.store.data.StoreProductDto
import com.mitra.store.data.StoreVoucherDto
import com.mitra.store.data.StorefrontPayload
import com.mitra.store.data.formatIDR
import com.mitra.store.data.resolveAssetUrl
import com.mitra.store.ui.theme.PaymentLogoBadge
import com.mitra.store.ui.theme.WhatsAppBadgeIcon
import kotlinx.coroutines.launch
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StorefrontScreen(
    storeSummary: StoreDirectoryItem,
    initialTableNumber: String? = null,
    initialBranchId: String? = null,
    authStorage: AuthStorage,
    onBack: () -> Unit,
    onOpenQrScanner: ((ParsedQrCode) -> Unit) -> Unit,
    onOpenSplitRoom: (SplitBillRoomDto) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }

    val globalToken by authStorage.token.collectAsState()
    val globalProfile by authStorage.profile.collectAsState()

    var storefront by remember { mutableStateOf<StorefrontPayload?>(null) }
    var isLoading by remember { mutableStateOf(true) }
    var loadError by remember { mutableStateOf<String?>(null) }

    var selectedBranchId by remember {
        mutableStateOf(initialBranchId?.ifBlank { null } ?: authStorage.getSelectedBranch(storeSummary.slug))
    }
    var branchPickerOpen by remember { mutableStateOf(false) }

    var activeTab by remember { mutableStateOf("menu") } // menu | vouchers
    var tableNumber by remember { mutableStateOf(initialTableNumber.orEmpty()) }
    var deliveryEnabledMode by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf("ALL") }

    // Cart & Vouchers
    var cartItems by remember { mutableStateOf<List<CartLineItem>>(emptyList()) }
    var vouchers by remember { mutableStateOf<List<StoreVoucherDto>>(emptyList()) }
    var appliedVoucherCode by remember { mutableStateOf<String?>(null) }
    var voucherDiscount by remember { mutableStateOf(0.0) }
    var manualVoucherInput by remember { mutableStateOf("") }

    // Store-scoped customer points
    var storeCustomer by remember { mutableStateOf<CustomerProfileDto?>(globalProfile) }
    var customerName by remember { mutableStateOf(globalProfile?.name.orEmpty()) }
    var customerPhone by remember { mutableStateOf(globalProfile?.phone.orEmpty()) }

    // Delivery checkout fields
    var deliveryAreaQuery by remember { mutableStateOf("") }
    var deliveryAreas by remember { mutableStateOf<List<DeliveryAreaOption>>(emptyList()) }
    var selectedArea by remember { mutableStateOf<DeliveryAreaOption?>(null) }
    var deliveryAddress by remember { mutableStateOf("") }
    var deliveryNote by remember { mutableStateOf("") }
    var deliveryRates by remember { mutableStateOf<List<DeliveryRateOption>>(emptyList()) }
    var selectedRate by remember { mutableStateOf<DeliveryRateOption?>(null) }
    var isLoadingRates by remember { mutableStateOf(false) }

    // Sheets & Dialogs
    var customizingProduct by remember { mutableStateOf<StoreProductDto?>(null) }
    var cartSheetOpen by remember { mutableStateOf(false) }
    var profileSheetOpen by remember { mutableStateOf(false) }
    var joinSplitOpen by remember { mutableStateOf(false) }
    var waLoginSheetOpen by remember { mutableStateOf(false) }
    var activePayment by remember { mutableStateOf<ActivePaymentSession?>(null) }
    var completedReceiptNumber by remember { mutableStateOf<String?>(null) }
    var alertDialogMessage by remember { mutableStateOf<String?>(null) }

    val accentColor = storefront?.accentColor ?: storeSummary.accentColor
    val isTableOrder = tableNumber.isNotBlank()
    val isDeliveryAvailable = (storefront?.deliveryEnabled == true) && !isTableOrder
    val isDeliveryActive = isDeliveryAvailable && deliveryEnabledMode
    val branches = storefront?.branches.orEmpty()
    val activeBranch = remember(branches, selectedBranchId, storefront) {
        branches.firstOrNull { it.id == selectedBranchId }
            ?: branches.firstOrNull { it.id == storefront?.selectedBranchId }
            ?: branches.firstOrNull()
    }

    val allProducts = remember(storefront, isDeliveryActive) {
        val list = storefront?.products.orEmpty()
        if (isDeliveryActive) list.filter { it.canDeliver } else list
    }

    val categories = remember(allProducts) {
        val cats = linkedSetOf("ALL")
        allProducts.forEach { cats.add((it.category ?: "MENU").uppercase()) }
        cats.toList()
    }

    val filteredProducts = remember(allProducts, selectedCategory, searchQuery) {
        val q = searchQuery.trim().lowercase()
        allProducts.filter { p ->
            val catOk = selectedCategory == "ALL" || (p.category ?: "MENU").uppercase() == selectedCategory
            val qOk = q.isEmpty() || p.name.lowercase().contains(q) || (p.description ?: "").lowercase().contains(q)
            catOk && qOk
        }
    }

    val totalCartCount = cartItems.sumOf { it.quantity }
    val subtotal = cartItems.sumOf { it.subtotal }
    val effectiveDiscount = min(subtotal, max(0.0, voucherDiscount))
    val shippingFee = if (isDeliveryActive) (selectedRate?.price ?: 0.0) else 0.0
    val grandTotal = (if (subtotal > 0) max(if (effectiveDiscount > 0) 1000.0 else 0.0, subtotal - effectiveDiscount) else 0.0) + shippingFee

    fun showToast(msg: String) {
        scope.launch { snackbarHostState.showSnackbar(msg) }
    }

    suspend fun syncStoreProfileAndVouchers() {
        val tok = authStorage.token.value
        if (!tok.isNullOrBlank()) {
            runCatching {
                val res = MitraStoreApi.fetchCustomerProfile(storeSummary.slug, tok)
                storeCustomer = res.customer
                if (customerName.isBlank()) customerName = res.customer.name
                if (customerPhone.isBlank()) customerPhone = res.customer.phone
                if (res.vouchers != null) vouchers = res.vouchers
                authStorage.updateProfile(res.customer)
            }
        } else {
            storeCustomer = null
        }
        runCatching {
            vouchers = MitraStoreApi.fetchVouchers(
                slug = storeSummary.slug,
                token = tok,
                phone = storeCustomer?.phone ?: customerPhone.ifBlank { null },
                customerId = storeCustomer?.id
            )
        }
    }

    suspend fun loadStorefront(branchOverride: String? = null) {
        isLoading = true
        loadError = null
        val targetBranch = branchOverride ?: selectedBranchId
        try {
            val payload = MitraStoreApi.fetchStorefront(storeSummary.slug, targetBranch)
            storefront = payload
            val brs = payload.branches
            if (brs.size > 1) {
                if (targetBranch != null && brs.any { it.id == targetBranch }) {
                    selectedBranchId = targetBranch
                } else {
                    branchPickerOpen = true
                }
            } else {
                selectedBranchId = payload.selectedBranchId ?: brs.firstOrNull()?.id
            }
            if (payload.deliveryEnabled != true || isTableOrder) {
                deliveryEnabledMode = false
                selectedRate = null
            }
            syncStoreProfileAndVouchers()
        } catch (e: Exception) {
            loadError = MitraErrorSanitizer.fromThrowable(e, "Toko belum tersedia saat ini.")
        } finally {
            isLoading = false
        }
    }

    LaunchedEffect(storeSummary.slug) {
        loadStorefront()
    }

    LaunchedEffect(globalProfile) {
        if (globalProfile != null) {
            if (customerName.isBlank()) customerName = globalProfile!!.name
            if (customerPhone.isBlank()) customerPhone = globalProfile!!.phone
        } else {
            storeCustomer = null
        }
    }

    fun applyVoucherCode(code: String) {
        val clean = code.trim()
        if (clean.isEmpty()) return
        scope.launch {
            if (subtotal <= 0) {
                appliedVoucherCode = clean
                voucherDiscount = 0.0
                showToast("Voucher $clean dipilih. Tambahkan menu dulu agar potongan aktif.")
                activeTab = "menu"
                return@launch
            }
            try {
                val res = MitraStoreApi.validateVoucher(
                    slug = storeSummary.slug,
                    code = clean,
                    subtotal = subtotal,
                    phone = storeCustomer?.phone ?: customerPhone.ifBlank { null }
                )
                appliedVoucherCode = res.code
                voucherDiscount = res.discountAmount
                showToast(res.message.ifBlank { "Voucher ${res.code} aktif." })
            } catch (e: Exception) {
                alertDialogMessage = MitraErrorSanitizer.fromThrowable(e, "Voucher belum memenuhi syarat.")
            }
        }
    }

    Scaffold(
        containerColor = GroupedBackground,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            Surface(
                color = GroupedBackground,
                shadowElevation = 0.dp
            ) {
                Column {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(54.dp)
                            .padding(horizontal = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        IconButton(onClick = onBack) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Kembali", tint = accentColor)
                        }
                        Text(
                            text = storefront?.businessName ?: storeSummary.businessName,
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        IconButton(onClick = { joinSplitOpen = true }) {
                            Icon(Icons.Default.Groups, contentDescription = "Gabung Split Bill", tint = accentColor)
                        }
                        IconButton(onClick = {
                            onOpenQrScanner { parsed ->
                                if (!parsed.splitCode.isNullOrBlank()) {
                                    scope.launch {
                                        runCatching {
                                            MitraStoreApi.fetchSplitBillRoom(parsed.splitCode)
                                        }.onSuccess { onOpenSplitRoom(it) }
                                            .onFailure { alertDialogMessage = MitraErrorSanitizer.fromThrowable(it) }
                                    }
                                } else if (!parsed.formattedTableLabel.isNullOrBlank()) {
                                    tableNumber = parsed.formattedTableLabel!!
                                    deliveryEnabledMode = false
                                    showToast("Terhubung ke $tableNumber")
                                }
                            }
                        }) {
                            Icon(
                                Icons.Default.QrCodeScanner,
                                contentDescription = "Scan QR",
                                tint = if (isTableOrder) accentColor else Color(0xFF0F172A)
                            )
                        }
                        if (storeCustomer != null) {
                            Surface(
                                onClick = { profileSheetOpen = true },
                                shape = CircleShape,
                                color = Color.White,
                                border = BorderStroke(1.dp, Color(0x14000000))
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Icon(Icons.Default.AccountCircle, contentDescription = null, tint = accentColor, modifier = Modifier.size(16.dp))
                                    Text(
                                        "${storeCustomer!!.points}p",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = accentColor
                                    )
                                }
                            }
                        } else {
                            IconButton(onClick = { profileSheetOpen = true }) {
                                Icon(Icons.Default.AccountCircle, contentDescription = "Profil", tint = Color(0xFF334155))
                            }
                        }
                        IconButton(onClick = {
                            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, storeSummary.shareUrl)
                            }
                            context.startActivity(Intent.createChooser(shareIntent, "Bagikan Toko"))
                        }) {
                            Icon(Icons.Default.Share, contentDescription = "Bagikan", tint = Color(0xFF334155), modifier = Modifier.size(20.dp))
                        }
                    }
                    HorizontalDivider(color = Color(0x14000000))
                }
            }
        }
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            if (isLoading && storefront == null) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = accentColor)
                }
            } else if (loadError != null && storefront == null) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(32.dp),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text("Menu Tidak Tersedia", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                    Spacer(Modifier.height(6.dp))
                    Text(loadError.orEmpty(), fontSize = 13.sp, color = Color(0xFF64748B))
                    Spacer(Modifier.height(14.dp))
                    Button(
                        onClick = { scope.launch { loadStorefront() } },
                        colors = ButtonDefaults.buttonColors(containerColor = accentColor)
                    ) { Text("Coba Lagi") }
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(
                        start = 16.dp,
                        end = 16.dp,
                        top = 12.dp,
                        bottom = if (totalCartCount > 0) 96.dp else 28.dp
                    ),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    // Store Header Identity
                    item {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                StoreThumbnail(
                                    store = storeSummary.copy(
                                        logoUrl = storefront?.logoUrl ?: storeSummary.logoUrl,
                                        storeAccentColor = storefront?.accentColorHex ?: storeSummary.storeAccentColor
                                    ),
                                    sizeDp = 54
                                )
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        storefront?.businessName ?: storeSummary.businessName,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 17.sp
                                    )
                                    if (!storefront?.openingHours.isNullOrBlank()) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                            Icon(Icons.Default.Schedule, contentDescription = null, tint = Color(0xFF64748B), modifier = Modifier.size(13.dp))
                                            Text(storefront!!.openingHours!!, fontSize = 12.sp, color = Color(0xFF64748B))
                                        }
                                    }
                                    if (!storefront?.description.isNullOrBlank()) {
                                        Text(
                                            storefront!!.description!!,
                                            fontSize = 12.sp,
                                            color = Color(0xFF64748B),
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }

                            if (isTableOrder) {
                                Surface(
                                    shape = RoundedCornerShape(12.dp),
                                    color = accentColor.copy(alpha = 0.10f)
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(Icons.Default.QrCodeScanner, contentDescription = null, tint = accentColor)
                                        Spacer(Modifier.width(10.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("PESANAN MEJA (DINE-IN)", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Color(0xFF64748B))
                                            Text(tableNumber, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                                        }
                                        TextButton(onClick = { tableNumber = "" }) {
                                            Text("Takeaway", color = accentColor, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                        }
                                    }
                                }
                            }

                            if (branches.size > 1 && activeBranch != null) {
                                Surface(
                                    onClick = { branchPickerOpen = true },
                                    shape = RoundedCornerShape(12.dp),
                                    color = Color.White,
                                    border = BorderStroke(1.dp, Color(0x0F000000))
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(Icons.Default.LocationOn, contentDescription = null, tint = accentColor)
                                        Spacer(Modifier.width(8.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("OUTLET PESANAN", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Color(0xFF64748B))
                                            Text(activeBranch.displayName, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                                        }
                                        Surface(shape = CircleShape, color = accentColor.copy(alpha = 0.14f)) {
                                            Text(
                                                "Ganti",
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = accentColor,
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Tab Switcher: Menu | Voucher Kamu
                    item {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = SecondaryFill.copy(alpha = 0.85f)
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(4.dp),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                listOf("menu" to "Menu", "vouchers" to "Voucher Kamu").forEach { (key, label) ->
                                    val selected = activeTab == key
                                    Surface(
                                        onClick = { activeTab = key },
                                        shape = RoundedCornerShape(11.dp),
                                        color = if (selected) accentColor else Color.Transparent,
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(vertical = 10.dp),
                                            horizontalArrangement = Arrangement.Center,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Icon(
                                                imageVector = if (key == "menu") Icons.Default.LocalCafe else Icons.Default.ConfirmationNumber,
                                                contentDescription = null,
                                                tint = if (selected) Color.White else Color(0xFF334155),
                                                modifier = Modifier.size(16.dp)
                                            )
                                            Spacer(Modifier.width(6.dp))
                                            Text(
                                                label,
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = if (selected) Color.White else Color(0xFF0F172A)
                                            )
                                            if (key == "vouchers" && vouchers.isNotEmpty()) {
                                                Spacer(Modifier.width(5.dp))
                                                Surface(
                                                    shape = CircleShape,
                                                    color = if (selected) Color.White.copy(alpha = 0.25f) else accentColor.copy(alpha = 0.16f)
                                                ) {
                                                    Text(
                                                        "${vouchers.size}",
                                                        fontSize = 10.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = if (selected) Color.White else accentColor,
                                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp)
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (activeTab == "vouchers") {
                        // VOUCHER KAMU TAB
                        if (appliedVoucherCode != null) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = Color(0xFFECFDF5),
                                    border = BorderStroke(1.dp, Color(0xFF6EE7B7))
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Color(0xFF059669))
                                        Spacer(Modifier.width(10.dp))
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("Voucher Aktif: $appliedVoucherCode", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Color(0xFF065F46))
                                            Text(
                                                if (voucherDiscount > 0) "Hemat ${formatIDR(voucherDiscount)}" else "Otomatis diterapkan saat syarat terpenuhi",
                                                fontSize = 11.sp,
                                                color = Color(0xFF047857)
                                            )
                                        }
                                        TextButton(onClick = {
                                            appliedVoucherCode = null
                                            voucherDiscount = 0.0
                                        }) {
                                            Text("Hapus", color = Color(0xFFDC2626), fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                        }
                                    }
                                }
                            }
                        }

                        if (vouchers.isEmpty()) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = Color.White,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(
                                        modifier = Modifier.padding(24.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Icon(Icons.Default.ConfirmationNumber, contentDescription = null, tint = accentColor, modifier = Modifier.size(32.dp))
                                        Text("Belum ada voucher aktif", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Text("Masukkan kode promo manual di bawah atau kembali ke menu.", fontSize = 12.sp, color = Color(0xFF64748B))
                                    }
                                }
                            }
                        } else {
                            items(vouchers, key = { it.code }) { v ->
                                val isApplied = appliedVoucherCode.equals(v.code, true)
                                Surface(
                                    onClick = { applyVoucherCode(v.code) },
                                    shape = RoundedCornerShape(16.dp),
                                    color = Color.White,
                                    border = BorderStroke(1.dp, if (isApplied) Color(0xFF10B981) else Color(0x14000000))
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(14.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(width = 72.dp, height = 56.dp)
                                                .clip(RoundedCornerShape(12.dp))
                                                .background(accentColor),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                                Text(v.shortBadgeValue, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                                Text(if (v.isPercent) "DISKON" else "POTONGAN", color = Color.White.copy(alpha = 0.85f), fontSize = 9.sp, fontWeight = FontWeight.Bold)
                                            }
                                        }
                                        Spacer(Modifier.width(12.dp))
                                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(v.title, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 2)
                                            if (!v.description.isNullOrBlank()) {
                                                Text(v.description, fontSize = 11.sp, color = Color(0xFF64748B), maxLines = 2)
                                            }
                                            Text(
                                                "${v.code} · ${(v.minOrder ?: 0.0).let { if (it > 0) "Min. ${formatIDR(it)}" else "Tanpa min. belanja" }}",
                                                fontSize = 11.sp,
                                                fontFamily = FontFamily.Monospace,
                                                color = Color(0xFF475569)
                                            )
                                        }
                                        Surface(
                                            shape = CircleShape,
                                            color = if (isApplied) Color(0xFFD1FAE5) else accentColor
                                        ) {
                                            Text(
                                                if (isApplied) "Dipakai" else "Pakai",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = if (isApplied) Color(0xFF065F46) else Color.White,
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        item {
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = Color.White,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("Punya Kode Promo Khusus?", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                        OutlinedTextField(
                                            value = manualVoucherInput,
                                            onValueChange = { manualVoucherInput = it.uppercase() },
                                            placeholder = { Text("Kode voucher...", fontSize = 13.sp) },
                                            singleLine = true,
                                            shape = RoundedCornerShape(12.dp),
                                            modifier = Modifier.weight(1f)
                                        )
                                        Button(
                                            onClick = { applyVoucherCode(manualVoucherInput) },
                                            enabled = manualVoucherInput.isNotBlank(),
                                            colors = ButtonDefaults.buttonColors(containerColor = accentColor),
                                            shape = RoundedCornerShape(12.dp)
                                        ) { Text("Pakai", fontWeight = FontWeight.Bold) }
                                    }
                                }
                            }
                        }
                    } else {
                        // MENU TAB
                        val bannerUrl = resolveAssetUrl(storefront?.promoBannerUrl)
                        if (bannerUrl != null) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = Color.White,
                                    border = BorderStroke(1.dp, Color(0x0F000000))
                                ) {
                                    AsyncImage(
                                        model = bannerUrl,
                                        contentDescription = "Banner Promo",
                                        contentScale = ContentScale.Fit,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .heightIn(max = 180.dp)
                                    )
                                }
                            }
                        }

                        if (isDeliveryAvailable) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = SecondaryFill.copy(alpha = 0.85f)
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(3.dp)
                                    ) {
                                        listOf(false to "Takeaway", true to "Pesan Antar (Delivery)").forEach { (isDel, label) ->
                                            val sel = deliveryEnabledMode == isDel
                                            Surface(
                                                onClick = { deliveryEnabledMode = isDel },
                                                shape = RoundedCornerShape(8.dp),
                                                color = if (sel) Color.White else Color.Transparent,
                                                shadowElevation = if (sel) 1.dp else 0.dp,
                                                modifier = Modifier.weight(1f)
                                            ) {
                                                Box(
                                                    modifier = Modifier.padding(vertical = 8.dp),
                                                    contentAlignment = Alignment.Center
                                                ) {
                                                    Text(
                                                        label,
                                                        fontSize = 12.sp,
                                                        fontWeight = FontWeight.SemiBold,
                                                        color = if (sel) Color(0xFF0F172A) else Color(0xFF475569)
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // Search Bar
                        item {
                            OutlinedTextField(
                                value = searchQuery,
                                onValueChange = { searchQuery = it },
                                placeholder = { Text("Cari menu", fontSize = 13.sp, color = Color(0xFF64748B)) },
                                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = Color(0xFF64748B), modifier = Modifier.size(18.dp)) },
                                trailingIcon = {
                                    if (searchQuery.isNotEmpty()) {
                                        IconButton(onClick = { searchQuery = "" }) {
                                            Icon(Icons.Default.Close, contentDescription = "Hapus", modifier = Modifier.size(16.dp))
                                        }
                                    }
                                },
                                singleLine = true,
                                shape = RoundedCornerShape(12.dp),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedContainerColor = Color.White,
                                    unfocusedContainerColor = SecondaryFill.copy(alpha = 0.8f),
                                    focusedBorderColor = Color(0xFFCBD5E1),
                                    unfocusedBorderColor = Color.Transparent
                                ),
                                modifier = Modifier.fillMaxWidth()
                            )
                        }

                        // Category Capsules
                        item {
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                items(categories) { cat ->
                                    val selected = selectedCategory == cat
                                    Surface(
                                        onClick = { selectedCategory = cat },
                                        shape = CircleShape,
                                        color = if (selected) accentColor else SecondaryFill
                                    ) {
                                        Text(
                                            text = if (cat == "ALL") "Semua Menu" else cat.lowercase().replaceFirstChar { it.uppercase() },
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (selected) Color.White else Color(0xFF0F172A),
                                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp)
                                        )
                                    }
                                }
                            }
                        }

                        // Products List (72dp horizontal iOS-style rows)
                        if (filteredProducts.isEmpty()) {
                            item {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 36.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text("Menu tidak ditemukan", color = Color(0xFF64748B), fontWeight = FontWeight.SemiBold)
                                }
                            }
                        } else {
                            items(filteredProducts, key = { it.id }) { product ->
                                ProductMenuRowCard(
                                    product = product,
                                    accentColor = accentColor,
                                    onAdd = { customizingProduct = product }
                                )
                            }
                        }
                    }
                }
            }

            // Sleek Floating Cart Bar
            if (totalCartCount > 0) {
                Surface(
                    onClick = { cartSheetOpen = true },
                    shape = RoundedCornerShape(16.dp),
                    color = accentColor,
                    shadowElevation = 6.dp,
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 14.dp)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = Color.White.copy(alpha = 0.22f)
                            ) {
                                Text(
                                    "$totalCartCount",
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                )
                            }
                            Text("Lihat Keranjang", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                        Text(
                            formatIDR(grandTotal),
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace,
                            fontSize = 14.sp
                        )
                    }
                }
            }
        }
    }

    // Branch Picker Sheet
    if (branchPickerOpen && branches.size > 1) {
        ModalBottomSheet(
            onDismissRequest = { if (selectedBranchId != null) branchPickerOpen = false },
            containerColor = Color.White
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text("Pilih Outlet Pesanan", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                Text("Pilih cabang kedai tempat pesanan Anda disiapkan.", fontSize = 12.sp, color = Color(0xFF64748B))
                branches.forEach { br ->
                    val current = br.id == activeBranch?.id
                    Surface(
                        onClick = {
                            val switching = selectedBranchId != null && selectedBranchId != br.id && cartItems.isNotEmpty()
                            if (switching) {
                                cartItems = emptyList()
                                appliedVoucherCode = null
                                voucherDiscount = 0.0
                            }
                            selectedBranchId = br.id
                            authStorage.saveSelectedBranch(storeSummary.slug, br.id)
                            branchPickerOpen = false
                            scope.launch { loadStorefront(br.id) }
                        },
                        shape = RoundedCornerShape(14.dp),
                        color = if (current) accentColor.copy(alpha = 0.08f) else GroupedBackground,
                        border = BorderStroke(1.dp, if (current) accentColor else Color.Transparent)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(br.displayName, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                if (!br.address.isNullOrBlank()) {
                                    Text(br.address, fontSize = 12.sp, color = Color(0xFF64748B))
                                }
                            }
                            Text(
                                if (current) "Aktif" else "Pilih",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = accentColor
                            )
                        }
                    }
                }
                Spacer(Modifier.height(20.dp))
            }
        }
    }

    // Product Customization Bottom Sheet
    customizingProduct?.let { prod ->
        ProductCustomizeBottomSheet(
            product = prod,
            accentColor = accentColor,
            onDismiss = { customizingProduct = null },
            onConfirm = { qty, temp, sugar, ice, notes ->
                val cleanNotes = notes.trim().ifEmpty { null }
                val variantId = listOf(prod.id, temp.orEmpty(), sugar.orEmpty(), ice.orEmpty(), cleanNotes.orEmpty().lowercase()).joinToString("|")
                val existing = cartItems.indexOfFirst { it.id == variantId }
                cartItems = if (existing >= 0) {
                    cartItems.toMutableList().also { list ->
                        list[existing] = list[existing].copy(quantity = list[existing].quantity + qty)
                    }
                } else {
                    cartItems + CartLineItem(
                        id = variantId,
                        productId = prod.id,
                        name = prod.name,
                        price = prod.price,
                        quantity = qty,
                        imageUrl = prod.imageUrl,
                        temperature = temp,
                        sugar = sugar,
                        ice = ice,
                        notes = cleanNotes,
                        isDeliveryAvailable = prod.canDeliver
                    )
                }
                customizingProduct = null
                showToast("${prod.name} ditambahkan ke keranjang")
            }
        )
    }

    // Cart & Checkout Bottom Sheet (Full Pay OR Split Bill)
    if (cartSheetOpen) {
        CartCheckoutBottomSheet(
            storeSlug = storeSummary.slug,
            storeName = storefront?.businessName ?: storeSummary.businessName,
            branch = activeBranch,
            accentColor = accentColor,
            cartItems = cartItems,
            subtotal = subtotal,
            effectiveDiscount = effectiveDiscount,
            appliedVoucherCode = appliedVoucherCode,
            shippingFee = shippingFee,
            grandTotal = grandTotal,
            isTableOrder = isTableOrder,
            tableNumber = tableNumber,
            isDeliveryAvailable = isDeliveryAvailable,
            deliveryEnabledMode = deliveryEnabledMode,
            onToggleDelivery = { deliveryEnabledMode = it },
            deliveryAreaQuery = deliveryAreaQuery,
            onDeliveryAreaQueryChange = { deliveryAreaQuery = it },
            deliveryAreas = deliveryAreas,
            selectedArea = selectedArea,
            deliveryAddress = deliveryAddress,
            onDeliveryAddressChange = { deliveryAddress = it },
            deliveryNote = deliveryNote,
            onDeliveryNoteChange = { deliveryNote = it },
            deliveryRates = deliveryRates,
            selectedRate = selectedRate,
            isLoadingRates = isLoadingRates,
            onSearchArea = {
                scope.launch {
                    runCatching { MitraStoreApi.searchDeliveryAreas(storeSummary.slug, deliveryAreaQuery) }
                        .onSuccess { deliveryAreas = it }
                }
            },
            onSelectArea = { area ->
                selectedArea = area
                deliveryAreas = emptyList()
                scope.launch {
                    isLoadingRates = true
                    runCatching {
                        MitraStoreApi.fetchDeliveryRates(
                            slug = storeSummary.slug,
                            branchId = activeBranch?.id,
                            areaId = area.id,
                            postalCode = area.postalCode,
                            items = cartItems
                        )
                    }.onSuccess {
                        deliveryRates = it
                        selectedRate = it.firstOrNull()
                    }
                    isLoadingRates = false
                }
            },
            onSelectRate = { selectedRate = it },
            customer = storeCustomer,
            customerName = customerName,
            onCustomerNameChange = { customerName = it },
            onRequestWhatsAppLogin = { waLoginSheetOpen = true },
            onUpdateQty = { itemId, delta ->
                val idx = cartItems.indexOfFirst { it.id == itemId }
                if (idx >= 0) {
                    val nextQty = cartItems[idx].quantity + delta
                    cartItems = if (nextQty <= 0) {
                        cartItems.filterNot { it.id == itemId }
                    } else {
                        cartItems.toMutableList().also { it[idx] = it[idx].copy(quantity = nextQty) }
                    }
                    if (cartItems.isEmpty()) cartSheetOpen = false
                }
            },
            onDismiss = { cartSheetOpen = false },
            onSubmitFullPayment = { method ->
                val cleanName = customerName.trim()
                if (cleanName.isEmpty()) {
                    alertDialogMessage = "Isi nama pemesan terlebih dahulu."
                    return@CartCheckoutBottomSheet
                }
                if (isDeliveryActive && (selectedArea == null || deliveryAddress.trim().length < 6 || selectedRate == null)) {
                    alertDialogMessage = "Lengkapi area pengiriman, alamat detail, dan pilih kurir terlebih dahulu."
                    return@CartCheckoutBottomSheet
                }
                scope.launch {
                    try {
                        val payload = CreateOrderRequest(
                            customerName = cleanName,
                            customerPhone = (storeCustomer?.phone ?: customerPhone).ifBlank { "-" },
                            tableNumber = if (isTableOrder) tableNumber else null,
                            branchId = activeBranch?.id,
                            fulfillmentMethod = when {
                                isDeliveryActive -> "DELIVERY"
                                isTableOrder -> "TABLE_SERVICE"
                                else -> "COUNTER_PICKUP"
                            },
                            deliveryAddress = if (isDeliveryActive) deliveryAddress.trim() else null,
                            deliveryAreaId = if (isDeliveryActive) selectedArea?.id else null,
                            deliveryPostalCode = if (isDeliveryActive) selectedArea?.postalCode else null,
                            deliveryNote = if (isDeliveryActive) deliveryNote.trim().ifEmpty { null } else null,
                            courierCompany = if (isDeliveryActive) selectedRate?.courierCode else null,
                            courierType = if (isDeliveryActive) selectedRate?.courierServiceCode else null,
                            courierServiceName = if (isDeliveryActive) "${selectedRate?.courierName} ${selectedRate?.courierServiceName}".trim() else null,
                            notes = when {
                                isDeliveryActive -> "Pesan Antar (Delivery) via Android"
                                isTableOrder -> "Pesanan $tableNumber via Android"
                                else -> "Takeaway via Android"
                            },
                            voucherCode = appliedVoucherCode,
                            items = cartItems.map { CreateOrderItemRequest(it.productId, it.quantity, it.customizationSummary) }
                        )
                        val created = MitraStoreApi.createOrder(storeSummary.slug, payload, globalToken)
                        val charge = MitraStoreApi.chargeCorePayment(created.id, created.accessToken, method, globalToken)
                        cartSheetOpen = false
                        activePayment = ActivePaymentSession(
                            orderId = created.id,
                            orderNumber = created.orderNumber,
                            accessToken = created.accessToken,
                            customerToken = globalToken,
                            storeName = storefront?.businessName ?: storeSummary.businessName,
                            totalAmount = created.totalAmount,
                            branchName = activeBranch?.displayName,
                            fulfillmentSummary = when {
                                isDeliveryActive -> "Delivery (${selectedRate?.courierName ?: "Kurir"})"
                                isTableOrder -> "Dine-In · $tableNumber"
                                else -> "Takeaway (Ambil di Kasir)"
                            },
                            paymentMethod = method,
                            chargeData = charge
                        )
                    } catch (e: Exception) {
                        alertDialogMessage = MitraErrorSanitizer.fromThrowable(e, "Pesanan belum dapat diproses saat ini.")
                    }
                }
            },
            onSubmitSplitBill = { mode, count, assignments ->
                val cleanName = customerName.trim()
                if (cleanName.isEmpty()) {
                    alertDialogMessage = "Isi nama pemesan terlebih dahulu."
                    return@CartCheckoutBottomSheet
                }
                if (mode == "BY_ITEM") {
                    val distinct = cartItems.map { (assignments[it.id] ?: 1).coerceIn(1, count) }.toSet()
                    if (distinct.size < 2) {
                        alertDialogMessage = "Untuk mode Per Item, tugaskan menu minimal ke 2 orang berbeda."
                        return@CartCheckoutBottomSheet
                    }
                }
                scope.launch {
                    try {
                        val payload = CreateOrderRequest(
                            customerName = cleanName,
                            customerPhone = (storeCustomer?.phone ?: customerPhone).ifBlank { "-" },
                            tableNumber = if (isTableOrder) tableNumber else null,
                            branchId = activeBranch?.id,
                            fulfillmentMethod = when {
                                isDeliveryActive -> "DELIVERY"
                                isTableOrder -> "TABLE_SERVICE"
                                else -> "COUNTER_PICKUP"
                            },
                            deliveryAddress = if (isDeliveryActive) deliveryAddress.trim() else null,
                            deliveryAreaId = if (isDeliveryActive) selectedArea?.id else null,
                            deliveryPostalCode = if (isDeliveryActive) selectedArea?.postalCode else null,
                            deliveryNote = if (isDeliveryActive) deliveryNote.trim().ifEmpty { null } else null,
                            courierCompany = if (isDeliveryActive) selectedRate?.courierCode else null,
                            courierType = if (isDeliveryActive) selectedRate?.courierServiceCode else null,
                            courierServiceName = if (isDeliveryActive) "${selectedRate?.courierName} ${selectedRate?.courierServiceName}".trim() else null,
                            notes = "Pesanan Split Bill via Android",
                            voucherCode = appliedVoucherCode,
                            items = cartItems.map { CreateOrderItemRequest(it.productId, it.quantity, it.customizationSummary) }
                        )
                        val created = MitraStoreApi.createOrder(storeSummary.slug, payload, globalToken)

                        val splitReq = if (mode == "BY_ITEM") {
                            val grouped = cartItems.groupBy { (assignments[it.id] ?: 1).coerceIn(1, count) }
                            val owners = grouped.keys.sorted()
                            val rawSum = cartItems.sumOf { it.subtotal }
                            val ratio = if (rawSum > 0) created.totalAmount / rawSum else 1.0
                            var running = 0.0
                            val shareInputs = owners.mapIndexed { idx, ownerNum ->
                                val oItems = grouped[ownerNum].orEmpty()
                                val oRaw = oItems.sumOf { it.subtotal }
                                val amt = if (idx == owners.lastIndex) max(1000.0, round(created.totalAmount - running))
                                else max(1000.0, round(oRaw * ratio))
                                running += amt
                                SplitBillShareInput(
                                    label = if (ownerNum == 1) "Bagian 1 ($cleanName)" else "Bagian $ownerNum",
                                    amount = amt,
                                    items = oItems.map { SplitBillShareItemDto(it.name, it.quantity.toDouble(), it.subtotal) }
                                )
                            }
                            CreateSplitBillRequest(
                                accessToken = created.accessToken,
                                mode = "BY_ITEM",
                                participants = shareInputs.size,
                                shares = shareInputs
                            )
                        } else {
                            CreateSplitBillRequest(
                                accessToken = created.accessToken,
                                mode = "EQUAL",
                                participants = count,
                                participantNames = listOf(cleanName)
                            )
                        }

                        val room = MitraStoreApi.createOrderSplitBill(created.id, splitReq, globalToken)
                        cartItems = emptyList()
                        appliedVoucherCode = null
                        voucherDiscount = 0.0
                        cartSheetOpen = false
                        onOpenSplitRoom(room)
                    } catch (e: Exception) {
                        alertDialogMessage = MitraErrorSanitizer.fromThrowable(e, "Ruang Split Bill belum dapat dibuat.")
                    }
                }
            }
        )
    }

    // WhatsApp Login Sheet
    if (waLoginSheetOpen) {
        ModalBottomSheet(
            onDismissRequest = { waLoginSheetOpen = false },
            containerColor = GroupedBackground
        ) {
            WhatsAppLoginContent(
                slug = storeSummary.slug,
                accentColor = accentColor,
                onAuthenticated = { cust, tok, vList ->
                    authStorage.saveSession(cust, tok)
                    storeCustomer = cust
                    customerName = cust.name
                    customerPhone = cust.phone
                    if (vList != null) vouchers = vList
                    waLoginSheetOpen = false
                    showToast("Masuk sebagai ${cust.name}")
                }
            )
        }
    }

    // Profile & Orders Sheet
    if (profileSheetOpen) {
        ProfileAndOrdersSheet(
            storeSlug = storeSummary.slug,
            storeName = storefront?.businessName ?: storeSummary.businessName,
            accentColor = accentColor,
            authStorage = authStorage,
            storeCustomer = storeCustomer,
            onDismiss = { profileSheetOpen = false },
            onAuthenticated = { cust, tok, vList ->
                authStorage.saveSession(cust, tok)
                storeCustomer = cust
                customerName = cust.name
                customerPhone = cust.phone
                if (vList != null) vouchers = vList
            },
            onOpenSplitCode = { code ->
                scope.launch {
                    runCatching { MitraStoreApi.fetchSplitBillRoom(code) }
                        .onSuccess {
                            profileSheetOpen = false
                            onOpenSplitRoom(it)
                        }
                        .onFailure { alertDialogMessage = MitraErrorSanitizer.fromThrowable(it) }
                }
            },
            onResumePayment = { paySession ->
                profileSheetOpen = false
                activePayment = paySession
            }
        )
    }

    // Join Split Bill Dialog
    if (joinSplitOpen) {
        JoinSplitBillDialog(
            accentColor = accentColor,
            onDismiss = { joinSplitOpen = false },
            onScanQr = {
                joinSplitOpen = false
                onOpenQrScanner { parsed ->
                    if (!parsed.splitCode.isNullOrBlank()) {
                        scope.launch {
                            runCatching { MitraStoreApi.fetchSplitBillRoom(parsed.splitCode) }
                                .onSuccess { onOpenSplitRoom(it) }
                                .onFailure { alertDialogMessage = MitraErrorSanitizer.fromThrowable(it) }
                        }
                    }
                }
            },
            onJoined = { room ->
                joinSplitOpen = false
                onOpenSplitRoom(room)
            }
        )
    }

    // Active Core Payment Sheet
    activePayment?.let { session ->
        CorePaymentBottomSheet(
            session = session,
            accentColor = accentColor,
            onDismiss = { activePayment = null },
            onPaid = {
                completedReceiptNumber = session.orderNumber
                activePayment = null
                cartItems = emptyList()
                appliedVoucherCode = null
                voucherDiscount = 0.0
                scope.launch { syncStoreProfileAndVouchers() }
            }
        )
    }

    // Order Success Dialog
    completedReceiptNumber?.let { ordNo ->
        AlertDialog(
            onDismissRequest = { completedReceiptNumber = null },
            icon = { Icon(Icons.Default.CheckCircle, contentDescription = null, tint = Color(0xFF16A34A), modifier = Modifier.size(36.dp)) },
            title = { Text("Pembayaran Berhasil", fontWeight = FontWeight.Bold) },
            text = {
                Text("Pesanan $ordNo sudah dikonfirmasi dan langsung masuk ke dapur outlet. Poin member otomatis ditambahkan.")
            },
            confirmButton = {
                Button(
                    onClick = { completedReceiptNumber = null },
                    colors = ButtonDefaults.buttonColors(containerColor = accentColor)
                ) { Text("Kembali ke Menu") }
            }
        )
    }

    // Friendly Alert Dialog
    alertDialogMessage?.let { msg ->
        AlertDialog(
            onDismissRequest = { alertDialogMessage = null },
            title = { Text("Perhatian", fontWeight = FontWeight.Bold) },
            text = { Text(msg) },
            confirmButton = {
                TextButton(onClick = { alertDialogMessage = null }) {
                    Text("OK", color = accentColor, fontWeight = FontWeight.Bold)
                }
            }
        )
    }
}

@Composable
private fun ProductMenuRowCard(
    product: StoreProductDto,
    accentColor: Color,
    onAdd: () -> Unit
) {
    val imgUrl = resolveAssetUrl(product.imageUrl)
    Surface(
        onClick = { if (product.inStock) onAdd() },
        enabled = product.inStock,
        shape = RoundedCornerShape(14.dp),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0x0F000000))
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(72.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(SecondaryFill.copy(alpha = 0.7f)),
                contentAlignment = Alignment.Center
            ) {
                if (imgUrl != null) {
                    AsyncImage(
                        model = imgUrl,
                        contentDescription = product.name,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                } else {
                    Icon(Icons.Default.LocalCafe, contentDescription = null, tint = Color(0xFF94A3B8))
                }
            }

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    product.name,
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                if (!product.description.isNullOrBlank()) {
                    Text(
                        product.description,
                        fontSize = 12.sp,
                        color = Color(0xFF64748B),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        formatIDR(product.price),
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        fontSize = 14.sp,
                        color = if (product.inStock) accentColor else Color(0xFF94A3B8)
                    )
                    if (product.inStock) {
                        Surface(
                            shape = CircleShape,
                            color = accentColor.copy(alpha = 0.14f)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp)
                            ) {
                                Icon(Icons.Default.Add, contentDescription = null, tint = accentColor, modifier = Modifier.size(14.dp))
                                Text("Tambah", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = accentColor)
                            }
                        }
                    } else {
                        Surface(shape = CircleShape, color = SecondaryFill) {
                            Text(
                                "Habis",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF64748B),
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ProductCustomizeBottomSheet(
    product: StoreProductDto,
    accentColor: Color,
    onDismiss: () -> Unit,
    onConfirm: (Int, String?, String?, String?, String) -> Unit
) {
    var quantity by remember { mutableIntStateOf(1) }
    var temp by remember { mutableStateOf("Dingin") }
    var sugar by remember { mutableStateOf("Normal (100%)") }
    var ice by remember { mutableStateOf("Normal Ice") }
    var notes by remember { mutableStateOf("") }

    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = Color.White) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(product.name, fontWeight = FontWeight.Bold, fontSize = 17.sp)
            Text(formatIDR(product.price), fontWeight = FontWeight.Bold, color = accentColor, fontSize = 14.sp)

            if (product.isDrink) {
                Text("Suhu Minuman", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF475569))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("Dingin", "Panas").forEach { opt ->
                        val sel = temp == opt
                        Surface(
                            onClick = { temp = opt },
                            shape = RoundedCornerShape(10.dp),
                            color = if (sel) accentColor else SecondaryFill,
                            modifier = Modifier.weight(1f)
                        ) {
                            Box(Modifier.padding(vertical = 9.dp), contentAlignment = Alignment.Center) {
                                Text(opt, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = if (sel) Color.White else Color(0xFF0F172A))
                            }
                        }
                    }
                }

                Text("Tingkat Gula", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF475569))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(listOf("Normal (100%)", "Less Sugar (50%)", "No Sugar (0%)")) { opt ->
                        val sel = sugar == opt
                        Surface(
                            onClick = { sugar = opt },
                            shape = CircleShape,
                            color = if (sel) accentColor else SecondaryFill
                        ) {
                            Text(
                                opt,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (sel) Color.White else Color(0xFF0F172A),
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                            )
                        }
                    }
                }

                if (temp == "Dingin") {
                    Text("Takaran Es", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF475569))
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(listOf("Normal Ice", "Less Ice", "No Ice")) { opt ->
                            val sel = ice == opt
                            Surface(
                                onClick = { ice = opt },
                                shape = CircleShape,
                                color = if (sel) accentColor else SecondaryFill
                            ) {
                                Text(
                                    opt,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (sel) Color.White else Color(0xFF0F172A),
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                                )
                            }
                        }
                    }
                }
            }

            OutlinedTextField(
                value = notes,
                onValueChange = { notes = it },
                label = { Text("Catatan tambahan") },
                placeholder = { Text("Contoh: pisah es, sedikit manis") },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth()
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Jumlah", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    IconButton(onClick = { if (quantity > 1) quantity-- }) {
                        Icon(Icons.Default.Remove, contentDescription = "Kurangi")
                    }
                    Text("$quantity", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                    IconButton(onClick = { quantity++ }) {
                        Icon(Icons.Default.Add, contentDescription = "Tambah")
                    }
                }
            }

            Button(
                onClick = {
                    onConfirm(
                        quantity,
                        if (product.isDrink) temp else null,
                        if (product.isDrink) sugar else null,
                        if (product.isDrink && temp == "Dingin") ice else null,
                        notes
                    )
                },
                colors = ButtonDefaults.buttonColors(containerColor = accentColor),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
            ) {
                Text("Tambah ke Keranjang · ${formatIDR(product.price * quantity)}", fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CartCheckoutBottomSheet(
    storeSlug: String,
    storeName: String,
    branch: StoreBranchDto?,
    accentColor: Color,
    cartItems: List<CartLineItem>,
    subtotal: Double,
    effectiveDiscount: Double,
    appliedVoucherCode: String?,
    shippingFee: Double,
    grandTotal: Double,
    isTableOrder: Boolean,
    tableNumber: String,
    isDeliveryAvailable: Boolean,
    deliveryEnabledMode: Boolean,
    onToggleDelivery: (Boolean) -> Unit,
    deliveryAreaQuery: String,
    onDeliveryAreaQueryChange: (String) -> Unit,
    deliveryAreas: List<DeliveryAreaOption>,
    selectedArea: DeliveryAreaOption?,
    deliveryAddress: String,
    onDeliveryAddressChange: (String) -> Unit,
    deliveryNote: String,
    onDeliveryNoteChange: (String) -> Unit,
    deliveryRates: List<DeliveryRateOption>,
    selectedRate: DeliveryRateOption?,
    isLoadingRates: Boolean,
    onSearchArea: () -> Unit,
    onSelectArea: (DeliveryAreaOption) -> Unit,
    onSelectRate: (DeliveryRateOption) -> Unit,
    customer: CustomerProfileDto?,
    customerName: String,
    onCustomerNameChange: (String) -> Unit,
    onRequestWhatsAppLogin: () -> Unit,
    onUpdateQty: (String, Int) -> Unit,
    onDismiss: () -> Unit,
    onSubmitFullPayment: (PaymentMethodChoice) -> Unit,
    onSubmitSplitBill: (String, Int, Map<String, Int>) -> Unit
) {
    var splitEnabled by remember { mutableStateOf(false) }
    var splitMode by remember { mutableStateOf("EQUAL") }
    var splitCount by remember { mutableIntStateOf(2) }
    val itemAssignments = remember { mutableStateMapOf<String, Int>() }
    var selectedMethod by remember { mutableStateOf(PaymentMethodChoice.QRIS) }
    var submitting by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = GroupedBackground
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Keranjang & Bayar", fontWeight = FontWeight.Bold, fontSize = 18.sp)
                TextButton(onClick = onDismiss) { Text("Tutup") }
            }

            // Cart Items Card
            Surface(shape = RoundedCornerShape(16.dp), color = Color.White) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Item Pesanan (${cartItems.sumOf { it.quantity }})", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    cartItems.forEachIndexed { idx, item ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(item.name, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                if (!item.customizationSummary.isNullOrBlank()) {
                                    Text(item.customizationSummary!!, fontSize = 11.sp, color = Color(0xFF64748B))
                                }
                                Text(formatIDR(item.subtotal), fontSize = 12.sp, fontWeight = FontWeight.Bold, color = accentColor)
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconButton(onClick = { onUpdateQty(item.id, -1) }, modifier = Modifier.size(32.dp)) {
                                    Icon(Icons.Default.Remove, contentDescription = null, modifier = Modifier.size(16.dp))
                                }
                                Text("${item.quantity}", fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 6.dp))
                                IconButton(onClick = { onUpdateQty(item.id, 1) }, modifier = Modifier.size(32.dp)) {
                                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                        if (idx < cartItems.lastIndex) HorizontalDivider(color = Color(0xFFF1F5F9))
                    }
                }
            }

            // Fulfillment Mode Card
            if (!isTableOrder && isDeliveryAvailable) {
                Surface(shape = RoundedCornerShape(16.dp), color = Color.White) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Metode Pesanan", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf(false to "Takeaway", true to "Pesan Antar").forEach { (isDel, label) ->
                                val sel = deliveryEnabledMode == isDel
                                Surface(
                                    onClick = { onToggleDelivery(isDel) },
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (sel) accentColor else SecondaryFill,
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Box(Modifier.padding(vertical = 9.dp), contentAlignment = Alignment.Center) {
                                        Text(label, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = if (sel) Color.White else Color(0xFF0F172A))
                                    }
                                }
                            }
                        }
                        if (deliveryEnabledMode) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                OutlinedTextField(
                                    value = deliveryAreaQuery,
                                    onValueChange = onDeliveryAreaQueryChange,
                                    placeholder = { Text("Cari kecamatan / kode pos", fontSize = 12.sp) },
                                    singleLine = true,
                                    shape = RoundedCornerShape(10.dp),
                                    modifier = Modifier.weight(1f)
                                )
                                Button(
                                    onClick = onSearchArea,
                                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0F172A)),
                                    shape = RoundedCornerShape(10.dp)
                                ) { Text("Cari", fontSize = 12.sp) }
                            }
                            if (selectedArea != null) {
                                Text("Area: ${selectedArea.name}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = accentColor)
                            }
                            deliveryAreas.take(4).forEach { area ->
                                Surface(
                                    onClick = { onSelectArea(area) },
                                    shape = RoundedCornerShape(8.dp),
                                    color = GroupedBackground
                                ) {
                                    Text(area.name, fontSize = 12.sp, modifier = Modifier.fillMaxWidth().padding(10.dp))
                                }
                            }
                            OutlinedTextField(
                                value = deliveryAddress,
                                onValueChange = onDeliveryAddressChange,
                                label = { Text("Alamat lengkap *") },
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = deliveryNote,
                                onValueChange = onDeliveryNoteChange,
                                label = { Text("Catatan untuk driver") },
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.fillMaxWidth()
                            )
                            if (isLoadingRates) {
                                CircularProgressIndicator(modifier = Modifier.size(20.dp), color = accentColor)
                            } else if (deliveryRates.isNotEmpty()) {
                                deliveryRates.take(5).forEach { rate ->
                                    val picked = selectedRate?.id == rate.id
                                    Surface(
                                        onClick = { onSelectRate(rate) },
                                        shape = RoundedCornerShape(10.dp),
                                        color = if (picked) accentColor.copy(alpha = 0.08f) else GroupedBackground,
                                        border = BorderStroke(1.dp, if (picked) accentColor else Color.Transparent)
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth().padding(10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text("${rate.courierName} · ${rate.courierServiceName}", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                                if (!rate.duration.isNullOrBlank()) {
                                                    Text("Estimasi: ${rate.duration}", fontSize = 11.sp, color = Color(0xFF64748B))
                                                }
                                            }
                                            Text(formatIDR(rate.price), fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Data Pemesan / WhatsApp Gate
            Surface(shape = RoundedCornerShape(16.dp), color = Color.White) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Data Pemesan", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    if (customer != null) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            WhatsAppBadgeIcon(whiteGlyph = false, size = 22.dp)
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Terverifikasi via WhatsApp", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color(0xFF15803D))
                                Text(customer.phone, fontSize = 11.sp, color = Color(0xFF64748B))
                            }
                            Text("${customer.points} Poin", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = accentColor)
                        }
                        OutlinedTextField(
                            value = customerName,
                            onValueChange = onCustomerNameChange,
                            label = { Text("Nama pemesan *") },
                            singleLine = true,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth()
                        )
                    } else {
                        Text(
                            "Masuk WhatsApp 1x agar poin, voucher, dan status pesanan otomatis tersimpan di semua kedai.",
                            fontSize = 12.sp,
                            color = Color(0xFF475569)
                        )
                        Button(
                            onClick = onRequestWhatsAppLogin,
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF15803D)),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            WhatsAppBadgeIcon(whiteGlyph = true, size = 18.dp)
                            Spacer(Modifier.width(8.dp))
                            Text("Masuk / Daftar via WhatsApp", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            // Skema Pembayaran: Bayar Penuh | Split Bill (Patungan)
            Surface(shape = RoundedCornerShape(16.dp), color = Color.White) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Skema Pembayaran", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(false to "Bayar Penuh", true to "Split Bill (Patungan)").forEach { (isSplit, label) ->
                            val sel = splitEnabled == isSplit
                            Surface(
                                onClick = { splitEnabled = isSplit },
                                shape = RoundedCornerShape(10.dp),
                                color = if (sel) accentColor else SecondaryFill,
                                modifier = Modifier.weight(1f)
                            ) {
                                Box(Modifier.padding(vertical = 9.dp), contentAlignment = Alignment.Center) {
                                    Text(label, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = if (sel) Color.White else Color(0xFF0F172A))
                                }
                            }
                        }
                    }

                    if (splitEnabled) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf("EQUAL" to "Bagi Rata", "BY_ITEM" to "Per Item").forEach { (mode, label) ->
                                val sel = splitMode == mode
                                Surface(
                                    onClick = { splitMode = mode },
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (sel) Color(0xFF0F172A) else SecondaryFill,
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Box(Modifier.padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
                                        Text(label, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = if (sel) Color.White else Color(0xFF0F172A))
                                    }
                                }
                            }
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text("Jumlah Orang", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconButton(onClick = { if (splitCount > 2) splitCount-- }) {
                                    Icon(Icons.Default.Remove, contentDescription = null)
                                }
                                Text("$splitCount Orang", fontWeight = FontWeight.Bold, color = accentColor)
                                IconButton(onClick = { if (splitCount < 8) splitCount++ }) {
                                    Icon(Icons.Default.Add, contentDescription = null)
                                }
                            }
                        }

                        if (splitMode == "EQUAL") {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text("Estimasi per Orang", fontSize = 12.sp, color = Color(0xFF64748B))
                                Text(formatIDR(round(grandTotal / splitCount)), fontWeight = FontWeight.Bold, color = accentColor)
                            }
                        } else {
                            cartItems.forEach { item ->
                                val owner = (itemAssignments[item.id] ?: 1).coerceIn(1, splitCount)
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("${item.quantity}x ${item.name}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(formatIDR(item.subtotal), fontSize = 11.sp, color = Color(0xFF64748B))
                                    }
                                    OutlinedButton(
                                        onClick = { itemAssignments[item.id] = if (owner >= splitCount) 1 else owner + 1 },
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                    ) {
                                        Text("Orang $owner", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = accentColor)
                                    }
                                }
                            }
                        }
                        Text(
                            "Teman di iPhone, Android, dan Web bisa langsung gabung lewat QR atau kode lalu bayar bagiannya sendiri.",
                            fontSize = 11.sp,
                            color = Color(0xFF64748B)
                        )
                    }
                }
            }

            // Payment Method Picker (Only for Full Payment)
            if (!splitEnabled) {
                Surface(shape = RoundedCornerShape(16.dp), color = Color.White) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Metode Pembayaran", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        PaymentMethodChoice.entries.forEach { method ->
                            val sel = selectedMethod == method
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { selectedMethod = method }
                                    .padding(vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                PaymentLogoBadge(method)
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(method.shortName, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Text(method.subtitle, fontSize = 11.sp, color = Color(0xFF64748B), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                Icon(
                                    imageVector = if (sel) Icons.Default.CheckCircle else Icons.Default.RadioButtonUnchecked,
                                    contentDescription = null,
                                    tint = if (sel) accentColor else Color(0xFF94A3B8)
                                )
                            }
                        }
                    }
                }
            }

            // Summary Card
            Surface(shape = RoundedCornerShape(16.dp), color = Color.White) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Subtotal", fontSize = 13.sp, color = Color(0xFF64748B))
                        Text(formatIDR(subtotal), fontSize = 13.sp, fontFamily = FontFamily.Monospace)
                    }
                    if (effectiveDiscount > 0) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Diskon (${appliedVoucherCode ?: "Voucher"})", fontSize = 13.sp, color = Color(0xFF15803D))
                            Text("-${formatIDR(effectiveDiscount)}", fontSize = 13.sp, color = Color(0xFF15803D), fontFamily = FontFamily.Monospace)
                        }
                    }
                    if (shippingFee > 0) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Ongkos Kirim", fontSize = 13.sp, color = Color(0xFF64748B))
                            Text(formatIDR(shippingFee), fontSize = 13.sp, fontFamily = FontFamily.Monospace)
                        }
                    }
                    HorizontalDivider(color = Color(0xFFF1F5F9))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Total Bayar", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        Text(formatIDR(grandTotal), fontWeight = FontWeight.Bold, fontSize = 16.sp, color = accentColor, fontFamily = FontFamily.Monospace)
                    }
                }
            }

            // Submit CTA
            Button(
                onClick = {
                    if (customer == null) {
                        onRequestWhatsAppLogin()
                        return@Button
                    }
                    submitting = true
                    if (splitEnabled) {
                        onSubmitSplitBill(splitMode, splitCount, itemAssignments.toMap())
                    } else {
                        onSubmitFullPayment(selectedMethod)
                    }
                    submitting = false
                },
                enabled = !submitting && cartItems.isNotEmpty(),
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (customer == null) Color(0xFF15803D) else accentColor
                ),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
            ) {
                if (customer == null) {
                    WhatsAppBadgeIcon(whiteGlyph = true, size = 18.dp)
                    Spacer(Modifier.width(8.dp))
                    Text("Masuk WA & Bayar · ${formatIDR(grandTotal)}", fontWeight = FontWeight.Bold)
                } else if (splitEnabled) {
                    Icon(Icons.Default.Groups, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Buat Split Bill · ${formatIDR(grandTotal)}", fontWeight = FontWeight.Bold)
                } else {
                    Text("Bayar Sekarang · ${formatIDR(grandTotal)}", fontWeight = FontWeight.Bold)
                }
            }

            Spacer(Modifier.height(22.dp))
        }
    }
}
