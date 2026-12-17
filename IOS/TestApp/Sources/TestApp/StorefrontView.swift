import CoreImage.CIFilterBuiltins
import CoreLocation
import SwiftUI
import UIKit

// MARK: - Main Storefront Screen

private enum StorefrontTab: String, CaseIterable {
    case menu
    case vouchers
}

struct StorefrontView: View {
    @StateObject private var session: StoreSessionViewModel

    @State private var activeTab: StorefrontTab = .menu
    @State private var customizingProduct: StoreProductDTO?
    @State private var cartSheetPresented = false
    @State private var accountSheetPresented = false
    @State private var qrScannerPresented = false
    @State private var joinSplitPresented = false

    init(store: StoreDirectoryItem, initialTableNumber: String? = nil, initialBranchId: String? = nil) {
        _session = StateObject(
            wrappedValue: StoreSessionViewModel(
                store: store,
                initialTableNumber: initialTableNumber,
                initialBranchId: initialBranchId
            )
        )
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            Group {
                if session.isLoadingStore && session.storefront == nil {
                    StorefrontSkeletonView()
                } else if let error = session.storeError, session.storefront == nil {
                    ContentUnavailableView {
                        Label("Menu Tidak Tersedia", systemImage: "cup.and.saucer")
                    } description: {
                        Text(error)
                    } actions: {
                        Button("Coba Lagi") {
                            Task { await session.loadStorefront() }
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(session.accentColor)
                    }
                } else {
                    storeScrollContent
                }
            }

            if session.totalCartCount > 0 {
                floatingCartBar
            }

            if let toast = session.toastMessage {
                Text(toast)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(Color.black.opacity(0.85))
                    .clipShape(Capsule())
                    .padding(.bottom, session.totalCartCount > 0 ? 84 : 24)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.easeInOut(duration: 0.2), value: session.toastMessage)
        .navigationTitle(session.storefront?.businessName ?? session.storeSummary.businessName)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button {
                    joinSplitPresented = true
                } label: {
                    Image(systemName: "person.2.fill")
                        .foregroundStyle(session.accentColor)
                }
                .accessibilityLabel("Gabung Split Bill")

                Button {
                    qrScannerPresented = true
                } label: {
                    Image(systemName: "qrcode.viewfinder")
                        .foregroundStyle(session.isTableOrder ? session.accentColor : .primary)
                }
                .accessibilityLabel("Scan QR Meja")

                Button {
                    accountSheetPresented = true
                } label: {
                    if let cust = session.customer {
                        HStack(spacing: 4) {
                            Image(systemName: "person.crop.circle.fill")
                            Text("\(cust.points)p")
                                .font(.caption2.weight(.bold))
                        }
                        .foregroundStyle(session.accentColor)
                    } else {
                        Image(systemName: "person.circle")
                    }
                }
                .accessibilityLabel("Akun Member & Riwayat")

                ShareLink(item: session.storeSummary.shareURL) {
                    Image(systemName: "square.and.arrow.up")
                }
            }
        }
        .sheet(isPresented: $session.branchPickerPresented) {
            BranchPickerSheet(session: session)
                .interactiveDismissDisabled(!session.branchConfirmed)
                .presentationDetents([.medium, .large])
        }
        .sheet(item: $customizingProduct) { product in
            ProductCustomizeSheet(product: product, accentColor: session.accentColor) { qty, temp, sugar, ice, notes in
                session.addToCart(
                    product: product,
                    quantity: qty,
                    temperature: temp,
                    sugar: sugar,
                    ice: ice,
                    notes: notes
                )
            }
            .presentationDetents([.medium, .large])
        }
        .sheet(isPresented: $cartSheetPresented) {
            CartCheckoutSheet(session: session)
        }
        .sheet(isPresented: $qrScannerPresented) {
            QRScannerSheet(accentColor: session.accentColor) { parsed in
                Task { await session.applyScannedTableQR(parsed) }
            }
        }
        .sheet(isPresented: $joinSplitPresented) {
            JoinSplitBillSheet(accentColor: session.accentColor) { room in
                session.activeSplitRoom = room
            }
        }
        .sheet(item: $session.activeSplitRoom) { splitRoom in
            SplitBillRoomSheet(
                initialRoom: splitRoom,
                defaultPayerName: session.customer?.name ?? (session.customerName.isEmpty ? nil : session.customerName),
                onRoomUpdated: { updated in
                    if updated.allPaid {
                        Task {
                            await session.loadCustomerOrders()
                            await session.syncCustomerProfileForStore()
                        }
                    }
                }
            )
        }
        .sheet(item: $session.activePayment) { paySession in
            CorePaymentSheet(
                payment: paySession,
                accentColor: session.accentColor,
                onPaid: {
                    session.markPaymentCompleted(session: paySession)
                }
            )
            .interactiveDismissDisabled()
        }
        .sheet(item: $session.completedReceipt) { receipt in
            OrderSuccessSheet(receipt: receipt, accentColor: session.accentColor)
        }
        .sheet(isPresented: $accountSheetPresented) {
            CustomerAccountSheet(session: session)
        }
        .alert(
            "Perhatian",
            isPresented: Binding(
                get: { session.checkoutAlertMessage != nil },
                set: { if !$0 { session.checkoutAlertMessage = nil } }
            )
        ) {
            Button("OK", role: .cancel) { session.checkoutAlertMessage = nil }
        } message: {
            Text(session.checkoutAlertMessage ?? "")
        }
        .task {
            if session.storefront == nil {
                await session.loadStorefront()
            }
        }
    }

    private var storeScrollContent: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 14) {
                storeHeaderCard

                storeTabSwitcher

                if activeTab == .vouchers {
                    VoucherKamuContent(
                        session: session,
                        onVoucherSelected: { _ in
                            if session.cartItems.isEmpty {
                                withAnimation(.easeInOut(duration: 0.2)) {
                                    activeTab = .menu
                                }
                            }
                        },
                        onBackToMenu: {
                            withAnimation(.easeInOut(duration: 0.2)) {
                                activeTab = .menu
                            }
                        }
                    )
                    .padding(.horizontal)
                } else {
                    if let bannerURL = session.storefront?.resolvedBannerURL {
                        AsyncImage(url: bannerURL) { phase in
                            switch phase {
                            case .empty:
                                SkeletonBox(height: 155, cornerRadius: 16)
                            case .success(let image):
                                image
                                    .resizable()
                                    .scaledToFit()
                                    .frame(maxWidth: .infinity)
                                    .background(Color(.secondarySystemBackground))
                                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                                            .stroke(Color.secondary.opacity(0.15), lineWidth: 1)
                                    )
                            default:
                                EmptyView()
                            }
                        }
                        .padding(.horizontal)
                    }

                    if session.isDeliveryAvailable && !session.isTableOrder {
                        Picker("Metode Pesanan", selection: $session.deliveryModeEnabled) {
                            Text("Takeaway").tag(false)
                            Text("Pesan Antar (Delivery)").tag(true)
                        }
                        .pickerStyle(.segmented)
                        .padding(.horizontal)
                    }

                    // Search Bar
                    HStack(spacing: 8) {
                        Image(systemName: "magnifyingglass")
                            .foregroundStyle(.secondary)
                        TextField("Cari menu", text: $session.searchQuery)
                            .textInputAutocapitalization(.never)
                        if !session.searchQuery.isEmpty {
                            Button {
                                session.searchQuery = ""
                            } label: {
                                Image(systemName: "xmark.circle.fill")
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 9)
                    .background(Color(.secondarySystemBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .padding(.horizontal)

                    // Category Chips
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(session.categories, id: \.self) { cat in
                                let selected = session.selectedCategory == cat
                                Button {
                                    session.selectedCategory = cat
                                } label: {
                                    Text(cat == "ALL" ? "Semua Menu" : cat.capitalized)
                                        .font(.caption.weight(.bold))
                                        .padding(.horizontal, 14)
                                        .padding(.vertical, 8)
                                        .background(selected ? session.accentColor : Color(.secondarySystemFill))
                                        .foregroundStyle(selected ? .white : .primary)
                                        .clipShape(Capsule())
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal)
                    }

                    // Products List
                    if session.filteredProducts.isEmpty {
                        VStack(spacing: 8) {
                            Image(systemName: "cup.and.saucer")
                                .font(.largeTitle)
                                .foregroundStyle(.secondary)
                            Text("Menu tidak ditemukan")
                                .font(.subheadline.weight(.semibold))
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 40)
                    } else {
                        LazyVStack(spacing: 10) {
                            ForEach(session.filteredProducts) { product in
                                ProductMenuRow(
                                    product: product,
                                    accentColor: session.accentColor,
                                    onAdd: { customizingProduct = product }
                                )
                            }
                        }
                        .padding(.horizontal)
                    }
                }
            }
            .padding(.top, 10)
            .padding(.bottom, session.totalCartCount > 0 ? 100 : 28)
        }
        .refreshable {
            await session.loadStorefront()
        }
    }

    private var storeTabSwitcher: some View {
        HStack(spacing: 8) {
            Button {
                withAnimation(.easeInOut(duration: 0.2)) {
                    activeTab = .menu
                }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "cup.and.saucer.fill")
                        .font(.caption.weight(.bold))
                    Text("Menu")
                        .font(.subheadline.weight(.bold))
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
                .background(activeTab == .menu ? session.accentColor : Color.clear)
                .foregroundStyle(activeTab == .menu ? .white : .primary)
                .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
            }
            .buttonStyle(.plain)

            Button {
                withAnimation(.easeInOut(duration: 0.2)) {
                    activeTab = .vouchers
                }
                Task { await session.loadVouchers() }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "ticket.fill")
                        .font(.caption.weight(.bold))
                    Text("Voucher Kamu")
                        .font(.subheadline.weight(.bold))
                    if !session.vouchers.isEmpty {
                        Text("\(session.vouchers.count)")
                            .font(.caption2.monospacedDigit().weight(.bold))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(activeTab == .vouchers ? Color.white.opacity(0.24) : session.accentColor.opacity(0.16))
                            .foregroundStyle(activeTab == .vouchers ? .white : session.accentColor)
                            .clipShape(Capsule())
                    }
                    if session.appliedVoucherCode != nil {
                        Circle()
                            .fill(activeTab == .vouchers ? Color.white : Color.green)
                            .frame(width: 7, height: 7)
                    }
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
                .background(activeTab == .vouchers ? session.accentColor : Color.clear)
                .foregroundStyle(activeTab == .vouchers ? .white : .primary)
                .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
            }
            .buttonStyle(.plain)
        }
        .padding(4)
        .background(Color(.secondarySystemBackground))
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .padding(.horizontal)
    }

    private var storeHeaderCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                if let logoURL = session.storefront?.resolvedLogoURL ?? session.storeSummary.resolvedLogoURL {
                    AsyncImage(url: logoURL) { phase in
                        switch phase {
                        case .empty:
                            SkeletonBox(width: 54, height: 54, cornerRadius: 14)
                        case .success(let image):
                            image.resizable().scaledToFill()
                        default:
                            monogramLogo
                        }
                    }
                    .frame(width: 54, height: 54)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                } else {
                    monogramLogo
                        .frame(width: 54, height: 54)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                VStack(alignment: .leading, spacing: 4) {
                    Text(session.storefront?.businessName ?? session.storeSummary.businessName)
                        .font(.headline.weight(.bold))
                    if let hours = session.storefront?.openingHours, !hours.isEmpty {
                        Label(hours, systemImage: "clock")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    if let desc = session.storefront?.description, !desc.isEmpty {
                        Text(desc)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(2)
                    }
                }
                Spacer()
            }

            if session.isTableOrder {
                HStack(spacing: 10) {
                    Image(systemName: "qrcode.viewfinder")
                        .foregroundStyle(session.accentColor)
                    VStack(alignment: .leading, spacing: 1) {
                        Text("PESANAN MEJA (DINE-IN)")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(.secondary)
                        Text(session.tableNumber)
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(.primary)
                    }
                    Spacer()
                    Button("Scan Ulang") {
                        qrScannerPresented = true
                    }
                    .font(.caption.weight(.bold))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(session.accentColor.opacity(0.14))
                    .foregroundStyle(session.accentColor)
                    .clipShape(Capsule())
                }
                .padding(10)
                .background(session.accentColor.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }

            if session.hasMultipleBranches, let branch = session.activeBranch {
                Button {
                    session.branchPickerPresented = true
                } label: {
                    HStack {
                        Image(systemName: "mappin.and.ellipse")
                            .foregroundStyle(session.accentColor)
                        VStack(alignment: .leading, spacing: 1) {
                            Text("OUTLET PESANAN")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(.secondary)
                            Text(branch.displayName)
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(.primary)
                        }
                        Spacer()
                        Text("Ganti")
                            .font(.caption.weight(.bold))
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background(session.accentColor.opacity(0.14))
                            .foregroundStyle(session.accentColor)
                            .clipShape(Capsule())
                    }
                    .padding(10)
                    .background(Color(.secondarySystemBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal)
    }

    private var monogramLogo: some View {
        ZStack {
            session.accentColor
            Text(session.storeSummary.initialLetter)
                .font(.title2.weight(.bold))
                .foregroundStyle(.white)
        }
    }

    private var floatingCartBar: some View {
        Button {
            cartSheetPresented = true
        } label: {
            HStack {
                HStack(spacing: 8) {
                    Text("\(session.totalCartCount)")
                        .font(.caption.weight(.bold))
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(Color.white.opacity(0.22))
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                    Text("Lihat Keranjang")
                        .font(.subheadline.weight(.bold))
                }
                Spacer()
                Text(formatIDR(session.grandTotal))
                    .font(.subheadline.monospacedDigit().weight(.bold))
            }
            .foregroundStyle(.white)
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .background(session.accentColor)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .shadow(color: .black.opacity(0.2), radius: 8, y: 4)
        }
        .padding(.horizontal)
        .padding(.bottom, 12)
    }
}

// MARK: - Product Row

private struct ProductMenuRow: View {
    let product: StoreProductDTO
    let accentColor: Color
    let onAdd: () -> Void

    var body: some View {
        Button(action: onAdd) {
            HStack(spacing: 12) {
                Group {
                    if let url = product.resolvedImageURL {
                        AsyncImage(url: url) { phase in
                            switch phase {
                            case .empty:
                                SkeletonBox(width: 72, height: 72, cornerRadius: 12)
                            case .success(let image):
                                image.resizable().scaledToFill()
                            default:
                                placeholderThumb
                            }
                        }
                    } else {
                        placeholderThumb
                    }
                }
                .frame(width: 72, height: 72)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

                VStack(alignment: .leading, spacing: 4) {
                    Text(product.name)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.primary)
                        .lineLimit(2)

                    if let desc = product.description, !desc.isEmpty {
                        Text(desc)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }

                    HStack {
                        Text(formatIDR(product.price))
                            .font(.subheadline.monospacedDigit().weight(.bold))
                            .foregroundStyle(product.inStock ? accentColor : .secondary)

                        Spacer()

                        if product.inStock {
                            Label("Tambah", systemImage: "plus")
                                .font(.caption.weight(.bold))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 6)
                                .background(accentColor.opacity(0.14))
                                .foregroundStyle(accentColor)
                                .clipShape(Capsule())
                        } else {
                            Text("Habis")
                                .font(.caption2.weight(.bold))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(Color.secondary.opacity(0.18))
                                .foregroundStyle(.secondary)
                                .clipShape(Capsule())
                        }
                    }
                }
            }
            .padding(10)
            .background(Color(.secondarySystemGroupedBackground))
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(Color.secondary.opacity(0.15), lineWidth: 1)
            )
            .opacity(product.inStock ? 1 : 0.6)
        }
        .buttonStyle(.plain)
        .disabled(!product.inStock)
    }

    private var placeholderThumb: some View {
        ZStack {
            Color(.tertiarySystemFill)
            Image(systemName: "cup.and.saucer.fill")
                .font(.title3)
                .foregroundStyle(.secondary)
        }
    }
}

