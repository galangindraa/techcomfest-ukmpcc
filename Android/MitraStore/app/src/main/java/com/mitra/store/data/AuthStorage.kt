package com.mitra.store.data

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class AuthStorage(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("mitra_store_prefs", Context.MODE_PRIVATE)

    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    private val _token = MutableStateFlow(prefs.getString(KEY_TOKEN, null))
    val token: StateFlow<String?> = _token.asStateFlow()

    private val _profile = MutableStateFlow(loadSavedProfile())
    val profile: StateFlow<CustomerProfileDto?> = _profile.asStateFlow()

    private val _favorites = MutableStateFlow(prefs.getStringSet(KEY_FAVORITES, emptySet())?.toSet() ?: emptySet())
    val favorites: StateFlow<Set<String>> = _favorites.asStateFlow()

    private val _lastOpenedSlug = MutableStateFlow(prefs.getString(KEY_LAST_SLUG, null))
    val lastOpenedSlug: StateFlow<String?> = _lastOpenedSlug.asStateFlow()

    private fun loadSavedProfile(): CustomerProfileDto? {
        val raw = prefs.getString(KEY_PROFILE, null) ?: return null
        return runCatching { json.decodeFromString<CustomerProfileDto>(raw) }.getOrNull()
    }

    fun saveSession(profile: CustomerProfileDto, token: String) {
        _profile.value = profile
        _token.value = token
        prefs.edit()
            .putString(KEY_TOKEN, token)
            .putString(KEY_PROFILE, json.encodeToString(profile))
            .apply()
    }

    fun updateProfile(profile: CustomerProfileDto) {
        _profile.value = profile
        prefs.edit().putString(KEY_PROFILE, json.encodeToString(profile)).apply()
    }

    fun logout() {
        _profile.value = null
        _token.value = null
        prefs.edit().remove(KEY_TOKEN).remove(KEY_PROFILE).apply()
    }

    fun toggleFavorite(slug: String) {
        val next = _favorites.value.toMutableSet()
        if (next.contains(slug)) next.remove(slug) else next.add(slug)
        _favorites.value = next
        prefs.edit().putStringSet(KEY_FAVORITES, next).apply()
    }

    fun markLastOpened(slug: String) {
        _lastOpenedSlug.value = slug
        prefs.edit().putString(KEY_LAST_SLUG, slug).apply()
    }

    fun getSelectedBranch(slug: String): String? = prefs.getString("branch_$slug", null)

    fun saveSelectedBranch(slug: String, branchId: String) {
        prefs.edit().putString("branch_$slug", branchId).apply()
    }

    companion object {
        private const val KEY_TOKEN = "global_cust_token"
        private const val KEY_PROFILE = "global_cust_profile"
        private const val KEY_FAVORITES = "favorite_slugs"
        private const val KEY_LAST_SLUG = "last_opened_slug"
    }
}
