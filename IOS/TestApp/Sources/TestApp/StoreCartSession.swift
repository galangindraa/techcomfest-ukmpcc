import Foundation
import SwiftUI

@MainActor
final class GlobalCustomerAuthStore: ObservableObject {
    static let shared = GlobalCustomerAuthStore()

    @Published var profile: CustomerProfileDTO?
    @Published var token: String?

    private let globalTokenKey = "mitra_ios_global_cust_token"
    private let globalProfileKey = "mitra_ios_global_cust_profile"

    init() {
        hydrate()
    }

    func hydrate(migrateFromSlug slug: String? = nil) {
        var savedToken = UserDefaults.standard.string(forKey: globalTokenKey)
        var savedProfile: CustomerProfileDTO?
        if let data = UserDefaults.standard.data(forKey: globalProfileKey),
           let decoded = try? JSONDecoder().decode(CustomerProfileDTO.self, from: data) {
            savedProfile = decoded
        }

        // One-time migration from legacy per-store keys
        if (savedToken == nil || savedProfile == nil), let slug, !slug.isEmpty {
            let legacyTok = UserDefaults.standard.string(forKey: "mitra_ios_cust_token_\(slug)")
            let legacyData = UserDefaults.standard.data(forKey: "mitra_ios_cust_profile_\(slug)")
            if let legacyTok,
               let legacyData,
               let decoded = try? JSONDecoder().decode(CustomerProfileDTO.self, from: legacyData) {
                savedToken = legacyTok
                savedProfile = decoded
                UserDefaults.standard.set(legacyTok, forKey: globalTokenKey)
                UserDefaults.standard.set(legacyData, forKey: globalProfileKey)
            }
        }

        self.token = savedToken
        self.profile = savedProfile
    }

    func save(profile: CustomerProfileDTO, token: String) {
        self.profile = profile
        self.token = token
        UserDefaults.standard.set(token, forKey: globalTokenKey)
        if let encoded = try? JSONEncoder().encode(profile) {
            UserDefaults.standard.set(encoded, forKey: globalProfileKey)
        }
    }

    func updateProfile(_ profile: CustomerProfileDTO) {
        self.profile = profile
        if let encoded = try? JSONEncoder().encode(profile) {
            UserDefaults.standard.set(encoded, forKey: globalProfileKey)
        }
    }

    func logout() {
        self.profile = nil
        self.token = nil
        UserDefaults.standard.removeObject(forKey: globalTokenKey)
        UserDefaults.standard.removeObject(forKey: globalProfileKey)
        // Clear any leftover legacy per-store keys
        let dict = UserDefaults.standard.dictionaryRepresentation()
        for key in dict.keys where key.hasPrefix("mitra_ios_cust_token_") || key.hasPrefix("mitra_ios_cust_profile_") {
            UserDefaults.standard.removeObject(forKey: key)
        }
    }

    func refreshGlobalIdentity() async {
        guard let token else { return }
        do {
            let res = try await MitraStoreAPI.shared.fetchGlobalCustomerMe(token: token)
            self.updateProfile(res.customer)
        } catch {
            if case MitraAPIError.server(let code, _) = error, code == 401 {
                self.logout()
            }
        }
    }
}

@MainActor
final class StoreDirectoryViewModel: ObservableObject {
    @Published var stores: [StoreDirectoryItem] = []
    @Published var isLoading = false
    @Published var errorMessage: String?
    @Published var searchText = ""
    @Published var selectedFilter: StoreFilter = .all
    @Published var favoriteSlugs: Set<String>
    @Published var lastOpenedSlug: String?

    private let favoritesKey = "mitra_favorite_store_slugs"
    private let lastOpenedKey = "mitra_last_opened_store_slug"

    init() {
        let savedFavs = UserDefaults.standard.stringArray(forKey: favoritesKey) ?? []
        self.favoriteSlugs = Set(savedFavs)
        self.lastOpenedSlug = UserDefaults.standard.string(forKey: lastOpenedKey)
    }

    var filteredStores: [StoreDirectoryItem] {
        let activeStores = stores.filter { $0.onlineStoreEnabled ?? true }
        let byFilter: [StoreDirectoryItem]
        switch selectedFilter {
        case .all:
            byFilter = activeStores
        case .coffee:
            byFilter = activeStores.filter { item in
                let type = item.businessType.lowercased()
                let name = item.businessName.lowercased()
                return type == "coffee_shop" || type == "cafe" || name.contains("kopi") || name.contains("coffee")
            }
        case .favorites:
            byFilter = activeStores.filter { favoriteSlugs.contains($0.slug) }
        }

        let query = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !query.isEmpty else {
            return byFilter.sorted { lhs, rhs in
                let lhsFav = favoriteSlugs.contains(lhs.slug)
                let rhsFav = favoriteSlugs.contains(rhs.slug)
                if lhsFav != rhsFav { return lhsFav && !rhsFav }
                return lhs.businessName.localizedCaseInsensitiveCompare(rhs.businessName) == .orderedAscending
            }
        }

        return byFilter.filter { item in
            let haystack = "\(item.businessName) \(item.slug) \(item.businessType) \(item.businessAddress ?? "") \(item.storeDescription ?? "")".lowercased()
            return haystack.contains(query)
        }
    }

    var lastOpenedStore: StoreDirectoryItem? {
        guard let slug = lastOpenedSlug else { return nil }
        return stores.first { $0.slug == slug }
    }