// MARK: - Mandatory Branch Picker Sheet

private struct BranchPickerSheet: View {
    @ObservedObject var session: StoreSessionViewModel

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(session.branches) { branch in
                        let isCurrent = session.branchConfirmed && session.activeBranch?.id == branch.id
                        Button {
                            Task { await session.selectBranch(branch) }
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: isCurrent ? "checkmark.circle.fill" : "building.2.fill")
                                    .foregroundStyle(isCurrent ? session.accentColor : .secondary)
                                    .font(.title3)
                                VStack(alignment: .leading, spacing: 3) {
                                    HStack(spacing: 6) {
                                        Text(branch.displayName)
                                            .font(.headline)
                                            .foregroundStyle(.primary)
                                    }
                                    Text(branch.address ?? "Outlet aktif")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Text("Pilih")
                                    .font(.caption.weight(.bold))
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 5)
                                    .background(session.accentColor)
                                    .foregroundStyle(.white)
                                    .clipShape(Capsule())
                            }
                            .padding(.vertical, 4)
                        }
                        .buttonStyle(.plain)
                    }
                } header: {
                    Text("Pilih lokasi outlet tujuan agar pesanan dan stok menu tepat.")
                } footer: {
                    Text("Tip: Jika sedang berada di kedai, cukup scan QR di meja cabang untuk otomatis terhubung ke outlet tersebut.")
                }
            }
            .navigationTitle("Pilih Cabang / Outlet")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if session.branchConfirmed {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("Tutup") {
                            session.branchPickerPresented = false
                        }
                    }
                }
            }
        }
    }
}

