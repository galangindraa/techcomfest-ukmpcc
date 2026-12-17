package com.mitra.store.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.LocalCafe
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.mitra.store.R
import com.mitra.store.data.AuthStorage
import com.mitra.store.data.DefaultBrandRed
import com.mitra.store.data.GroupedBackground
import com.mitra.store.data.MitraErrorSanitizer
import com.mitra.store.data.MitraStoreApi
import com.mitra.store.data.SecondaryFill
import com.mitra.store.data.StoreDirectoryItem
import com.mitra.store.data.resolveAssetUrl
import kotlinx.coroutines.launch

private enum class DirectoryFilter(val label: String) {
    ALL("Semua"),
    COFFEE("Kedai Kopi"),
    FAVORITES("Favorit")
}

@Composable
fun DirectoryScreen(
    authStorage: AuthStorage,
    onOpenStore: (StoreDirectoryItem) -> Unit,
    onOpenJoinSplit: () -> Unit,
    onOpenQrScanner: () -> Unit,
    onOpenGlobalAccount: (String?) -> Unit
) {
    val scope = rememberCoroutineScope()
    val profile by authStorage.profile.collectAsState()
    val favorites by authStorage.favorites.collectAsState()
    val lastOpenedSlug by authStorage.lastOpenedSlug.collectAsState()

    var stores by remember { mutableStateOf<List<StoreDirectoryItem>>(emptyList()) }
    var isLoading by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var searchText by remember { mutableStateOf("") }
    var selectedFilter by remember { mutableStateOf(DirectoryFilter.ALL) }

    fun loadDirectory() {
        scope.launch {
            isLoading = true
            errorMessage = null
            try {
                stores = MitraStoreApi.fetchDirectory()
            } catch (e: Exception) {
                if (stores.isEmpty()) {
                    errorMessage = MitraErrorSanitizer.fromThrowable(
                        e,
                        "Daftar kedai belum dapat dimuat saat ini. Periksa koneksi internet Anda."
                    )
                }
            } finally {
                isLoading = false
            }
        }
    }

    LaunchedEffect(Unit) {
        loadDirectory()
        val tok = authStorage.token.value
        if (!tok.isNullOrBlank()) {
            runCatching {
                val res = MitraStoreApi.fetchGlobalCustomerMe(tok)
                authStorage.updateProfile(res.customer)
            }
        }
    }

    val filteredStores = remember(stores, selectedFilter, favorites, searchText) {
        val active = stores.filter { it.onlineStoreEnabled != false }
        val byFilter = when (selectedFilter) {
            DirectoryFilter.ALL -> active
            DirectoryFilter.COFFEE -> active.filter {
                val t = it.businessType.lowercase()
                val n = it.businessName.lowercase()
                t == "coffee_shop" || t == "cafe" || n.contains("kopi") || n.contains("coffee")
            }
            DirectoryFilter.FAVORITES -> active.filter { favorites.contains(it.slug) }
        }
        val q = searchText.trim().lowercase()
        val matched = if (q.isEmpty()) byFilter else byFilter.filter {
            "${it.businessName} ${it.slug} ${it.businessAddress.orEmpty()} ${it.storeDescription.orEmpty()}"
                .lowercase()
                .contains(q)
        }
        matched.sortedWith(
            compareByDescending<StoreDirectoryItem> { favorites.contains(it.slug) }
                .thenBy { it.businessName.lowercase() }
        )
    }

    val lastOpenedStore = remember(stores, lastOpenedSlug) {
        lastOpenedSlug?.let { slug -> stores.firstOrNull { it.slug == slug } }
    }

    Scaffold(
        containerColor = GroupedBackground,
        topBar = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(GroupedBackground)
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "Pilih Kedai Kopi",
                        fontSize = 22.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF0F172A)
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Surface(
                            shape = CircleShape,
                            color = Color.White,
                            border = BorderStroke(1.dp, Color(0x14000000))
                        ) {
                            IconButton(
                                onClick = onOpenJoinSplit,
                                modifier = Modifier.size(38.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Groups,
                                    contentDescription = "Gabung Split Bill",
                                    tint = DefaultBrandRed,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                        Surface(
                            shape = CircleShape,
                            color = Color.White,
                            border = BorderStroke(1.dp, Color(0x14000000))
                        ) {
                            IconButton(
                                onClick = { onOpenGlobalAccount(stores.firstOrNull()?.slug) },
                                modifier = Modifier.size(38.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.AccountCircle,
                                    contentDescription = "Akun Member Global",
                                    tint = if (profile != null) DefaultBrandRed else Color(0xFF334155),
                                    modifier = Modifier.size(22.dp)
                                )
                            }
                        }
                        Surface(
                            shape = CircleShape,
                            color = Color.White,
                            border = BorderStroke(1.dp, Color(0x14000000))
                        ) {
                            IconButton(
                                onClick = onOpenQrScanner,
                                modifier = Modifier.size(38.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.QrCodeScanner,
                                    contentDescription = "Scan QR",
                                    tint = Color(0xFF0F172A),
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }
                }

                OutlinedTextField(
                    value = searchText,
                    onValueChange = { searchText = it },
                    placeholder = { Text("Cari nama kedai kopi...", fontSize = 13.sp, color = Color(0xFF64748B)) },
                    leadingIcon = {
                        Icon(Icons.Default.Search, contentDescription = null, tint = Color(0xFF64748B), modifier = Modifier.size(18.dp))
                    },
                    trailingIcon = {
                        if (searchText.isNotEmpty()) {
                            IconButton(onClick = { searchText = "" }) {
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
        }
    ) { padding ->
        if (isLoading && stores.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator(color = DefaultBrandRed)
            }
        } else if (errorMessage != null && stores.isEmpty()) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(32.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text("Gagal Memuat Toko", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                Spacer(Modifier.height(6.dp))
                Text(errorMessage.orEmpty(), fontSize = 13.sp, color = Color(0xFF64748B))
                Spacer(Modifier.height(14.dp))
                Button(
                    onClick = { loadDirectory() },
                    colors = ButtonDefaults.buttonColors(containerColor = DefaultBrandRed),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Muat Ulang")
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                // Hero Photo Card
                if (searchText.isBlank()) {
                    item {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(156.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(Color(0xFF0F172A))
                        ) {
                            Image(
                                painter = painterResource(id = R.drawable.hero_cafe_counter),
                                contentDescription = "Mitra Coffee & Dining",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize()
                            )
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .background(
                                        Brush.verticalGradient(
                                            listOf(Color.Black.copy(alpha = 0.08f), Color.Black.copy(alpha = 0.78f))
                                        )
                                    )
                            )
                            Row(
                                modifier = Modifier
                                    .align(Alignment.BottomStart)
                                    .fillMaxWidth()
                                    .padding(14.dp),
                                verticalAlignment = Alignment.Bottom,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        "Mitra Coffee & Dining",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = Color.White.copy(alpha = 0.85f)
                                    )
                                    Text(
                                        "Pesan kopi tanpa antre",
                                        fontSize = 18.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White
                                    )
                                    Text(
                                        "Scan QR meja di kedai, Takeaway, atau Split Bill",
                                        fontSize = 11.sp,
                                        color = Color.White.copy(alpha = 0.85f),
                                        maxLines = 2
                                    )
                                }
                                Spacer(Modifier.width(10.dp))
                                Surface(
                                    onClick = onOpenQrScanner,
                                    shape = CircleShape,
                                    color = Color.White
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                                    ) {
                                        Icon(
                                            Icons.Default.QrCodeScanner,
                                            contentDescription = null,
                                            tint = Color.Black,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Text("Scan QR", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Color.Black)
                                    }
                                }
                            }
                        }
                    }
                }

                // Last Opened Store
                if (lastOpenedStore != null && searchText.isBlank()) {
                    item {
                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                "TERAKHIR DIBUKA",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF64748B),
                                modifier = Modifier.padding(horizontal = 6.dp)
                            )
                            Surface(
                                onClick = {
                                    authStorage.markLastOpened(lastOpenedStore.slug)
                                    onOpenStore(lastOpenedStore)
                                },
                                shape = RoundedCornerShape(16.dp),
                                color = Color.White,
                                border = BorderStroke(1.dp, Color(0x0D000000))
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    StoreThumbnail(store = lastOpenedStore, sizeDp = 46)
                                    Spacer(Modifier.width(12.dp))
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            lastOpenedStore.businessName,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 15.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        Text(
                                            "Lanjutkan pesan di /store/${lastOpenedStore.slug}",
                                            fontSize = 12.sp,
                                            color = Color(0xFF64748B),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    Icon(
                                        Icons.AutoMirrored.Filled.ArrowForward,
                                        contentDescription = null,
                                        tint = lastOpenedStore.accentColor
                                    )
                                }
                            }
                        }
                    }
                }

                // Filter Capsules
                item {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(DirectoryFilter.entries) { filter ->
                            val active = selectedFilter == filter
                            Surface(
                                onClick = { selectedFilter = filter },
                                shape = CircleShape,
                                color = if (active) Color(0xFF0F172A) else SecondaryFill
                            ) {
                                Text(
                                    text = filter.label,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (active) Color.White else Color(0xFF0F172A),
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp)
                                )
                            }
                        }
                    }
                }

                // Store List Section
                item {
                    Text(
                        "DAFTAR KEDAI KOPI & TOKO (${filteredStores.size})",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = Color(0xFF64748B),
                        modifier = Modifier.padding(horizontal = 6.dp)
                    )
                }

                if (filteredStores.isEmpty()) {
                    item {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = Color.White,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(28.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Icon(Icons.Default.LocalCafe, contentDescription = null, tint = Color(0xFF94A3B8), modifier = Modifier.size(30.dp))
                                Text("Belum ada kedai kopi yang cocok", fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                Text("Ubah filter atau kata kunci pencarian.", fontSize = 12.sp, color = Color(0xFF64748B))
                            }
                        }
                    }
                } else {
                    item {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = Color.White,
                            border = BorderStroke(1.dp, Color(0x0D000000)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column {
                                filteredStores.forEachIndexed { idx, store ->
                                    val isFav = favorites.contains(store.slug)
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable {
                                                authStorage.markLastOpened(store.slug)
                                                onOpenStore(store)
                                            }
                                            .padding(horizontal = 14.dp, vertical = 12.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        StoreThumbnail(store = store, sizeDp = 54)
                                        Spacer(Modifier.width(12.dp))
                                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                                            ) {
                                                Text(
                                                    store.businessName,
                                                    fontWeight = FontWeight.Bold,
                                                    fontSize = 15.sp,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    modifier = Modifier.weight(1f, fill = false)
                                                )
                                                Surface(
                                                    shape = CircleShape,
                                                    color = store.accentColor.copy(alpha = 0.14f)
                                                ) {
                                                    Text(
                                                        store.displayTypeLabel,
                                                        fontSize = 10.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        color = store.accentColor,
                                                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                                                    )
                                                }
                                            }
                                            if (!store.storeDescription.isNullOrBlank()) {
                                                Text(
                                                    store.storeDescription,
                                                    fontSize = 12.sp,
                                                    color = Color(0xFF64748B),
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                                            ) {
                                                if (!store.storeHours.isNullOrBlank()) {
                                                    Icon(Icons.Default.Schedule, contentDescription = null, tint = Color(0xFF64748B), modifier = Modifier.size(12.dp))
                                                    Text(store.storeHours, fontSize = 11.sp, color = Color(0xFF64748B))
                                                } else {
                                                    Text("/store/${store.slug}", fontSize = 11.sp, color = Color(0xFF64748B))
                                                }
                                                if ((store.branchesCount ?: 1) > 1) {
                                                    Text(
                                                        "· ${store.branchesCount} Cabang",
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.SemiBold,
                                                        color = store.accentColor
                                                    )
                                                }
                                            }
                                        }
                                        IconButton(onClick = { authStorage.toggleFavorite(store.slug) }) {
                                            Icon(
                                                imageVector = if (isFav) Icons.Default.Star else Icons.Outlined.StarBorder,
                                                contentDescription = "Favorit",
                                                tint = if (isFav) Color(0xFFF59E0B) else Color(0xFF94A3B8),
                                                modifier = Modifier.size(20.dp)
                                            )
                                        }
                                    }
                                    if (idx < filteredStores.lastIndex) {
                                        HorizontalDivider(
                                            color = Color(0xFFF1F5F9),
                                            modifier = Modifier.padding(start = 80.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                item { Spacer(Modifier.height(16.dp)) }
            }
        }
    }
}

@Composable
fun StoreThumbnail(store: StoreDirectoryItem, sizeDp: Int) {
    val logoUrl = resolveAssetUrl(store.logoUrl)
    Box(
        modifier = Modifier
            .size(sizeDp.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (logoUrl != null) Color.White else store.accentColor),
        contentAlignment = Alignment.Center
    ) {
        if (logoUrl != null) {
            AsyncImage(
                model = logoUrl,
                contentDescription = store.businessName,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize()
            )
        } else {
            Text(
                text = store.businessName.trim().firstOrNull()?.uppercase() ?: "M",
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = (sizeDp * 0.4f).sp
            )
        }
    }
}