    func loadStores() async {
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            let list = try await MitraStoreAPI.shared.fetchDirectory()
            self.stores = list
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return }
            if stores.isEmpty {
                errorMessage = MitraErrorSanitizer.friendly(
                    error,
                    fallback: "Daftar kedai belum dapat dimuat saat ini. Periksa koneksi internet Anda lalu coba lagi."
                )
            }
        }
    }

    func toggleFavorite(_ slug: String) {
        if favoriteSlugs.contains(slug) {
            favoriteSlugs.remove(slug)
        } else {
            favoriteSlugs.insert(slug)
        }
        UserDefaults.standard.set(Array(favoriteSlugs), forKey: favoritesKey)
    }

    func markOpened(_ slug: String) {
        lastOpenedSlug = slug
        UserDefaults.standard.set(slug, forKey: lastOpenedKey)
    }
}

struct PaymentOrderItemSnapshot: Identifiable, Sendable {
    let id: String
    let name: String
    let customizationSummary: String?
    let quantity: Int
    let lineTotal: Double
}

struct ActivePaymentSession: Identifiable, Sendable {
    var id: String { orderId }
    let orderId: String
    let orderNumber: String
    let accessToken: String?
    let customerToken: String?
    let storeName: String
    let totalAmount: Double
    let subtotal: Double
    let discountAmount: Double
    let shippingFee: Double
    let items: [PaymentOrderItemSnapshot]
    let branchName: String?
    let customerPhone: String
    let fulfillmentSummary: String
    let paymentMethod: PaymentMethodChoice
    let chargeData: CoreApiChargeResponse
}

struct CompletedOrderReceipt: Identifiable, Sendable {
    var id: String { orderNumber }
    let orderNumber: String
    let branchName: String?
    let totalAmount: Double
    let customerPhone: String
    let fulfillmentSummary: String
}

@MainActor
final class StoreSessionViewModel: ObservableObject {
    let storeSummary: StoreDirectoryItem

    @Published var storefront: StorefrontPayload?
    @Published var isLoadingStore = true
    @Published var storeError: String?

    @Published var selectedBranchId: String?
    @Published var branchPickerPresented = false
    @Published var branchConfirmed = false

    @Published var searchQuery = ""
    @Published var selectedCategory = "ALL"

    // Cart
    @Published var cartItems: [CartLineItem] = []
    @Published var customerName = ""
    @Published var customerPhone = ""
    @Published var tableNumber = ""

    // Vouchers
    @Published var vouchers: [StoreVoucherDTO] = []
    @Published var appliedVoucherCode: String?
    @Published var selectedVoucherObject: StoreVoucherDTO?
    @Published var voucherDiscount: Double = 0
    @Published var voucherInput = ""
    @Published var voucherStatusMessage: String?

    // Delivery (strictly gated on storefront.deliveryEnabled)
    @Published var deliveryModeEnabled = false
    @Published var pickedLocation: PickedDeliveryLocation?
    @Published var deliveryAreaSearch = ""
    @Published var deliveryAreas: [DeliveryAreaOption] = []
    @Published var selectedArea: DeliveryAreaOption?
    @Published var deliveryAddress = ""
    @Published var deliveryNote = ""
    @Published var deliveryRates: [DeliveryRateOption] = []
    @Published var selectedRate: DeliveryRateOption?
    @Published var isSearchingArea = false
    @Published var isLoadingRates = false

    // Member Auth & History
    @Published var customer: CustomerProfileDTO?
    @Published var customerToken: String?
    @Published var isSyncingStoreProfile = false
    @Published var activeOrders: [CustomerOrderHistoryDTO] = []
    @Published var pastOrders: [CustomerOrderHistoryDTO] = []
    @Published var isLoadingHistory = false

    // Checkout & Payment State
    @Published var selectedPaymentMethod: PaymentMethodChoice = .qris
    @Published var isSubmittingOrder = false
    @Published var checkoutAlertMessage: String?
    @Published var activePayment: ActivePaymentSession?
    @Published var activeSplitRoom: SplitBillRoomDTO?
    @Published var isLoadingSplitRoom = false
    @Published var completedReceipt: CompletedOrderReceipt?
    @Published var toastMessage: String?

    private var branchStorageKey: String { "mitra_ios_branch_\(storeSummary.slug)" }
    private let savedLocationKey = "mitra_ios_global_delivery_pin"

    init(store: StoreDirectoryItem, initialTableNumber: String? = nil, initialBranchId: String? = nil) {
        self.storeSummary = store
        let cleanTable = initialTableNumber?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        self.tableNumber = cleanTable
        if let initBranch = initialBranchId?.trimmingCharacters(in: .whitespacesAndNewlines), !initBranch.isEmpty {
            self.selectedBranchId = initBranch
            self.branchConfirmed = true
            UserDefaults.standard.set(initBranch, forKey: "mitra_ios_branch_\(store.slug)")
        } else {
            self.selectedBranchId = UserDefaults.standard.string(forKey: "mitra_ios_branch_\(store.slug)")
            self.branchConfirmed = self.selectedBranchId != nil
        }
        hydrateCustomerSession()
        hydrateSavedDeliveryLocation()
    }

