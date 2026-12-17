package com.mitra.store.data

import android.graphics.Bitmap
import android.graphics.Color as AndroidColor
import android.net.Uri
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter

data class ParsedQrCode(
    val rawCode: String,
    val slug: String? = null,
    val tableNumber: String? = null,
    val branchId: String? = null,
    val splitCode: String? = null
) {
    val formattedTableLabel: String?
        get() {
            val clean = tableNumber?.replace("-", " ")?.replace("_", " ")?.trim() ?: return null
            if (clean.isEmpty()) return null
            return if (clean.lowercase().startsWith("meja")) clean else "Meja $clean"
        }

    companion object {
        private val splitCodeRegex = Regex("^[A-Z0-9]{2,6}-[A-Z0-9]{4,8}$")
        private val ignoredSubroutes = setOf("login", "register", "profile", "checkout", "takeaway", "delivery", "split")

        fun parse(rawInput: String): ParsedQrCode? {
            val trimmed = rawInput.trim()
            if (trimmed.isEmpty()) return null

            if (trimmed.contains("://")) {
                val uri = runCatching { Uri.parse(trimmed) }.getOrNull() ?: return null
                val scheme = uri.scheme?.lowercase() ?: return null
                if (scheme !in setOf("http", "https", "mitrastore")) return null

                val branchId = uri.getQueryParameter("branch")?.trim()?.ifEmpty { null }
                    ?: uri.getQueryParameter("branch_id")?.trim()?.ifEmpty { null }
                val queryTable = uri.getQueryParameter("table")?.trim()?.ifEmpty { null }
                    ?: uri.getQueryParameter("meja")?.trim()?.ifEmpty { null }
                val segments = uri.pathSegments.filter { it.isNotBlank() }

                if (scheme == "mitrastore" && uri.host.equals("split", true)) {
                    val slug = if (segments.size >= 2) segments[0].lowercase() else null
                    val code = (if (segments.size >= 2) segments[1] else segments.firstOrNull())?.uppercase()
                    if (!code.isNullOrBlank()) {
                        return ParsedQrCode(rawCode = trimmed, slug = slug, splitCode = code)
                    }
                }

                if (scheme == "mitrastore" && uri.host.equals("store", true)) {
                    val slug = segments.firstOrNull()?.lowercase()
                    if (segments.size >= 3 && segments[1].equals("split", true)) {
                        return ParsedQrCode(rawCode = trimmed, slug = slug, splitCode = segments[2].uppercase())
                    }
                    val table = segments.getOrNull(1) ?: queryTable
                    if (!slug.isNullOrBlank()) {
                        return ParsedQrCode(rawCode = trimmed, slug = slug, tableNumber = sanitizeTable(table), branchId = branchId)
                    }
                }

                val storeIdx = segments.indexOfFirst { it.equals("store", true) }
                if (storeIdx >= 0) {
                    val after = segments.drop(storeIdx + 1)
                    val slug = after.firstOrNull()?.lowercase()
                    val second = after.getOrNull(1)
                    if (second.equals("split", true) && after.size >= 3) {
                        return ParsedQrCode(rawCode = trimmed, slug = slug, splitCode = after[2].uppercase())
                    }
                    val pathTable = if (second != null && !ignoredSubroutes.contains(second.lowercase())) second else null
                    val chosenTable = pathTable ?: queryTable
                    if (!slug.isNullOrBlank()) {
                        return ParsedQrCode(rawCode = trimmed, slug = slug, tableNumber = sanitizeTable(chosenTable), branchId = branchId)
                    }
                }
                return null
            }

            val upper = trimmed.uppercase()
            if (splitCodeRegex.matches(upper)) {
                return ParsedQrCode(rawCode = trimmed, splitCode = upper)
            }

            if (trimmed.length <= 32) {
                return ParsedQrCode(rawCode = trimmed, tableNumber = sanitizeTable(trimmed))
            }
            return null
        }

        private fun sanitizeTable(raw: String?): String? {
            val clean = raw?.trim() ?: return null
            if (clean.isEmpty()) return null
            if (clean.lowercase() in setOf("takeaway", "delivery", "counter")) return null
            return clean
        }
    }
}

fun generateQrBitmap(content: String, sizePx: Int = 512): Bitmap? {
    if (content.isBlank()) return null
    return try {
        val hints = mapOf(
            EncodeHintType.MARGIN to 1,
            EncodeHintType.CHARACTER_SET to "UTF-8"
        )
        val bitMatrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, sizePx, sizePx, hints)
        val pixels = IntArray(sizePx * sizePx)
        for (y in 0 until sizePx) {
            val offset = y * sizePx
            for (x in 0 until sizePx) {
                pixels[offset + x] = if (bitMatrix[x, y]) AndroidColor.BLACK else AndroidColor.WHITE
            }
        }
        Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888).apply {
            setPixels(pixels, 0, sizePx, 0, 0, sizePx, sizePx)
        }
    } catch (_: Exception) {
        null
    }
}