// MARK: - Product Customize Sheet

private struct ProductCustomizeSheet: View {
    let product: StoreProductDTO
    let accentColor: Color
    let onConfirm: (Int, String?, String?, String?, String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var quantity = 1
    @State private var temperature = "Dingin"
    @State private var sugar = "Normal (100%)"
    @State private var ice = "Normal Ice"
    @State private var notes = ""

    private let sugarOptions = ["Normal (100%)", "Less (50%)", "No Sugar"]
    private let iceOptions = ["Normal Ice", "Less Ice", "Extra Ice"]

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 12) {
                        if let url = product.resolvedImageURL {
                            AsyncImage(url: url) { phase in
                                if case .success(let image) = phase {
                                    image.resizable().scaledToFill()
                                } else {
                                    Color(.tertiarySystemFill)
                                }
                            }
                            .frame(width: 58, height: 58)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                        }
                        VStack(alignment: .leading, spacing: 3) {
                            Text(product.name)
                                .font(.headline)
                            Text(formatIDR(product.price))
                                .font(.subheadline.monospacedDigit().weight(.bold))
                                .foregroundStyle(accentColor)
                        }
                    }
                }

                if product.isDrink {
                    Section("Penyajian") {
                        Picker("Suhu", selection: $temperature) {
                            Text("Dingin").tag("Dingin")
                            Text("Panas").tag("Panas")
                        }
                        .pickerStyle(.segmented)

                        Picker("Tingkat Gula", selection: $sugar) {
                            ForEach(sugarOptions, id: \.self) { opt in
                                Text(opt).tag(opt)
                            }
                        }

                        if temperature == "Dingin" {
                            Picker("Es Batu", selection: $ice) {
                                ForEach(iceOptions, id: \.self) { opt in
                                    Text(opt).tag(opt)
                                }
                            }
                        }
                    }
                }

                Section("Catatan Tambahan") {
                    TextField("Contoh: sedikit manis, pisah es...", text: $notes)
                }

                Section("Jumlah Pesanan") {
                    Stepper(value: $quantity, in: 1...50) {
                        Text("\(quantity) \(product.unit ?? "porsi")")
                            .font(.headline.monospacedDigit())
                    }
                }
            }
            .navigationTitle("Atur Pesanan")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Batal") { dismiss() }
                }
            }
            .safeAreaInset(edge: .bottom) {
                Button {
                    onConfirm(
                        quantity,
                        product.isDrink ? temperature : nil,
                        product.isDrink ? sugar : nil,
                        (product.isDrink && temperature == "Dingin") ? ice : nil,
                        notes
                    )
                    dismiss()
                } label: {
                    HStack {
                        Text("Tambah ke Keranjang")
                        Spacer()
                        Text(formatIDR(product.price * Double(quantity)))
                            .monospacedDigit()
                    }
                    .font(.headline)
                    .foregroundStyle(.white)
                    .padding()
                    .background(accentColor)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .padding(.horizontal)
                    .padding(.vertical, 8)
                }
                .background(.ultraThinMaterial)
            }
        }
    }
}

// MARK: - Cart & Checkout Sheet

private struct CartCheckoutSheet: View {
    @ObservedObject var session: StoreSessionViewModel
    @Environment(\.dismiss) private var dismiss
    @State private var qrScannerPresented = false
    @State private var mapPickerPresented = false
    @State private var waLoginSheetPresented = false
    @State private var voucherSheetPresented = false
    @State private var splitEnabled = false
    @State private var splitMode = "EQUAL"
    @State private var splitCount = 2
    @State private var itemAssignments: [String: Int] = [:]

    var body: some View {
        NavigationStack {
            Form {
                if session.hasMultipleBranches, let branch = session.activeBranch {
                    Section("Outlet Tujuan") {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(branch.displayName)
                                    .font(.headline)
                                if let addr = branch.address, !addr.isEmpty {
                                    Text(addr)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Spacer()
                            Button("Ganti") {
                                dismiss()
                                session.branchPickerPresented = true
                            }
                            .font(.caption.weight(.bold))
                        }
                    }
                }

                Section("Item Pesanan (\(session.totalCartCount))") {
                    ForEach(session.cartItems) { item in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.name)
                                    .font(.subheadline.weight(.bold))
                                if let custom = item.customizationSummary {
                                    Text(custom)
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                                Text(formatIDR(item.price))
                                    .font(.caption.monospacedDigit().weight(.semibold))
                                    .foregroundStyle(session.accentColor)
                            }
                            Spacer()
                            HStack(spacing: 10) {
                                Button {
                                    session.updateCartQuantity(itemId: item.id, delta: -1)
                                } label: {
                                    Image(systemName: "minus.circle")
                                }
                                Text("\(item.quantity)")
                                    .font(.subheadline.monospacedDigit().weight(.bold))
                                Button {
                                    session.updateCartQuantity(itemId: item.id, delta: 1)
                                } label: {
                                    Image(systemName: "plus.circle")
                                }
                            }
                            .buttonStyle(.borderless)
                        }
                    }
                }

                Section("Voucher Kamu") {
                    if let code = session.appliedVoucherCode {
                        HStack(spacing: 10) {
                            Image(systemName: "ticket.fill")
                                .font(.title3)
                                .foregroundStyle(.green)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Voucher: \(code)")
                                    .font(.subheadline.weight(.bold))
                                if session.effectiveDiscount > 0 {
                                    Text("Hemat \(formatIDR(session.effectiveDiscount))")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(.green)
                                } else if let note = session.voucherStatusMessage, !note.isEmpty {
                                    Text(note)
                                        .font(.caption2)
                                        .foregroundStyle(.orange)
                                }
                            }
                            Spacer()
                            Button("Ganti") {
                                voucherSheetPresented = true
                            }
                            .font(.caption.weight(.bold))
                            .foregroundStyle(session.accentColor)
                            Button("Hapus", role: .destructive) {
                                session.removeVoucher()
                            }
                            .font(.caption.weight(.bold))
                        }
                    } else {
                        Button {
                            voucherSheetPresented = true
                        } label: {
                            HStack(spacing: 12) {
                                ZStack {
                                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                                        .fill(session.accentColor.opacity(0.14))
                                        .frame(width: 38, height: 38)
                                    Image(systemName: "ticket.fill")
                                        .foregroundStyle(session.accentColor)
                                }
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Pilih dari Voucher Kamu")
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(.primary)
                                    Text(
                                        session.vouchers.isEmpty
                                            ? "Masukkan kode promo atau cek voucher toko"
                                            : "\(session.vouchers.count) voucher tersedia · ketuk untuk langsung pakai"
                                    )
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Image(systemName: "chevron.right")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(.secondary)
                            }
                            .padding(.vertical, 2)
                        }
                        .buttonStyle(.plain)
                    }
                }

