package com.mitra.store

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import com.mitra.store.data.AuthStorage
import com.mitra.store.data.DefaultBrandRed
import com.mitra.store.data.MitraErrorSanitizer
import com.mitra.store.data.MitraStoreApi
import com.mitra.store.data.ParsedQrCode
import com.mitra.store.data.SplitBillRoomDto
import com.mitra.store.data.StoreDirectoryItem
import com.mitra.store.ui.DirectoryScreen
import com.mitra.store.ui.GlobalAccountBottomSheet
import com.mitra.store.ui.JoinSplitBillDialog
import com.mitra.store.ui.QrScannerScreen
import com.mitra.store.ui.SplitBillRoomScreen
import com.mitra.store.ui.StorefrontScreen
import com.mitra.store.ui.theme.MitraStoreTheme
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

data class StoreTarget(
    val store: StoreDirectoryItem,
    val initialTableNumber: String? = null,
    val initialBranchId: String? = null
)

class MainActivity : ComponentActivity() {
    private val incomingDeepLink = MutableStateFlow<ParsedQrCode?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        handleIntent(intent)

        val authStorage = AuthStorage(this)

        setContent {
            MitraStoreTheme {
                MitraStoreAppRoot(
                    authStorage = authStorage,
                    deepLinkFlow = incomingDeepLink
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent?) {
        val dataString = intent?.dataString ?: return
        val parsed = ParsedQrCode.parse(dataString) ?: return
        if (!parsed.slug.isNullOrBlank() || !parsed.splitCode.isNullOrBlank()) {
            incomingDeepLink.value = parsed
        }
    }
}

@Composable
private fun MitraStoreAppRoot(
    authStorage: AuthStorage,
    deepLinkFlow: MutableStateFlow<ParsedQrCode?>
) {
    val scope = rememberCoroutineScope()
    val profile by authStorage.profile.collectAsState()
    val pendingDeepLink by deepLinkFlow.collectAsState()

    var activeStoreTarget by remember { mutableStateOf<StoreTarget?>(null) }
    var activeSplitRoom by remember { mutableStateOf<SplitBillRoomDto?>(null) }
    var qrScannerCallback by remember { mutableStateOf<((ParsedQrCode) -> Unit)?>(null) }
    var joinSplitDialogOpen by remember { mutableStateOf(false) }
    var globalAccountSlug by remember { mutableStateOf<String?>(null) }
    var globalAccountOpen by remember { mutableStateOf(false) }
    var feedbackError by remember { mutableStateOf<String?>(null) }

    fun handleParsedQr(qr: ParsedQrCode) {
        if (!qr.splitCode.isNullOrBlank()) {
            scope.launch {
                runCatching { MitraStoreApi.fetchSplitBillRoom(qr.splitCode) }
                    .onSuccess { activeSplitRoom = it }
                    .onFailure { feedbackError = MitraErrorSanitizer.fromThrowable(it, "Ruang Split Bill tidak ditemukan.") }
            }
            return
        }
        val slug = qr.slug
        if (!slug.isNullOrBlank()) {
            val stub = StoreDirectoryItem(
                id = slug,
                businessName = slug.replace("-", " ").split(" ").joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } },
                slug = slug
            )
            authStorage.markLastOpened(slug)
            activeStoreTarget = StoreTarget(
                store = stub,
                initialTableNumber = qr.formattedTableLabel,
                initialBranchId = qr.branchId
            )
        } else {
            feedbackError = "Pilih kedai terlebih dahulu, lalu scan QR meja di dalam halaman toko."
        }
    }

    LaunchedEffect(pendingDeepLink) {
        val dl = pendingDeepLink ?: return@LaunchedEffect
        deepLinkFlow.value = null
        handleParsedQr(dl)
    }

    when {
        qrScannerCallback != null -> {
            QrScannerScreen(
                accentColor = activeStoreTarget?.store?.accentColor ?: DefaultBrandRed,
                onScanned = { parsed ->
                    val cb = qrScannerCallback
                    qrScannerCallback = null
                    cb?.invoke(parsed)
                },
                onClose = { qrScannerCallback = null }
            )
        }

        activeSplitRoom != null -> {
            SplitBillRoomScreen(
                initialRoom = activeSplitRoom!!,
                defaultPayerName = profile?.name,
                onClose = { activeSplitRoom = null }
            )
        }

        activeStoreTarget != null -> {
            val target = activeStoreTarget!!
            StorefrontScreen(
                storeSummary = target.store,
                initialTableNumber = target.initialTableNumber,
                initialBranchId = target.initialBranchId,
                authStorage = authStorage,
                onBack = { activeStoreTarget = null },
                onOpenQrScanner = { onResult -> qrScannerCallback = onResult },
                onOpenSplitRoom = { room -> activeSplitRoom = room }
            )
        }

        else -> {
            DirectoryScreen(
                authStorage = authStorage,
                onOpenStore = { store ->
                    activeStoreTarget = StoreTarget(store = store)
                },
                onOpenJoinSplit = { joinSplitDialogOpen = true },
                onOpenQrScanner = { qrScannerCallback = { parsed -> handleParsedQr(parsed) } },
                onOpenGlobalAccount = { slug ->
                    globalAccountSlug = slug
                    globalAccountOpen = true
                }
            )
        }
    }

    if (joinSplitDialogOpen) {
        JoinSplitBillDialog(
            accentColor = DefaultBrandRed,
            onDismiss = { joinSplitDialogOpen = false },
            onScanQr = {
                joinSplitDialogOpen = false
                qrScannerCallback = { parsed -> handleParsedQr(parsed) }
            },
            onJoined = { room ->
                joinSplitDialogOpen = false
                activeSplitRoom = room
            }
        )
    }

    if (globalAccountOpen) {
        GlobalAccountBottomSheet(
            authStorage = authStorage,
            firstStoreSlug = globalAccountSlug,
            onDismiss = { globalAccountOpen = false }
        )
    }

    feedbackError?.let { msg ->
        AlertDialog(
            onDismissRequest = { feedbackError = null },
            title = { Text("Info") },
            text = { Text(msg) },
            confirmButton = {
                TextButton(onClick = { feedbackError = null }) { Text("OK") }
            }
        )
    }
}
