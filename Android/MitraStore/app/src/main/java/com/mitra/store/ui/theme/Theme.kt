package com.mitra.store.ui.theme

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.mitra.store.R
import com.mitra.store.data.DefaultBrandRed
import com.mitra.store.data.GroupedBackground
import com.mitra.store.data.PaymentMethodChoice

private val MitraLightColorScheme = lightColorScheme(
    primary = DefaultBrandRed,
    onPrimary = Color.White,
    background = GroupedBackground,
    onBackground = Color(0xFF0F172A),
    surface = Color.White,
    onSurface = Color(0xFF0F172A),
    surfaceVariant = Color(0xFFE5E5EA),
    onSurfaceVariant = Color(0xFF64748B),
    outline = Color(0xFFE2E8F0)
)

@Composable
fun MitraStoreTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = MitraLightColorScheme,
        content = content
    )
}

@Composable
fun PaymentLogoBadge(
    method: PaymentMethodChoice,
    width: Dp = 54.dp,
    height: Dp = 32.dp
) {
    val resId = when (method) {
        PaymentMethodChoice.QRIS -> R.drawable.pay_qris
        PaymentMethodChoice.BCA_VA -> R.drawable.pay_bca
        PaymentMethodChoice.BNI_VA -> R.drawable.pay_bni
        PaymentMethodChoice.BRI_VA -> R.drawable.pay_bri
        PaymentMethodChoice.MANDIRI -> R.drawable.pay_mandiri
    }
    Surface(
        modifier = Modifier.size(width = width, height = height),
        shape = RoundedCornerShape(8.dp),
        color = Color.White,
        border = BorderStroke(1.dp, Color(0xFFE2E8F0))
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 6.dp, vertical = 4.dp),
            contentAlignment = Alignment.Center
        ) {
            Image(
                painter = painterResource(id = resId),
                contentDescription = method.shortName,
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize()
            )
        }
    }
}

@Composable
fun WhatsAppBadgeIcon(whiteGlyph: Boolean = false, size: Dp = 18.dp) {
    val resId = if (whiteGlyph) R.drawable.ic_whatsapp_white else R.drawable.ic_whatsapp
    Image(
        painter = painterResource(id = resId),
        contentDescription = "WhatsApp",
        contentScale = ContentScale.Fit,
        modifier = Modifier.size(size)
    )
}

@Composable
fun StoreLogoBox(
    logoUrl: String?,
    businessName: String,
    accentColor: Color,
    size: Dp = 54.dp,
    cornerRadius: Dp = 12.dp,
    content: @Composable () -> Unit = {}
) {
    Box(
        modifier = Modifier
            .size(size)
            .background(Color.White, RoundedCornerShape(cornerRadius))
    ) {
        content()
    }
}