                // Order Fulfillment: Dine-In (QR Meja), Takeaway, or Delivery (MapKit)
                if session.isTableOrder {
                    Section("Metode Pesanan") {
                        HStack(spacing: 12) {
                            Image(systemName: "qrcode.viewfinder")
                                .font(.title3)
                                .foregroundStyle(session.accentColor)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Dine-In · \(session.tableNumber)")
                                    .font(.headline)
                                Text("Pesanan diantar langsung ke meja Anda")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Button("Scan Ulang") {
                                qrScannerPresented = true
                            }
                            .font(.caption.weight(.bold))
                        }
                        Button("Ganti ke Takeaway", role: .cancel) {
                            session.clearScannedTable()
                        }
                        .font(.caption)
                    }
                } else if session.isDeliveryAvailable {
                    Section("Metode Pesanan") {
                        Picker("Metode", selection: $session.deliveryModeEnabled) {
                            Text("Takeaway").tag(false)
                            Text("Delivery").tag(true)
                        }
                        .pickerStyle(.segmented)
                        .onChange(of: session.deliveryModeEnabled) { _, isDelivery in
                            if isDelivery && session.pickedLocation != nil && session.deliveryRates.isEmpty {
                                Task { await session.refreshDeliveryRates() }
                            }
                        }

                        if session.deliveryModeEnabled {
                            Button {
                                mapPickerPresented = true
                            } label: {
                                HStack(spacing: 12) {
                                    ZStack {
                                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                                            .fill(session.accentColor.opacity(0.14))
                                            .frame(width: 40, height: 40)
                                        Image(systemName: session.pickedLocation != nil ? "mappin.and.ellipse" : "map.fill")
                                            .font(.title3)
                                            .foregroundStyle(session.accentColor)
                                    }
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(session.pickedLocation?.areaLabel ?? "Pilih Lokasi di Peta")
                                            .font(.subheadline.weight(.bold))
                                            .foregroundStyle(.primary)
                                            .lineLimit(1)
                                        Text(
                                            session.pickedLocation != nil
                                                ? "Ketuk untuk ubah titik pin lokasi"
                                                : "Tandai titik pengantaran pakai GPS atau geser peta"
                                        )
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(2)
                                    }
                                    Spacer()
                                    Text(session.pickedLocation != nil ? "Ubah" : "Peta")
                                        .font(.caption.weight(.bold))
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 5)
                                        .background(session.accentColor)
                                        .foregroundStyle(.white)
                                        .clipShape(Capsule())
                                }
                                .padding(.vertical, 4)
                            }
                            .buttonStyle(.plain)

                            TextField("Alamat detail (no. rumah / gedung) *", text: $session.deliveryAddress)
                            TextField("Patokan / catatan untuk kurir", text: $session.deliveryNote)

                            if session.isLoadingRates {
                                DeliveryRatesSkeletonView()
                            } else if !session.deliveryRates.isEmpty {
                                ForEach(session.deliveryRates.prefix(6)) { rate in
                                    let picked = session.selectedRate?.id == rate.id
                                    Button {
                                        session.selectedRate = rate
                                    } label: {
                                        HStack(spacing: 10) {
                                            Image(systemName: picked ? "checkmark.circle.fill" : "circle")
                                                .foregroundStyle(picked ? session.accentColor : .secondary)
                                            CourierLogoBadge(
                                                courierCode: rate.courierCode,
                                                courierName: rate.courierName
                                            )
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text("\(rate.courierName) · \(rate.courierServiceName)")
                                                    .font(.caption.weight(.bold))
                                                    .foregroundStyle(.primary)
                                                if let dur = rate.duration {
                                                    Text("Estimasi: \(dur)")
                                                        .font(.caption2)
                                                        .foregroundStyle(.secondary)
                                                }
                                            }
                                            Spacer()
                                            Text(formatIDR(rate.price))
                                                .font(.caption.monospacedDigit().weight(.bold))
                                        }
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        } else {
                            HStack(spacing: 10) {
                                Image(systemName: "bag.fill")
                                    .foregroundStyle(session.accentColor)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Takeaway (Ambil Sendiri)")
                                        .font(.subheadline.weight(.bold))
                                    Text("Ambil langsung di outlet saat pesanan selesai disiapkan.")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            .padding(.vertical, 2)
                        }

                        Button {
                            qrScannerPresented = true
                        } label: {
                            Label("Sedang di kedai? Scan QR Meja", systemImage: "qrcode.viewfinder")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(session.accentColor)
                        }
                    }
                } else {
                    Section("Metode Pesanan") {
                        HStack(spacing: 10) {
                            Image(systemName: "bag.fill")
                                .font(.title3)
                                .foregroundStyle(session.accentColor)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Takeaway (Ambil Sendiri)")
                                    .font(.subheadline.weight(.bold))
                                Text("Ambil langsung di outlet saat pesanan selesai disiapkan.")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                        .padding(.vertical, 2)

                        Button {
                            qrScannerPresented = true
                        } label: {
                            Label("Sedang di kedai? Scan QR Meja", systemImage: "qrcode.viewfinder")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(session.accentColor)
                        }
                    }
                }

                Section("Data Pemesan") {
                    if let cust = session.customer {
                        HStack(spacing: 10) {
                            WhatsAppLogoView(style: .badge, size: 24)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Terverifikasi via WhatsApp")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(.green)
                                Text(cust.phone)
                                    .font(.caption2.monospaced())
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Text("\(cust.points) Poin")
                                .font(.caption2.monospacedDigit().weight(.bold))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(session.accentColor.opacity(0.14))
                                .foregroundStyle(session.accentColor)
                                .clipShape(Capsule())
                        }
                        TextField("Nama pemesan *", text: $session.customerName)
                    } else {
                        VStack(alignment: .leading, spacing: 10) {
                            HStack(spacing: 10) {
                                WhatsAppLogoView(style: .badge, size: 32)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Masuk WhatsApp 1x Sebelum Bayar")
                                        .font(.subheadline.weight(.bold))
                                    Text("Cukup kirim 1 pesan WA agar poin, voucher, dan status pesanan otomatis tersimpan di semua kedai.")
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Button {
                                waLoginSheetPresented = true
                            } label: {
                                HStack(spacing: 8) {
                                    WhatsAppLogoView(style: .whiteGlyph, size: 18)
                                    Text("Masuk / Daftar via WhatsApp")
                                        .font(.caption.weight(.bold))
                                }
                                .foregroundStyle(.white)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 10)
                                .background(Color(red: 0.08, green: 0.64, blue: 0.30))
                                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.vertical, 4)
                    }
                }

                Section("Skema Pembayaran") {
                    Picker("Skema Bayar", selection: $splitEnabled) {
                        Text("Bayar Penuh").tag(false)
                        Text("Split Bill (Patungan)").tag(true)
                    }
                    .pickerStyle(.segmented)

                    if splitEnabled {
                        Picker("Mode Pembagian", selection: $splitMode) {
                            Text("Bagi Rata").tag("EQUAL")
                            Text("Per Item").tag("BY_ITEM")
                        }
                        .pickerStyle(.segmented)

                        Stepper(value: $splitCount, in: 2...8) {
                            HStack {
                                Text("Jumlah Orang")
                                Spacer()
                                Text("\(splitCount) Orang")
                                    .font(.subheadline.monospacedDigit().weight(.bold))
                                    .foregroundStyle(session.accentColor)
                            }
                        }

                        if splitMode == "EQUAL" {
                            HStack {
                                Text("Estimasi per Orang")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                Spacer()
                                Text(formatIDR((session.grandTotal / Double(max(2, splitCount))).rounded()))
                                    .font(.subheadline.monospacedDigit().weight(.bold))
                                    .foregroundStyle(session.accentColor)
                            }
                        } else {
                            ForEach(session.cartItems) { item in
                                let currentOwner = itemAssignments[item.id] ?? 1
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text("\(item.quantity)x \(item.name)")
                                            .font(.caption.weight(.semibold))
                                            .lineLimit(1)
                                        Text(formatIDR(item.subtotal))
                                            .font(.caption2.monospacedDigit())
                                            .foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Picker("Milik", selection: Binding(
                                        get: { min(splitCount, max(1, currentOwner)) },
                                        set: { itemAssignments[item.id] = $0 }
                                    )) {
                                        ForEach(1...splitCount, id: \.self) { idx in
                                            Text("Orang \(idx)").tag(idx)
                                        }
                                    }
                                    .pickerStyle(.menu)
                                    .tint(session.accentColor)
                                }
                            }
                        }

                        Text("Teman di Android, Web, maupun iPhone bisa gabung lewat QR atau link dan bayar bagiannya masing-masing.")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }

                if !splitEnabled {
                    Section("Metode Pembayaran") {
                        ForEach(PaymentMethodChoice.allCases) { method in
                            let selected = session.selectedPaymentMethod == method
                            Button {
                                session.selectedPaymentMethod = method
                            } label: {
                                HStack(spacing: 12) {
                                    PaymentLogoBadge(method: method)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(method.shortName)
                                            .font(.subheadline.weight(.bold))
                                            .foregroundStyle(.primary)
                                        Text(method.title)
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                            .lineLimit(1)
                                    }
                                    Spacer()
                                    Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                                        .font(.title3)
                                        .foregroundStyle(selected ? session.accentColor : .secondary.opacity(0.5))
                                }
                                .padding(.vertical, 3)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }

                Section("Ringkasan Tagihan") {
                    HStack {
                        Text("Subtotal")
                        Spacer()
                        Text(formatIDR(session.subtotal)).monospacedDigit()
                    }
                    if session.effectiveDiscount > 0 {
                        HStack {
                            Text("Diskon Voucher")
                            Spacer()
                            Text("-\(formatIDR(session.effectiveDiscount))")
                                .monospacedDigit()
                                .foregroundStyle(.green)
                        }
                    }
                    if session.shippingFee > 0 {
                        HStack {
                            Text("Ongkos Kirim")
                            Spacer()
                            Text(formatIDR(session.shippingFee)).monospacedDigit()
                        }
                    }
                    HStack {
                        Text("Total Bayar").fontWeight(.bold)
                        Spacer()
                        Text(formatIDR(session.grandTotal))
                            .font(.headline.monospacedDigit().weight(.bold))
                            .foregroundStyle(session.accentColor)
                    }
                }
            }
            .navigationTitle("Keranjang & Bayar")
            .navigationBarTitleDisplayMode(.inline)
            .sheet(isPresented: $qrScannerPresented) {
                QRScannerSheet(accentColor: session.accentColor) { parsed in
                    Task { await session.applyScannedTableQR(parsed) }
                }
            }
            .sheet(isPresented: $mapPickerPresented) {
                let startCoord = session.pickedLocation.map {
                    CLLocationCoordinate2D(latitude: $0.latitude, longitude: $0.longitude)
                }
                DeliveryMapPickerSheet(
                    initialCoordinate: startCoord,
                    accentColor: session.accentColor
                ) { picked in
                    Task { await session.applyPickedLocation(picked) }
                }
            }
            .sheet(isPresented: $voucherSheetPresented) {
                VoucherKamuSheet(session: session)
            }
            .sheet(isPresented: $waLoginSheetPresented) {
                NavigationStack {
                    WhatsAppLoginView(
                        slug: session.storeSummary.slug,
                        accentColor: session.accentColor
                    ) { customer, token, vouchers in
                        session.saveCustomerSession(profile: customer, token: token, vouchers: vouchers)
                        waLoginSheetPresented = false
                        session.showToast("Masuk sebagai \(customer.name). Lanjutkan pembayaran")
                    }
                    .navigationTitle("Masuk via WhatsApp")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) {
                            Button("Batal") { waLoginSheetPresented = false }
                        }
                    }
                }
            }
            .task {
                if session.isDeliveryModeActive && session.pickedLocation != nil && session.deliveryRates.isEmpty {
                    await session.refreshDeliveryRates()
                }
            }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Tutup") { dismiss() }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Kosongkan", role: .destructive) {
                        session.clearCart()
                        dismiss()
                    }
                }
            }
            .safeAreaInset(edge: .bottom) {
                Button {
                    if session.customer == nil {
                        waLoginSheetPresented = true
                        return
                    }
                    Task {
                        let ok: Bool
                        if splitEnabled {
                            ok = await session.submitOrderAsSplitBill(
                                mode: splitMode,
                                participants: splitCount,
                                itemAssignments: itemAssignments
                            )
                        } else {
                            ok = await session.submitOrderAndCharge()
                        }
                        if ok {
                            dismiss()
                        }
                    }
                } label: {
                    HStack(spacing: 8) {
                        if session.isSubmittingOrder {
                            ProgressView().tint(.white)
                            Text(splitEnabled ? "Membuat Ruang Split Bill..." : "Membuat Tagihan...")
                        } else if session.customer == nil {
                            WhatsAppLogoView(style: .whiteGlyph, size: 20)
                            Text("Masuk WA & Bayar · \(formatIDR(session.grandTotal))")
                        } else if splitEnabled {
                            Image(systemName: "person.2.fill")
                            Text("Buat Split Bill · \(formatIDR(session.grandTotal))")
                        } else {
                            Text("Bayar Sekarang · \(formatIDR(session.grandTotal))")
                        }
                    }
                    .font(.headline)
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding()
                    .background(session.customer == nil ? Color(red: 0.08, green: 0.64, blue: 0.30) : session.accentColor)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .padding(.horizontal)
                    .padding(.vertical, 8)
                }
                .disabled(session.isSubmittingOrder || session.cartItems.isEmpty)
                .background(.ultraThinMaterial)
            }
        }
    }
}