    var isTableOrder: Bool {
        !tableNumber.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var isDeliveryModeActive: Bool {
        isDeliveryAvailable && deliveryModeEnabled && !isTableOrder
    }

    func applyScannedTableQR(_ qr: ParsedTableQR) async {
        if let splitCode = qr.splitCode, !splitCode.isEmpty {
            _ = await openSplitBillRoom(code: splitCode)
            return
        }
        if let label = qr.formattedTableLabel {
            self.tableNumber = label
            self.deliveryModeEnabled = false
            self.selectedRate = nil
            showToast("Terhubung ke \(label)")
        } else {
            showToast("QR toko terdeteksi")
        }
        if let branchId = qr.branchId, !branchId.isEmpty, branchId != selectedBranchId {
            selectedBranchId = branchId
            branchConfirmed = true
            branchPickerPresented = false
            UserDefaults.standard.set(branchId, forKey: branchStorageKey)
            await loadStorefront(branchOverride: branchId)
        }
    }

    func clearScannedTable() {
        tableNumber = ""
        deliveryModeEnabled = false
    }

    var accentColor: Color {
        storefront?.accentColor ?? storeSummary.accentColor
    }

    var branches: [StoreBranchDTO] {
        storefront?.branches ?? []
    }

    var hasMultipleBranches: Bool {
        branches.count > 1
    }

    var activeBranch: StoreBranchDTO? {
        if let sid = selectedBranchId, let match = branches.first(where: { $0.id == sid }) {
            return match
        }
        if let sfSid = storefront?.selectedBranchId, let match = branches.first(where: { $0.id == sfSid }) {
            return match
        }
        return branches.first
    }

    var isDeliveryAvailable: Bool {
        storefront?.deliveryEnabled ?? false
    }

    var allProducts: [StoreProductDTO] {
        let raw = storefront?.products ?? []
        if isDeliveryModeActive {
            return raw.filter { $0.canDeliver }
        }
        return raw
    }

    var categories: [String] {
        var seen = Set<String>()
        var list = ["ALL"]
        for p in allProducts {
            let cat = (p.category ?? "MENU").uppercased()
            if !seen.contains(cat) {
                seen.insert(cat)
                list.append(cat)
            }
        }
        return list
    }

    var filteredProducts: [StoreProductDTO] {
        allProducts.filter { p in
            let catOk = selectedCategory == "ALL" || (p.category ?? "MENU").uppercased() == selectedCategory
            let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let searchOk = q.isEmpty || p.name.lowercased().contains(q) || (p.description ?? "").lowercased().contains(q)
            return catOk && searchOk
        }
    }

    var totalCartCount: Int {
        cartItems.reduce(0) { $0 + $1.quantity }
    }

    var subtotal: Double {
        cartItems.reduce(0) { $0 + $1.subtotal }
    }

    var effectiveDiscount: Double {
        min(subtotal, max(0, voucherDiscount))
    }

    var shippingFee: Double {
        guard isDeliveryModeActive else { return 0 }
        return selectedRate?.price ?? 0
    }

    var grandTotal: Double {
        let baseAfterVoucher = subtotal > 0 ? max(effectiveDiscount > 0 ? 1000 : 0, subtotal - effectiveDiscount) : 0
        return baseAfterVoucher + shippingFee
    }

    func showToast(_ message: String) {
        toastMessage = message
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(2.4))
            if self.toastMessage == message {
                self.toastMessage = nil
            }
        }
    }

    // MARK: - Storefront & Branch Loading

    func loadStorefront(branchOverride: String? = nil) async {
        isLoadingStore = true
        storeError = nil
        defer { isLoadingStore = false }

        let targetBranch = branchOverride ?? selectedBranchId
        do {
            let payload = try await MitraStoreAPI.shared.fetchStorefront(
                slug: storeSummary.slug,
                branchId: targetBranch
            )
            self.storefront = payload

            let branchList = payload.branches ?? []
            if branchList.count > 1 {
                if let targetBranch, branchList.contains(where: { $0.id == targetBranch }) {
                    self.selectedBranchId = targetBranch
                    self.branchConfirmed = true
                } else {
                    self.branchConfirmed = false
                    self.branchPickerPresented = true
                }
            } else {
                self.selectedBranchId = payload.selectedBranchId ?? branchList.first?.id
                self.branchConfirmed = true
            }

            if !(payload.deliveryEnabled ?? false) || isTableOrder {
                self.deliveryModeEnabled = false
                self.selectedRate = nil
            }

            await syncCustomerProfileForStore()
            await loadVouchers()
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return }
            self.storeError = MitraErrorSanitizer.friendly(
                error,
                fallback: "Toko belum tersedia atau tautan tidak ditemukan. Silakan coba lagi nanti."
            )
        }
    }

    func selectBranch(_ branch: StoreBranchDTO) async {
        let switchingDifferent = selectedBranchId != nil && selectedBranchId != branch.id && !cartItems.isEmpty
        if switchingDifferent {
            cartItems.removeAll()
            removeVoucher()
            showToast("Cabang diganti ke \(branch.displayName). Keranjang direset.")
        } else {
            showToast("Outlet dipilih: \(branch.displayName)")
        }
        selectedBranchId = branch.id
        branchConfirmed = true
        branchPickerPresented = false
        deliveryRates = []
        selectedRate = nil
        UserDefaults.standard.set(branch.id, forKey: branchStorageKey)
        await loadStorefront(branchOverride: branch.id)
    }

    // MARK: - Cart Management

    func addToCart(
        product: StoreProductDTO,
        quantity: Int = 1,
        temperature: String? = nil,
        sugar: String? = nil,
        ice: String? = nil,
        notes: String? = nil
    ) {
        guard product.inStock else {
            showToast("Stok \(product.name) sedang habis.")
            return
        }
        let cleanNotes = (notes ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let keyParts = [
            product.id,
            temperature ?? "",
            sugar ?? "",
            ice ?? "",
            cleanNotes.lowercased(),
        ]
        let variantId = keyParts.joined(separator: "|")

        if let idx = cartItems.firstIndex(where: { $0.id == variantId }) {
            cartItems[idx].quantity += quantity
        } else {
            cartItems.append(
                CartLineItem(
                    id: variantId,
                    productId: product.id,
                    name: product.name,
                    price: product.price,
                    quantity: quantity,
                    imageUrl: product.imageUrl,
                    temperature: temperature,
                    sugar: sugar,
                    ice: ice,
                    notes: cleanNotes.isEmpty ? nil : cleanNotes,
                    isDeliveryAvailable: product.canDeliver
                )
            )
        }
        showToast("\(product.name) ditambahkan ke keranjang")
        if appliedVoucherCode != nil {
            Task { await recalculateAppliedVoucherSilently() }
        }
    }

    func updateCartQuantity(itemId: String, delta: Int) {
        guard let idx = cartItems.firstIndex(where: { $0.id == itemId }) else { return }
        let next = cartItems[idx].quantity + delta
        if next <= 0 {
            cartItems.remove(at: idx)
        } else {
            cartItems[idx].quantity = next
        }
        if cartItems.isEmpty {
            voucherDiscount = 0
        } else if appliedVoucherCode != nil {
            Task { await recalculateAppliedVoucherSilently() }
        }
    }

    func clearCart() {
        cartItems.removeAll()
        removeVoucher()
    }

    // MARK: - Vouchers

    func loadVouchers() async {
        do {
            let list = try await MitraStoreAPI.shared.fetchVouchers(
                slug: storeSummary.slug,
                token: customerToken,
                phone: customer?.phone ?? customerPhone,
                customerId: customer?.id
            )
            self.vouchers = list
            if let code = appliedVoucherCode, selectedVoucherObject == nil {
                selectedVoucherObject = list.first(where: { $0.code.uppercased() == code.uppercased() })
            }
        } catch {
            // Optional for unauthenticated browsing
        }
    }

    func selectVoucherFromCard(_ voucher: StoreVoucherDTO) async {
        if appliedVoucherCode?.uppercased() == voucher.code.uppercased() {
            showToast("Voucher \(voucher.code) sudah aktif digunakan")
            return
        }

        let minReq = voucher.minOrder ?? 0
        appliedVoucherCode = voucher.code
        selectedVoucherObject = voucher
        voucherInput = voucher.code

        if subtotal <= 0 {
            voucherDiscount = 0
            voucherStatusMessage = "Voucher \(voucher.code) siap dipakai. Pilih menu dulu untuk menerapkan potongan."
            showToast("Voucher \(voucher.code) dipilih. Pilih menu agar potongan aktif")
            return
        }

        if minReq > 0 && subtotal < minReq {
            let missing = max(0, minReq - subtotal)
            voucherDiscount = 0
            voucherStatusMessage = "Tambah \(formatIDR(missing)) lagi untuk mengaktifkan potongan \(voucher.code)."
            showToast("Voucher \(voucher.code) dipilih. Tambah \(formatIDR(missing)) lagi")
            return
        }

        await applyVoucher(code: voucher.code)
    }

    func recalculateAppliedVoucherSilently() async {
        guard let code = appliedVoucherCode, !code.isEmpty else { return }
        guard subtotal > 0 else {
            voucherDiscount = 0
            return
        }
        let minReq = selectedVoucherObject?.minOrder ?? 0
        if minReq > 0 && subtotal < minReq {
            let missing = max(0, minReq - subtotal)
            voucherDiscount = 0
            voucherStatusMessage = "Tambah \(formatIDR(missing)) lagi untuk mengaktifkan \(code)."
            return
        }
        do {
            let res = try await MitraStoreAPI.shared.validateVoucher(
                slug: storeSummary.slug,
                code: code,
                subtotal: subtotal,
                phone: customer?.phone ?? customerPhone
            )
            voucherDiscount = res.discountAmount
            voucherStatusMessage = res.message
        } catch {
            voucherDiscount = 0
        }
    }

    func applyVoucher(code: String) async {
        let trimmed = code.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        do {
            let res = try await MitraStoreAPI.shared.validateVoucher(
                slug: storeSummary.slug,
                code: trimmed,
                subtotal: subtotal,
                phone: customer?.phone ?? customerPhone
            )
            appliedVoucherCode = res.code
            if let matched = vouchers.first(where: { $0.code.uppercased() == res.code.uppercased() }) {
                selectedVoucherObject = matched
            }
            voucherDiscount = res.discountAmount
            voucherStatusMessage = res.message
            showToast(res.message)
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return }
            let msg = MitraErrorSanitizer.friendly(
                error,
                fallback: "Kode voucher tidak ditemukan atau belum memenuhi syarat."
            )
            voucherStatusMessage = msg
            checkoutAlertMessage = msg
        }
    }

    func removeVoucher() {
        appliedVoucherCode = nil
        selectedVoucherObject = nil
        voucherDiscount = 0
        voucherInput = ""
        voucherStatusMessage = nil
    }

    // MARK: - Delivery Helpers

    private func hydrateSavedDeliveryLocation() {
        if let data = UserDefaults.standard.data(forKey: savedLocationKey),
           let decoded = try? JSONDecoder().decode(PickedDeliveryLocation.self, from: data) {
            self.pickedLocation = decoded
            if deliveryAddress.isEmpty {
                self.deliveryAddress = decoded.address
            }
        }
    }

    func applyPickedLocation(_ loc: PickedDeliveryLocation) async {
        self.pickedLocation = loc
        self.deliveryAddress = loc.address
        self.selectedArea = nil
        if let encoded = try? JSONEncoder().encode(loc) {
            UserDefaults.standard.set(encoded, forKey: savedLocationKey)
        }
        showToast("Titik pengantaran dipilih")
        await refreshDeliveryRates()
    }

    func refreshDeliveryRates() async {
        guard isDeliveryAvailable else { return }
        guard pickedLocation != nil || selectedArea != nil else { return }
        isLoadingRates = true
        defer { isLoadingRates = false }
        do {
            let rates = try await MitraStoreAPI.shared.fetchDeliveryRates(
                slug: storeSummary.slug,
                branchId: selectedBranchId ?? storefront?.selectedBranchId,
                areaId: selectedArea?.id,
                postalCode: pickedLocation?.postalCode ?? selectedArea?.postalCode,
                latitude: pickedLocation?.latitude,
                longitude: pickedLocation?.longitude,
                items: cartItems
            )
            deliveryRates = rates
            selectedRate = rates.first
            if rates.isEmpty {
                checkoutAlertMessage = "Belum ada kurir tersedia untuk titik lokasi ini. Coba geser pin sedikit atau pilih area sekitar."
            }
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return }
            deliveryRates = []
            selectedRate = nil
            checkoutAlertMessage = MitraErrorSanitizer.friendly(
                error,
                fallback: "Ongkos kirim belum dapat dihitung saat ini. Coba ubah titik peta atau ulangi sebentar lagi."
            )
        }
    }

    // MARK: - Customer Member Auth & History (Global SSO, Store-Scoped Loyalty)

    private func hydrateCustomerSession() {
        let globalAuth = GlobalCustomerAuthStore.shared
        globalAuth.hydrate(migrateFromSlug: storeSummary.slug)
        self.customerToken = globalAuth.token
        if let profile = globalAuth.profile {
            // Keep identity for checkout fields, reset points to 0 until this store's points sync
            self.customer = CustomerProfileDTO(
                id: profile.id,
                name: profile.name,
                phone: profile.phone,
                email: profile.email,
                points: 0,
                membershipTier: "MEMBER_REGULER",
                totalOrders: nil,
                totalSpent: nil,
                joinedAt: profile.joinedAt
            )
            if customerName.isEmpty { customerName = profile.name }
            if customerPhone.isEmpty { customerPhone = profile.phone }
        }
    }

    func syncCustomerProfileForStore() async {
        guard let token = GlobalCustomerAuthStore.shared.token else {
            self.customer = nil
            self.customerToken = nil
            return
        }
        self.customerToken = token
        self.isSyncingStoreProfile = true
        defer { self.isSyncingStoreProfile = false }
        do {
            let res = try await MitraStoreAPI.shared.fetchCustomerProfile(
                slug: storeSummary.slug,
                token: token
            )
            self.customer = res.customer
            if customerName.isEmpty { customerName = res.customer.name }
            if customerPhone.isEmpty { customerPhone = res.customer.phone }
            if let vouchers = res.vouchers {
                self.vouchers = vouchers
            }
            GlobalCustomerAuthStore.shared.updateProfile(res.customer)
        } catch {
            if case MitraAPIError.server(let code, _) = error, code == 401 {
                logoutCustomer()
            }
        }
    }

    func saveCustomerSession(profile: CustomerProfileDTO, token: String, vouchers: [StoreVoucherDTO]?) {
        self.customer = profile
        self.customerToken = token
        self.customerName = profile.name
        self.customerPhone = profile.phone
        if let vouchers { self.vouchers = vouchers }
        GlobalCustomerAuthStore.shared.save(profile: profile, token: token)
    }

    func logoutCustomer() {
        customer = nil
        customerToken = nil
        activeOrders = []
        pastOrders = []
        GlobalCustomerAuthStore.shared.logout()
        showToast("Keluar dari akun member")
    }

    func loadCustomerOrders() async {
        guard let token = customerToken else { return }
        isLoadingHistory = true
        defer { isLoadingHistory = false }
        do {
            let res = try await MitraStoreAPI.shared.fetchCustomerOrders(
                slug: storeSummary.slug,
                token: token,
                phone: customer?.phone,
                customerId: customer?.id
            )
            self.activeOrders = res.activeOrders
            self.pastOrders = res.pastOrders
        } catch {
            // Silent or handle cleanly
        }
    }

    // MARK: - Checkout & Payment

    func submitOrderAndCharge() async -> Bool {
        if hasMultipleBranches && !branchConfirmed {
            branchPickerPresented = true
            return false
        }
        guard !cartItems.isEmpty else {
            checkoutAlertMessage = "Keranjang masih kosong."
            return false
        }
        let cleanName = customerName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanName.isEmpty else {
            checkoutAlertMessage = "Silakan isi nama pemesan terlebih dahulu."
            return false
        }
        let digitsPhone = customerPhone.filter { $0.isNumber }
        let useDelivery = isDeliveryModeActive
        if useDelivery {
            guard digitsPhone.count >= 8 else {
                checkoutAlertMessage = "Nomor WhatsApp aktif wajib diisi agar kurir bisa menghubungi Anda."
                return false
            }
            guard pickedLocation != nil || selectedArea != nil else {
                checkoutAlertMessage = "Tandai titik lokasi pengantaran di peta terlebih dahulu."
                return false
            }
            guard deliveryAddress.trimmingCharacters(in: .whitespacesAndNewlines).count >= 8 else {
                checkoutAlertMessage = "Isi alamat lengkap pengantaran (minimal 8 karakter)."
                return false
            }
            guard let _ = selectedRate else {
                checkoutAlertMessage = "Pilih layanan kurir pengantaran terlebih dahulu."
                return false
            }
        }

        isSubmittingOrder = true
        defer { isSubmittingOrder = false }

        do {
            let orderItems = cartItems.map { item in
                CreateOrderItemRequest(
                    productId: item.productId,
                    quantity: item.quantity,
                    notes: item.customizationSummary
                )
            }
            let cleanTable = tableNumber.trimmingCharacters(in: .whitespacesAndNewlines)
            let formattedTable: String? = (!useDelivery && !cleanTable.isEmpty)
                ? (cleanTable.lowercased().hasPrefix("meja") ? cleanTable : "Meja \(cleanTable)")
                : nil

            let payload = CreateOrderRequest(
                customerName: cleanName,
                customerPhone: customerPhone.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "-" : customerPhone.trimmingCharacters(in: .whitespacesAndNewlines),
                tableNumber: formattedTable,
                branchId: activeBranch?.id ?? selectedBranchId,
                fulfillmentMethod: useDelivery ? "DELIVERY" : (formattedTable != nil ? "TABLE_SERVICE" : "COUNTER_PICKUP"),
                deliveryAddress: useDelivery ? deliveryAddress.trimmingCharacters(in: .whitespacesAndNewlines) : nil,
                deliveryAreaId: useDelivery ? selectedArea?.id : nil,
                deliveryPostalCode: useDelivery ? (pickedLocation?.postalCode ?? selectedArea?.postalCode) : nil,
                deliveryLatitude: useDelivery ? pickedLocation?.latitude : nil,
                deliveryLongitude: useDelivery ? pickedLocation?.longitude : nil,
                deliveryNote: useDelivery ? deliveryNote.trimmingCharacters(in: .whitespacesAndNewlines) : nil,
                courierCompany: useDelivery ? selectedRate?.courierCode : nil,
                courierType: useDelivery ? selectedRate?.courierServiceCode : nil,
                courierServiceName: useDelivery ? "\(selectedRate?.courierName ?? "") \(selectedRate?.courierServiceName ?? "")".trimmingCharacters(in: .whitespaces) : nil,
                notes: useDelivery
                    ? "Pesan Antar (Delivery) via iOS"
                    : (formattedTable != nil ? "Pesanan \(formattedTable!) via iOS" : "Takeaway (Ambil di Kasir) via iOS"),
                voucherCode: appliedVoucherCode,
                items: orderItems
            )

            let created = try await MitraStoreAPI.shared.createOrder(
                slug: storeSummary.slug,
                payload: payload,
                customerToken: customerToken
            )

            let charge = try await MitraStoreAPI.shared.chargeCorePayment(
                orderId: created.id,
                accessToken: created.accessToken,
                paymentMethod: selectedPaymentMethod,
                customerToken: customerToken
            )

            let summaryText = useDelivery
                ? "Delivery (\(selectedRate?.courierName ?? "Kurir"))"
                : (formattedTable != nil ? "Dine-In · \(formattedTable!)" : "Takeaway (Ambil di Kasir)")

            let itemSnapshots = cartItems.map { item in
                PaymentOrderItemSnapshot(
                    id: item.id,
                    name: item.name,
                    customizationSummary: item.customizationSummary,
                    quantity: item.quantity,
                    lineTotal: item.price * Double(item.quantity)
                )
            }

            self.activePayment = ActivePaymentSession(
                orderId: created.id,
                orderNumber: created.orderNumber,
                accessToken: created.accessToken,
                customerToken: customerToken,
                storeName: storefront?.businessName ?? storeSummary.businessName,
                totalAmount: created.totalAmount,
                subtotal: subtotal,
                discountAmount: effectiveDiscount,
                shippingFee: shippingFee,
                items: itemSnapshots,
                branchName: activeBranch?.displayName,
                customerPhone: customerPhone,
                fulfillmentSummary: summaryText,
                paymentMethod: selectedPaymentMethod,
                chargeData: charge
            )
            return true
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return false }
            checkoutAlertMessage = MitraErrorSanitizer.friendly(
                error,
                fallback: "Pesanan belum dapat diproses saat ini. Silakan periksa kembali pesanan Anda lalu coba lagi."
            )
            return false
        }
    }

    func resumePendingOrderPayment(
        order: CustomerOrderHistoryDTO,
        method: PaymentMethodChoice
    ) async throws -> ActivePaymentSession {
        let charge = try await MitraStoreAPI.shared.chargeCorePayment(
            orderId: order.id,
            accessToken: nil,
            paymentMethod: method,
            customerToken: customerToken
        )

        let fulfillmentUpper = (order.fulfillmentMethod ?? "").uppercased()
        let summaryText: String
        if fulfillmentUpper == "DELIVERY" {
            summaryText = "Delivery (\(order.courierServiceName ?? "Kurir"))"
        } else if let table = order.tableNumber, !table.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            let clean = table.trimmingCharacters(in: .whitespacesAndNewlines)
            summaryText = clean.lowercased().hasPrefix("meja") ? "Dine-In · \(clean)" : "Dine-In · Meja \(clean)"
        } else {
            summaryText = "Takeaway (Ambil di Kasir)"
        }

        let itemSnapshots = order.items.map { item in
            PaymentOrderItemSnapshot(
                id: item.id,
                name: item.productName,
                customizationSummary: "",
                quantity: max(1, Int(item.quantity)),
                lineTotal: item.subtotal
            )
        }
        let itemsSum = order.items.reduce(0.0) { $0 + $1.subtotal }

        return ActivePaymentSession(
            orderId: order.id,
            orderNumber: order.orderNumber,
            accessToken: nil,
            customerToken: customerToken,
            storeName: storefront?.businessName ?? storeSummary.businessName,
            totalAmount: order.totalAmount,
            subtotal: itemsSum > 0 ? itemsSum : order.totalAmount,
            discountAmount: 0,
            shippingFee: max(0, order.totalAmount - itemsSum),
            items: itemSnapshots,
            branchName: activeBranch?.displayName,
            customerPhone: customer?.phone ?? customerPhone,
            fulfillmentSummary: summaryText,
            paymentMethod: method,
            chargeData: charge
        )
    }

    func syncPendingOrderStatus(order: CustomerOrderHistoryDTO) async -> (isPaid: Bool, message: String) {
        do {
            let res = try await MitraStoreAPI.shared.syncOrderPayment(
                orderId: order.id,
                accessToken: nil,
                customerToken: customerToken
            )
            await loadCustomerOrders()
            await syncCustomerProfileForStore()
            if res.isPaid {
                return (true, "Pembayaran untuk \(res.orderNumber) berhasil dikonfirmasi.")
            }
            switch res.paymentStatus.uppercased() {
            case "EXPIRED":
                return (false, "Batas waktu pembayaran telah habis.")
            case "FAILED", "CANCELLED", "DENY":
                return (false, "Pembayaran dibatalkan atau gagal.")
            default:
                return (false, "Pembayaran masih menunggu konfirmasi.")
            }
        } catch {
            if MitraErrorSanitizer.isCancellation(error) {
                return (false, "")
            }
            return (
                false,
                MitraErrorSanitizer.friendly(
                    error,
                    fallback: "Status pembayaran belum dapat diperiksa saat ini."
                )
            )
        }
    }

    func markPaymentCompleted(session: ActivePaymentSession) {
        activePayment = nil
        clearCart()
        completedReceipt = CompletedOrderReceipt(
            orderNumber: session.orderNumber,
            branchName: session.branchName,
            totalAmount: session.totalAmount,
            customerPhone: session.customerPhone,
            fulfillmentSummary: session.fulfillmentSummary
        )
        Task {
            await loadCustomerOrders()
            await syncCustomerProfileForStore()
        }
    }

    // MARK: - Cross-Platform Split Bill

    func submitOrderAsSplitBill(
        mode: String,
        participants: Int,
        itemAssignments: [String: Int]
    ) async -> Bool {
        if hasMultipleBranches && !branchConfirmed {
            branchPickerPresented = true
            return false
        }
        guard !cartItems.isEmpty else {
            checkoutAlertMessage = "Keranjang masih kosong."
            return false
        }
        let cleanName = customerName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanName.isEmpty else {
            checkoutAlertMessage = "Silakan isi nama pemesan terlebih dahulu."
            return false
        }
        let digitsPhone = customerPhone.filter { $0.isNumber }
        let useDelivery = isDeliveryModeActive
        if useDelivery {
            guard digitsPhone.count >= 8 else {
                checkoutAlertMessage = "Nomor WhatsApp aktif wajib diisi agar kurir bisa menghubungi Anda."
                return false
            }
            guard pickedLocation != nil || selectedArea != nil else {
                checkoutAlertMessage = "Tandai titik lokasi pengantaran di peta terlebih dahulu."
                return false
            }
            guard deliveryAddress.trimmingCharacters(in: .whitespacesAndNewlines).count >= 8 else {
                checkoutAlertMessage = "Isi alamat lengkap pengantaran (minimal 8 karakter)."
                return false
            }
            guard let _ = selectedRate else {
                checkoutAlertMessage = "Pilih layanan kurir pengantaran terlebih dahulu."
                return false
            }
        }

        let cleanCount = max(2, min(8, participants))
        if mode == "BY_ITEM" {
            let distinctOwners = Set(cartItems.map { max(1, min(cleanCount, itemAssignments[$0.id] ?? 1)) })
            guard distinctOwners.count >= 2 else {
                checkoutAlertMessage = "Untuk bagi per item, tugaskan menu minimal ke 2 orang berbeda."
                return false
            }
        }

        isSubmittingOrder = true
        defer { isSubmittingOrder = false }

        do {
            let orderItems = cartItems.map { item in
                CreateOrderItemRequest(
                    productId: item.productId,
                    quantity: item.quantity,
                    notes: item.customizationSummary
                )
            }
            let cleanTable = tableNumber.trimmingCharacters(in: .whitespacesAndNewlines)
            let formattedTable: String? = (!useDelivery && !cleanTable.isEmpty)
                ? (cleanTable.lowercased().hasPrefix("meja") ? cleanTable : "Meja \(cleanTable)")
                : nil

            let payload = CreateOrderRequest(
                customerName: cleanName,
                customerPhone: customerPhone.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "-" : customerPhone.trimmingCharacters(in: .whitespacesAndNewlines),
                tableNumber: formattedTable,
                branchId: activeBranch?.id ?? selectedBranchId,
                fulfillmentMethod: useDelivery ? "DELIVERY" : (formattedTable != nil ? "TABLE_SERVICE" : "COUNTER_PICKUP"),
                deliveryAddress: useDelivery ? deliveryAddress.trimmingCharacters(in: .whitespacesAndNewlines) : nil,
                deliveryAreaId: useDelivery ? selectedArea?.id : nil,
                deliveryPostalCode: useDelivery ? (pickedLocation?.postalCode ?? selectedArea?.postalCode) : nil,
                deliveryLatitude: useDelivery ? pickedLocation?.latitude : nil,
                deliveryLongitude: useDelivery ? pickedLocation?.longitude : nil,
                deliveryNote: useDelivery ? deliveryNote.trimmingCharacters(in: .whitespacesAndNewlines) : nil,
                courierCompany: useDelivery ? selectedRate?.courierCode : nil,
                courierType: useDelivery ? selectedRate?.courierServiceCode : nil,
                courierServiceName: useDelivery ? "\(selectedRate?.courierName ?? "") \(selectedRate?.courierServiceName ?? "")".trimmingCharacters(in: .whitespaces) : nil,
                notes: useDelivery
                    ? "Pesan Antar Split Bill via iOS"
                    : (formattedTable != nil ? "Pesanan Split Bill \(formattedTable!) via iOS" : "Takeaway Split Bill via iOS"),
                voucherCode: appliedVoucherCode,
                items: orderItems
            )

            let created = try await MitraStoreAPI.shared.createOrder(
                slug: storeSummary.slug,
                payload: payload,
                customerToken: customerToken
            )

            let splitRequest: CreateSplitBillRequest
            if mode == "BY_ITEM" {
                // Group cart items by person index (1...cleanCount)
                var buckets: [Int: [CartLineItem]] = [:]
                for item in cartItems {
                    let owner = max(1, min(cleanCount, itemAssignments[item.id] ?? 1))
                    buckets[owner, default: []].append(item)
                }
                let activeOwners = buckets.keys.sorted()
                guard activeOwners.count >= 2 else {
                    checkoutAlertMessage = "Untuk bagi per item, tugaskan menu minimal ke 2 orang berbeda."
                    return false
                }

                let rawSum = cartItems.reduce(0.0) { $0 + $1.subtotal }
                let targetTotal = created.totalAmount
                let ratio = rawSum > 0 ? (targetTotal / rawSum) : 1.0

                var running = 0.0
                var shareInputs: [SplitBillShareInput] = []
                for (offset, ownerIdx) in activeOwners.enumerated() {
                    let ownerItems = buckets[ownerIdx] ?? []
                    let ownerRaw = ownerItems.reduce(0.0) { $0 + $1.subtotal }
                    let isLast = offset == activeOwners.count - 1
                    let amount = isLast ? max(1000, (targetTotal - running).rounded()) : max(1000, (ownerRaw * ratio).rounded())
                    running += amount

                    let label = ownerIdx == 1 ? "Bagian 1 (\(cleanName))" : "Bagian \(ownerIdx)"
                    let mappedItems = ownerItems.map { it in
                        SplitBillShareItemDTO(name: it.name, quantity: Double(it.quantity), subtotal: it.subtotal)
                    }
                    shareInputs.append(SplitBillShareInput(label: label, amount: amount, items: mappedItems))
                }

                splitRequest = CreateSplitBillRequest(
                    accessToken: created.accessToken,
                    mode: "BY_ITEM",
                    participants: shareInputs.count,
                    participantNames: nil,
                    shares: shareInputs
                )
            } else {
                splitRequest = CreateSplitBillRequest(
                    accessToken: created.accessToken,
                    mode: "EQUAL",
                    participants: cleanCount,
                    participantNames: [cleanName],
                    shares: nil
                )
            }

            let room = try await MitraStoreAPI.shared.createOrderSplitBill(
                orderId: created.id,
                payload: splitRequest,
                customerToken: customerToken
            )
            clearCart()
            self.activeSplitRoom = room
            Task { await loadCustomerOrders() }
            return true
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return false }
            checkoutAlertMessage = MitraErrorSanitizer.friendly(
                error,
                fallback: "Ruang Split Bill belum dapat dibuat saat ini. Periksa kembali pesanan lalu coba lagi."
            )
            return false
        }
    }

    func openSplitBillRoom(code: String) async -> Bool {
        let clean = code.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        guard !clean.isEmpty else {
            checkoutAlertMessage = "Masukkan kode Split Bill terlebih dahulu."
            return false
        }
        isLoadingSplitRoom = true
        defer { isLoadingSplitRoom = false }
        do {
            let room = try await MitraStoreAPI.shared.fetchSplitBillRoom(splitCode: clean)
            self.activeSplitRoom = room
            return true
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return false }
            checkoutAlertMessage = MitraErrorSanitizer.friendly(
                error,
                fallback: "Kode Split Bill tidak ditemukan. Pastikan kode sudah benar."
            )
            return false
        }
    }
}