// MARK: - Native QRIS / VA Payment Sheet

private struct CorePaymentSheet: View {
    let payment: ActivePaymentSession
    let accentColor: Color
    let onPaid: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var remainingSeconds = 1800
    @State private var isChecking = false
    @State private var statusFeedback: String?
    @State private var copiedLabel: String?
    @State private var instructionsExpanded = true

    private let context = CIContext()
    private let filter = CIFilter.qrCodeGenerator()

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    amountHeaderCard

                    if payment.paymentMethod == .qris {
                        qrisCard
                    } else {
                        vaCard
                    }

                    orderSummaryCard

                    paymentGuideCard
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)
                .padding(.bottom, 24)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Pembayaran \(payment.paymentMethod.shortName)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Tutup") { dismiss() }
                }
            }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 10) {
                    HStack(spacing: 8) {
                        Circle()
                            .fill(Color.green)
                            .frame(width: 8, height: 8)
                        Text(statusFeedback ?? "Mengecek status pembayaran secara otomatis...")
                            .font(.caption.weight(.medium))
                            .foregroundStyle(statusFeedback != nil ? .primary : .secondary)
                            .lineLimit(2)
                        Spacer()
                    }
                    .padding(.horizontal, 4)

                    Button {
                        Task { await checkStatusManually() }
                    } label: {
                        HStack(spacing: 8) {
                            if isChecking {
                                ProgressView().tint(.white)
                            } else {
                                Image(systemName: "arrow.clockwise")
                            }
                            Text(isChecking ? "Memeriksa Status..." : "Saya Sudah Bayar · Cek Status")
                        }
                        .font(.headline)
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(accentColor)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .disabled(isChecking)
                }
                .padding(.horizontal, 16)
                .padding(.top, 10)
                .padding(.bottom, 10)
                .background(.ultraThinMaterial)
                .overlay(alignment: .top) {
                    Divider()
                }
            }
            .task {
                await pollLoop()
            }
        }
    }

    private var amountHeaderCard: some View {
        VStack(spacing: 10) {
            HStack(alignment: .center) {
                PaymentLogoBadge(method: payment.paymentMethod, width: 64, height: 34)
                VStack(alignment: .leading, spacing: 2) {
                    Text(payment.storeName)
                        .font(.subheadline.weight(.bold))
                        .lineLimit(1)
                    Text(payment.orderNumber)
                        .font(.caption2.monospaced().weight(.semibold))
                        .foregroundStyle(.secondary)
                }
                Spacer()
                HStack(spacing: 4) {
                    Image(systemName: "clock.fill")
                        .font(.caption2)
                    Text(formattedCountdown)
                        .font(.caption.monospacedDigit().weight(.bold))
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 5)
                .background(Color.orange.opacity(0.15))
                .foregroundStyle(.orange)
                .clipShape(Capsule())
            }

            Divider()

            HStack(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Total Tagihan")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Text(formatIDR(payment.totalAmount))
                        .font(.title.monospacedDigit().weight(.bold))
                        .foregroundStyle(accentColor)
                }
                Spacer()
                Button {
                    let cleanNominal = String(Int(payment.totalAmount.rounded()))
                    copyValue(cleanNominal, label: "Nominal")
                } label: {
                    Label(
                        copiedLabel == "Nominal" ? "Tersalin" : "Salin Nominal",
                        systemImage: copiedLabel == "Nominal" ? "checkmark" : "doc.on.doc"
                    )
                    .font(.caption.weight(.bold))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(Color(.tertiarySystemFill))
                    .foregroundStyle(.primary)
                    .clipShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(16)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    @ViewBuilder
    private var qrisCard: some View {
        VStack(spacing: 14) {
            HStack {
                Text("Scan Kode QRIS")
                    .font(.subheadline.weight(.bold))
                Spacer()
                Text("Standar Nasional")
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(.secondary)
            }

            if let qrStr = payment.chargeData.qrString,
               let qrImage = generateQRImage(from: qrStr) {
                Image(uiImage: qrImage)
                    .interpolation(.none)
                    .resizable()
                    .scaledToFit()
                    .frame(width: 220, height: 220)
                    .padding(14)
                    .background(Color.white)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 18, style: .continuous)
                            .stroke(Color.secondary.opacity(0.22), lineWidth: 1)
                    )

                ShareLink(
                    item: Image(uiImage: qrImage),
                    preview: SharePreview("QRIS \(payment.orderNumber)", image: Image(uiImage: qrImage))
                ) {
                    Label("Simpan / Bagikan Gambar QRIS", systemImage: "square.and.arrow.down")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(accentColor)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(accentColor.opacity(0.10))
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            } else if let qrURLStr = payment.chargeData.qrCodeUrl, let qrURL = URL(string: qrURLStr) {
                AsyncImage(url: qrURL) { phase in
                    switch phase {
                    case .success(let image):
                        image.resizable().scaledToFit()
                    default:
                        SkeletonBox(width: 220, height: 220, cornerRadius: 14)
                    }
                }
                .frame(width: 220, height: 220)
                .padding(14)
                .background(Color.white)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            }

            Text("Mendukung GoPay, OVO, DANA, ShopeePay, BCA Mobile, Livin', BRImo, BNI Mobile, dan aplikasi QRIS lainnya.")
                .font(.caption2)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding(16)
        .frame(maxWidth: .infinity)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    @ViewBuilder
    private var vaCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let va = payment.chargeData.vaNumbers?.first {
                HStack {
                    Text(va.bank.uppercased() + " Virtual Account")
                        .font(.subheadline.weight(.bold))
                    Spacer()
                    Text("Verifikasi Otomatis")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.green)
                }

                VStack(alignment: .leading, spacing: 6) {
                    Text("Nomor Virtual Account")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    HStack {
                        Text(va.vaNumber)
                            .font(.title3.monospaced().weight(.bold))
                            .textSelection(.enabled)
                        Spacer()
                        Button {
                            copyValue(va.vaNumber, label: "VA")
                        } label: {
                            Label(
                                copiedLabel == "VA" ? "Tersalin" : "Salin",
                                systemImage: copiedLabel == "VA" ? "checkmark" : "doc.on.doc"
                            )
                            .font(.caption.weight(.bold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(accentColor)
                            .foregroundStyle(.white)
                            .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(12)
                .background(Color(.tertiarySystemBackground))
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            } else if let billKey = payment.chargeData.billKey, let biller = payment.chargeData.billerCode {
                HStack {
                    Text("Mandiri Bill Payment")
                        .font(.subheadline.weight(.bold))
                    Spacer()
                    Text("Verifikasi Otomatis")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.green)
                }

                VStack(spacing: 10) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Kode Perusahaan (Biller)")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                            Text(biller)
                                .font(.headline.monospaced().weight(.bold))
                        }
                        Spacer()
                        Button {
                            copyValue(biller, label: "Biller")
                        } label: {
                            Label(
                                copiedLabel == "Biller" ? "Tersalin" : "Salin",
                                systemImage: copiedLabel == "Biller" ? "checkmark" : "doc.on.doc"
                            )
                            .font(.caption.weight(.bold))
                        }
                        .buttonStyle(.bordered)
                    }
                    .padding(12)
                    .background(Color(.tertiarySystemBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Kode Pembayaran (Bill Key)")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                            Text(billKey)
                                .font(.title3.monospaced().weight(.bold))
                                .textSelection(.enabled)
                        }
                        Spacer()
                        Button {
                            copyValue(billKey, label: "BillKey")
                        } label: {
                            Label(
                                copiedLabel == "BillKey" ? "Tersalin" : "Salin",
                                systemImage: copiedLabel == "BillKey" ? "checkmark" : "doc.on.doc"
                            )
                            .font(.caption.weight(.bold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(accentColor)
                            .foregroundStyle(.white)
                            .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                    .padding(12)
                    .background(Color(.tertiarySystemBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private var orderSummaryCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Ringkasan Pesanan")
                    .font(.subheadline.weight(.bold))
                Spacer()
                Text(payment.fulfillmentSummary)
                    .font(.caption2.weight(.semibold))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(accentColor.opacity(0.12))
                    .foregroundStyle(accentColor)
                    .clipShape(Capsule())
            }

            if let branchName = payment.branchName, !branchName.isEmpty {
                HStack(spacing: 6) {
                    Image(systemName: "mappin.and.ellipse")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    Text("Outlet: \(branchName)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }

            if !payment.items.isEmpty {
                Divider()
                VStack(spacing: 8) {
                    ForEach(payment.items) { item in
                        HStack(alignment: .top) {
                            Text("\(item.quantity)x")
                                .font(.caption.monospacedDigit().weight(.bold))
                                .foregroundStyle(accentColor)
                                .frame(width: 24, alignment: .leading)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.name)
                                    .font(.caption.weight(.semibold))
                                if let custom = item.customizationSummary, !custom.isEmpty {
                                    Text(custom)
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Spacer()
                            Text(formatIDR(item.lineTotal))
                                .font(.caption.monospacedDigit().weight(.semibold))
                        }
                    }
                }
            }

            Divider()

            VStack(spacing: 4) {
                if payment.discountAmount > 0 {
                    HStack {
                        Text("Diskon Voucher")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        Spacer()
                        Text("-\(formatIDR(payment.discountAmount))")
                            .font(.caption.monospacedDigit().weight(.semibold))
                            .foregroundStyle(.green)
                    }
                }
                if payment.shippingFee > 0 {
                    HStack {
                        Text("Ongkos Kirim")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        Spacer()
                        Text(formatIDR(payment.shippingFee))
                            .font(.caption.monospacedDigit().weight(.semibold))
                    }
                }
                HStack {
                    Text("Total Pembayaran")
                        .font(.caption.weight(.bold))
                    Spacer()
                    Text(formatIDR(payment.totalAmount))
                        .font(.subheadline.monospacedDigit().weight(.bold))
                        .foregroundStyle(accentColor)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private var paymentGuideCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button {
                withAnimation(.easeInOut(duration: 0.2)) {
                    instructionsExpanded.toggle()
                }
            } label: {
                HStack {
                    Image(systemName: "questionmark.circle.fill")
                        .foregroundStyle(accentColor)
                    Text("Cara Pembayaran \(payment.paymentMethod.shortName)")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.primary)
                    Spacer()
                    Image(systemName: instructionsExpanded ? "chevron.up" : "chevron.down")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(.secondary)
                }
            }
            .buttonStyle(.plain)

            if instructionsExpanded {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(Array(guideSteps.enumerated()), id: \.offset) { idx, step in
                        HStack(alignment: .top, spacing: 10) {
                            Text("\(idx + 1)")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(.white)
                                .frame(width: 20, height: 20)
                                .background(accentColor)
                                .clipShape(Circle())
                            Text(step)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }
                .padding(.top, 2)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private var guideSteps: [String] {
        switch payment.paymentMethod {
        case .qris:
            return [
                "Ketuk 'Simpan / Bagikan Gambar QRIS' di atas atau screenshot kode QRIS.",
                "Buka aplikasi m-Banking atau e-Wallet (GoPay, OVO, DANA, ShopeePay, BCA Mobile, Livin', dll).",
                "Pilih menu Scan QRIS lalu ambil gambar QRIS dari Galeri, periksa nominal, dan selesaikan pembayaran.",
                "Kembali ke aplikasi ini. Status pembayaran akan terkonfirmasi otomatis dalam beberapa detik."
            ]
        case .bcaVA:
            return [
                "Salin Nomor Virtual Account BCA di atas.",
                "Buka aplikasi myBCA / BCA Mobile lalu pilih menu m-Transfer → BCA Virtual Account.",
                "Tempel nomor Virtual Account, pastikan nama merchant & total tagihan sesuai, lalu masukkan PIN.",
                "Setelah berhasil, kembali ke halaman ini untuk menerima struk pesanan secara otomatis."
            ]
        case .bniVA:
            return [
                "Salin Nomor Virtual Account BNI di atas.",
                "Buka aplikasi wondr / BNI Mobile Banking lalu pilih menu Transfer → Virtual Account Billing.",
                "Tempel nomor VA, periksa total tagihan, lalu konfirmasi dengan password transaksi.",
                "Status pesanan akan otomatis berubah menjadi Lunas setelah transfer selesai."
            ]
        case .briVA:
            return [
                "Salin Nomor BRIVA di atas.",
                "Buka aplikasi BRImo lalu pilih menu BRIVA → Tambah Transaksi Baru.",
                "Tempel nomor BRIVA, cek nominal tagihan, lalu konfirmasi pembayaran dengan PIN BRImo.",
                "Kembali ke aplikasi ini, pembayaran akan terverifikasi otomatis."
            ]
        case .mandiri:
            return [
                "Salin Kode Perusahaan (Biller) dan Kode Pembayaran (Bill Key) di atas.",
                "Buka aplikasi Livin' by Mandiri lalu pilih menu Bayar → Multipayment / Penyedia Jasa.",
                "Masukkan Kode Perusahaan & Kode Bayar, pastikan nominal sesuai, lalu konfirmasi dengan PIN.",
                "Setelah berhasil, status pesanan langsung berubah menjadi Lunas."
            ]
        }
    }

    private func copyValue(_ value: String, label: String) {
        UIPasteboard.general.string = value
        copiedLabel = label
        statusFeedback = "\(label) berhasil disalin ke papan klip."
        Task {
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            if copiedLabel == label {
                copiedLabel = nil
            }
        }
    }

    private var formattedCountdown: String {
        let m = remainingSeconds / 60
        let s = remainingSeconds % 60
        return String(format: "%02d:%02d", m, s)
    }

    private func generateQRImage(from string: String) -> UIImage? {
        filter.message = Data(string.utf8)
        guard let outputImage = filter.outputImage else { return nil }
        let scaled = outputImage.transformed(by: CGAffineTransform(scaleX: 10, y: 10))
        guard let cgimg = context.createCGImage(scaled, from: scaled.extent) else { return nil }
        return UIImage(cgImage: cgimg)
    }

    private func fetchLatestOrderStatus() async throws -> OrderStatusResponse {
        if let token = payment.accessToken, !token.isEmpty {
            return try await MitraStoreAPI.shared.getOrderStatus(
                orderId: payment.orderId,
                accessToken: token
            )
        }
        return try await MitraStoreAPI.shared.syncOrderPayment(
            orderId: payment.orderId,
            accessToken: nil,
            customerToken: payment.customerToken
        )
    }

    private func checkStatusManually() async {
        isChecking = true
        defer { isChecking = false }
        do {
            let res = try await fetchLatestOrderStatus()
            if res.isPaid {
                onPaid()
            } else {
                switch res.paymentStatus.uppercased() {
                case "EXPIRED":
                    statusFeedback = "Batas waktu pembayaran telah habis. Silakan buat pesanan baru."
                case "FAILED", "CANCELLED", "DENY":
                    statusFeedback = "Pembayaran belum berhasil. Silakan coba kembali atau gunakan metode lain."
                default:
                    statusFeedback = "Pembayaran masih menunggu konfirmasi. Silakan cek lagi beberapa detik lagi."
                }
            }
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return }
            statusFeedback = MitraErrorSanitizer.friendly(
                error,
                fallback: "Status pembayaran belum dapat diperiksa saat ini. Silakan coba beberapa detik lagi."
            )
        }
    }

    private func pollLoop() async {
        var tick = 0
        while !Task.isCancelled && remainingSeconds > 0 {
            try? await Task.sleep(for: .seconds(1))
            if Task.isCancelled { break }
            remainingSeconds = max(0, remainingSeconds - 1)
            tick += 1
            if tick % 3 == 0 {
                if let res = try? await fetchLatestOrderStatus(), res.isPaid {
                    onPaid()
                    break
                }
            }
        }
    }
}

// MARK: - Order Success Receipt Sheet

private struct OrderSuccessSheet: View {
    let receipt: CompletedOrderReceipt
    let accentColor: Color
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    VStack(spacing: 10) {
                        ZStack {
                            Circle()
                                .fill(Color.green.opacity(0.14))
                                .frame(width: 78, height: 78)
                            Image(systemName: "checkmark.circle.fill")
                                .font(.system(size: 52))
                                .foregroundStyle(.green)
                        }

                        Text("Pesanan diterima")
                            .font(.title3.weight(.semibold))
                            .multilineTextAlignment(.center)

                        Text(receipt.orderNumber)
                            .font(.caption.monospaced().weight(.bold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 5)
                            .background(Color(.tertiarySystemFill))
                            .clipShape(Capsule())
                    }
                    .padding(20)
                    .frame(maxWidth: .infinity)
                    .background(Color(.secondarySystemGroupedBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))

                    VStack(spacing: 12) {
                        HStack {
                            Text("Detail Transaksi")
                                .font(.subheadline.weight(.bold))
                            Spacer()
                            Text("LUNAS")
                                .font(.caption2.weight(.bold))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(Color.green.opacity(0.15))
                                .foregroundStyle(.green)
                                .clipShape(Capsule())
                        }
                        Divider()
                        if let branchName = receipt.branchName, !branchName.isEmpty {
                            row("Outlet", branchName)
                        }
                        row("Tipe Pesanan", receipt.fulfillmentSummary)
                        row("Total Bayar", formatIDR(receipt.totalAmount))
                        row("Status Pembayaran", "Terkonfirmasi")
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity)
                    .background(Color(.secondarySystemGroupedBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))

                    VStack(alignment: .leading, spacing: 10) {
                        Text("Langkah Selanjutnya")
                            .font(.subheadline.weight(.bold))
                        nextStepRow(number: "1", text: "Pesanan Anda langsung masuk ke layar dapur & barista outlet.")
                        nextStepRow(number: "2", text: "Pantau progres persiapan atau kurir secara real-time di menu Profil & Pesanan.")
                        nextStepRow(number: "3", text: "Poin reward kedai otomatis ditambahkan ke akun WhatsApp Anda.")
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(.secondarySystemGroupedBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)
                .padding(.bottom, 24)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Struk Pesanan")
            .navigationBarTitleDisplayMode(.inline)
            .safeAreaInset(edge: .bottom) {
                Button {
                    dismiss()
                } label: {
                    Text("Kembali ke Menu")
                        .font(.headline)
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(accentColor)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(.ultraThinMaterial)
                .overlay(alignment: .top) {
                    Divider()
                }
            }
        }
    }

    private func row(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label).foregroundStyle(.secondary)
            Spacer()
            Text(value).fontWeight(.bold)
        }
        .font(.subheadline)
    }

    private func nextStepRow(number: String, text: String) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Text(number)
                .font(.caption2.weight(.bold))
                .foregroundStyle(.white)
                .frame(width: 20, height: 20)
                .background(accentColor)
                .clipShape(Circle())
            Text(text)
                .font(.caption)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

// MARK: - Customer Member Account & Order History Sheet

private struct CustomerAccountSheet: View {
    @ObservedObject var session: StoreSessionViewModel
    @Environment(\.dismiss) private var dismiss

    @State private var payingOrder: CustomerOrderHistoryDTO?
    @State private var resumedPayment: ActivePaymentSession?
    @State private var resumedReceipt: CompletedOrderReceipt?
    @State private var checkingOrderId: String?
    @State private var statusBannerMessage: String?

    var body: some View {
        NavigationStack {
            Group {
                if let cust = session.customer {
                    loggedInContent(cust)
                } else {
                    WhatsAppLoginView(
                        slug: session.storeSummary.slug,
                        accentColor: session.accentColor
                    ) { customer, token, vouchers in
                        session.saveCustomerSession(profile: customer, token: token, vouchers: vouchers)
                        session.showToast("Masuk sebagai \(customer.name)")
                        Task { await session.loadCustomerOrders() }
                    }
                }
            }
            .navigationTitle(session.customer == nil ? "Masuk via WhatsApp" : "Profil & Pesanan")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Tutup") { dismiss() }
                }
            }
            .task {
                if session.customer != nil {
                    await session.loadCustomerOrders()
                }
            }
            .sheet(item: $payingOrder) { order in
                ResumePaymentMethodSheet(
                    order: order,
                    session: session
                ) { paymentSession in
                    payingOrder = nil
                    Task { @MainActor in
                        try? await Task.sleep(nanoseconds: 250_000_000)
                        resumedPayment = paymentSession
                    }
                }
            }
            .sheet(item: $resumedPayment) { paySession in
                CorePaymentSheet(
                    payment: paySession,
                    accentColor: session.accentColor,
                    onPaid: {
                        resumedPayment = nil
                        resumedReceipt = CompletedOrderReceipt(
                            orderNumber: paySession.orderNumber,
                            branchName: paySession.branchName,
                            totalAmount: paySession.totalAmount,
                            customerPhone: paySession.customerPhone,
                            fulfillmentSummary: paySession.fulfillmentSummary
                        )
                        Task {
                            await session.loadCustomerOrders()
                            await session.syncCustomerProfileForStore()
                        }
                    }
                )
                .interactiveDismissDisabled()
            }
            .sheet(item: $resumedReceipt) { receipt in
                OrderSuccessSheet(receipt: receipt, accentColor: session.accentColor)
            }
            .alert(
                "Status Pembayaran",
                isPresented: Binding(
                    get: { statusBannerMessage != nil },
                    set: { if !$0 { statusBannerMessage = nil } }
                )
            ) {
                Button("OK", role: .cancel) { statusBannerMessage = nil }
            } message: {
                Text(statusBannerMessage ?? "")
            }
        }
    }

    private func loggedInContent(_ cust: CustomerProfileDTO) -> some View {
        List {
            Section {
                VStack(spacing: 12) {
                    HStack(spacing: 12) {
                        ZStack {
                            Circle()
                                .fill(session.accentColor.opacity(0.14))
                                .frame(width: 48, height: 48)
                            Text(String(cust.name.prefix(1)).uppercased())
                                .font(.title3.weight(.bold))
                                .foregroundStyle(session.accentColor)
                        }
                        VStack(alignment: .leading, spacing: 3) {
                            Text(cust.name)
                                .font(.headline.weight(.bold))
                            HStack(spacing: 5) {
                                WhatsAppLogoView(style: .badge, size: 14)
                                Text(cust.phone)
                                    .font(.caption.monospaced())
                                    .foregroundStyle(.secondary)
                            }
                            Text(cust.membershipTier)
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(session.accentColor)
                        }
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                            if session.isSyncingStoreProfile {
                                SkeletonBox(width: 48, height: 26, cornerRadius: 6)
                            } else {
                                Text("\(cust.points)")
                                    .font(.title2.monospacedDigit().weight(.bold))
                                    .foregroundStyle(session.accentColor)
                            }
                            Text("Poin \(session.storefront?.businessName ?? session.storeSummary.businessName)")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                        }
                    }

                    Divider()

                    HStack(spacing: 12) {
                        Label("\(session.activeOrders.count) Aktif", systemImage: "bag.fill")
                        Spacer()
                        Label("\(session.pastOrders.count) Selesai", systemImage: "checkmark.seal.fill")
                        Spacer()
                        Label("\(session.vouchers.count) Voucher", systemImage: "tag.fill")
                    }
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(.secondary)
                }
                .padding(.vertical, 4)
            }

            if !session.vouchers.isEmpty {
                Section("Voucher Promo (\(session.vouchers.count))") {
                    ForEach(session.vouchers) { v in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(v.code)
                                    .font(.caption.monospaced().weight(.bold))
                                    .foregroundStyle(session.accentColor)
                                Text(v.title)
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Text(v.discountType.uppercased() == "PERCENT" ? "\(Int(v.discountValue))%" : formatIDR(v.discountValue))
                                .font(.caption.monospacedDigit().weight(.bold))
                        }
                    }
                }
            }

            Section("Pesanan Aktif (\(session.activeOrders.count))") {
                if session.isLoadingHistory && session.activeOrders.isEmpty {
                    OrderHistorySkeletonRows()
                } else if session.activeOrders.isEmpty {
                    HStack(spacing: 10) {
                        Image(systemName: "cup.and.saucer")
                            .foregroundStyle(.secondary)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Belum ada pesanan aktif")
                                .font(.caption.weight(.semibold))
                            Text("Pesanan yang sedang disiapkan atau diantar akan muncul di sini secara real-time.")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 4)
                } else {
                    ForEach(session.activeOrders) { order in
                        orderRow(order)
                    }
                }
            }

            Section("Riwayat Selesai (\(session.pastOrders.count))") {
                if session.isLoadingHistory && session.pastOrders.isEmpty {
                    OrderHistorySkeletonRows()
                } else if session.pastOrders.isEmpty {
                    HStack(spacing: 10) {
                        Image(systemName: "clock.arrow.circlepath")
                            .foregroundStyle(.secondary)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Belum ada riwayat selesai")
                                .font(.caption.weight(.semibold))
                            Text("Transaksi Anda di kedai ini akan otomatis tersimpan dan menambah poin reward.")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .padding(.vertical, 4)
                } else {
                    ForEach(session.pastOrders) { order in
                        orderRow(order)
                    }
                }
            }
        }
        .refreshable {
            await session.loadCustomerOrders()
        }
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 8) {
                Button {
                    dismiss()
                } label: {
                    Text("Kembali ke Menu \(session.storefront?.businessName ?? session.storeSummary.businessName)")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 13)
                        .background(session.accentColor)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                Button(role: .destructive) {
                    session.logoutCustomer()
                } label: {
                    Text("Keluar Akun Member")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(.red)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 10)
            .padding(.bottom, 8)
            .background(.ultraThinMaterial)
            .overlay(alignment: .top) {
                Divider()
            }
        }
    }

    private func orderRow(_ order: CustomerOrderHistoryDTO) -> some View {
        let isPendingPayment = order.status.uppercased() == "PENDING_PAYMENT"
        let isChecking = checkingOrderId == order.id
        let splitCode = order.splitCode?.trimmingCharacters(in: .whitespacesAndNewlines)
        let hasSplitBill = (splitCode?.isEmpty == false)

        return VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(order.orderNumber).font(.caption.monospaced().weight(.bold))
                    Spacer()
                    HStack(spacing: 4) {
                        if isPendingPayment {
                            Image(systemName: hasSplitBill ? "person.2.fill" : "clock.fill")
                                .font(.caption2)
                        }
                        Text(order.statusLabel ?? order.status)
                            .font(.caption2.weight(.bold))
                        if isPendingPayment {
                            Image(systemName: "chevron.right")
                                .font(.system(size: 10, weight: .semibold))
                        }
                    }
                    .foregroundStyle(isPendingPayment ? Color.orange : session.accentColor)
                }
                ForEach(order.items.prefix(3)) { item in
                    Text("\(Int(item.quantity))x \(item.productName)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                HStack {
                    Text(order.createdAt).font(.caption2).foregroundStyle(.secondary)
                    Spacer()
                    Text(formatIDR(order.totalAmount)).font(.caption.monospacedDigit().weight(.bold))
                }
            }
            .contentShape(Rectangle())
            .onTapGesture {
                if isPendingPayment {
                    if let code = splitCode, !code.isEmpty {
                        Task {
                            let ok = await session.openSplitBillRoom(code: code)
                            if ok { dismiss() }
                        }
                    } else {
                        payingOrder = order
                    }
                }
            }

            if isPendingPayment {
                Divider()
                HStack(spacing: 8) {
                    if let code = splitCode, !code.isEmpty {
                        Button {
                            Task {
                                let ok = await session.openSplitBillRoom(code: code)
                                if ok { dismiss() }
                            }
                        } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "person.2.fill")
                                    .font(.caption.weight(.semibold))
                                Text("Split Bill (\(code))")
                                    .font(.caption.monospaced().weight(.bold))
                                    .lineLimit(1)
                            }
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 9)
                            .background(session.accentColor)
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        }
                        .buttonStyle(.plain)
                    } else {
                        Button {
                            payingOrder = order
                        } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "qrcode")
                                    .font(.caption.weight(.semibold))
                                Text("Bayar Sekarang")
                                    .font(.caption.weight(.bold))
                            }
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 9)
                            .background(session.accentColor)
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        }
                        .buttonStyle(.plain)
                    }

                    Button {
                        Task {
                            checkingOrderId = order.id
                            let result = await session.syncPendingOrderStatus(order: order)
                            checkingOrderId = nil
                            if !result.message.isEmpty {
                                statusBannerMessage = result.message
                            }
                        }
                    } label: {
                        HStack(spacing: 5) {
                            if isChecking {
                                ProgressView()
                                    .controlSize(.small)
                            } else {
                                Image(systemName: "arrow.clockwise")
                                    .font(.caption.weight(.semibold))
                            }
                            Text(isChecking ? "Memeriksa..." : "Cek Status")
                                .font(.caption.weight(.semibold))
                        }
                        .foregroundStyle(session.accentColor)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 9)
                        .background(session.accentColor.opacity(0.08))
                        .overlay(
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .stroke(session.accentColor.opacity(0.28), lineWidth: 1)
                        )
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(isChecking)
                }
            }
        }
        .padding(.vertical, 4)
    }
}

private struct ResumePaymentMethodSheet: View {
    let order: CustomerOrderHistoryDTO
    @ObservedObject var session: StoreSessionViewModel
    let onCharged: (ActivePaymentSession) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var selectedMethod: PaymentMethodChoice = .qris
    @State private var isCharging = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            List {
                Section("Ringkasan Pesanan") {
                    HStack {
                        Text("Nomor Pesanan")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                        Spacer()
                        Text(order.orderNumber)
                            .font(.subheadline.monospaced().weight(.semibold))
                    }
                    ForEach(order.items) { item in
                        HStack {
                            Text("\(Int(item.quantity))x \(item.productName)")
                                .font(.caption)
                            Spacer()
                            Text(formatIDR(item.subtotal))
                                .font(.caption.monospacedDigit().weight(.medium))
                                .foregroundStyle(.secondary)
                        }
                    }
                    HStack {
                        Text("Total Tagihan")
                            .font(.subheadline.weight(.bold))
                        Spacer()
                        Text(formatIDR(order.totalAmount))
                            .font(.headline.monospacedDigit().weight(.bold))
                            .foregroundStyle(session.accentColor)
                    }
                }

                Section("Pilih Metode Pembayaran") {
                    ForEach(PaymentMethodChoice.allCases) { method in
                        let isSelected = selectedMethod == method
                        Button {
                            selectedMethod = method
                        } label: {
                            HStack(spacing: 12) {
                                PaymentLogoBadge(method: method)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(method.shortName)
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(.primary)
                                    Text(method.title)
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                }
                                Spacer()
                                Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                                    .font(.title3)
                                    .foregroundStyle(isSelected ? session.accentColor : .secondary.opacity(0.5))
                            }
                            .padding(.vertical, 3)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }

                if let errorMessage {
                    Section {
                        Text(errorMessage)
                            .font(.caption)
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Lanjutkan Pembayaran")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Batal") { dismiss() }
                        .disabled(isCharging)
                }
            }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 8) {
                    Button {
                        Task { await startPayment() }
                    } label: {
                        HStack(spacing: 8) {
                            if isCharging {
                                ProgressView().tint(.white)
                            } else {
                                Image(systemName: "lock.fill")
                                    .font(.subheadline.weight(.semibold))
                            }
                            Text(
                                isCharging
                                    ? "Menyiapkan Pembayaran..."
                                    : "Bayar \(formatIDR(order.totalAmount)) · \(selectedMethod.shortName)"
                            )
                        }
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(session.accentColor)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .disabled(isCharging)
                }
                .padding(.horizontal, 16)
                .padding(.top, 10)
                .padding(.bottom, 10)
                .background(.ultraThinMaterial)
                .overlay(alignment: .top) {
                    Divider()
                }
            }
        }
    }

    private func startPayment() async {
        isCharging = true
        errorMessage = nil
        defer { isCharging = false }
        do {
            let paymentSession = try await session.resumePendingOrderPayment(
                order: order,
                method: selectedMethod
            )
            onCharged(paymentSession)
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return }
            errorMessage = MitraErrorSanitizer.friendly(
                error,
                fallback: "Pembayaran belum dapat dilanjutkan saat ini. Silakan periksa status pesanan atau coba lagi."
            )
            await session.loadCustomerOrders()
        }
    }
}
