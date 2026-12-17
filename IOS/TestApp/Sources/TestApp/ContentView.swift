import SwiftUI

struct StoreNavigationTarget: Identifiable, Hashable, Sendable {
    var id: String {
        "\(store.slug)|\(initialBranchId ?? "")|\(initialTableNumber ?? "")"
    }
    let store: StoreDirectoryItem
    let initialTableNumber: String?
    let initialBranchId: String?
}

struct ContentView: View {
    @EnvironmentObject private var deepLinkRouter: AppDeepLinkRouter
    @StateObject private var viewModel = StoreDirectoryViewModel()
    @ObservedObject private var globalAuth = GlobalCustomerAuthStore.shared
    @State private var selectedTarget: StoreNavigationTarget?
    @State private var qrScannerPresented = false
    @State private var joinSplitPresented = false
    @State private var activeSplitRoom: SplitBillRoomDTO?
    @State private var globalAccountPresented = false
    @State private var scanFeedbackMessage: String?

    var body: some View {
        NavigationStack {
            Group {
                if viewModel.isLoading && viewModel.stores.isEmpty {
                    StoreDirectorySkeletonView()
                } else if let error = viewModel.errorMessage, viewModel.stores.isEmpty {
                    ContentUnavailableView {
                        Label("Gagal Memuat Toko", systemImage: "wifi.slash")
                    } description: {
                        Text(error)
                    } actions: {
                        Button("Muat Ulang") {
                            Task { await viewModel.loadStores() }
                        }
                        .buttonStyle(.borderedProminent)
                    }
                } else {
                    storeListContent
                }
            }
            .navigationTitle("Pilih Kedai Kopi")
            .searchable(text: $viewModel.searchText, prompt: "Cari nama kedai kopi...")
            .refreshable {
                await viewModel.loadStores()
            }
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button {
                        joinSplitPresented = true
                    } label: {
                        Image(systemName: "person.2.fill")
                    }
                    .accessibilityLabel("Gabung Split Bill")

                    Button {
                        globalAccountPresented = true
                    } label: {
                        Image(systemName: globalAuth.profile != nil ? "person.crop.circle.fill" : "person.circle")
                            .foregroundStyle(globalAuth.profile != nil ? Color(red: 0.86, green: 0.15, blue: 0.15) : .primary)
                    }
                    .accessibilityLabel("Akun Member Global")

                    Button {
                        qrScannerPresented = true
                    } label: {
                        Label("Scan QR", systemImage: "qrcode.viewfinder")
                    }
                    .accessibilityLabel("Scan QR Meja")
                }
            }
            .navigationDestination(item: $selectedTarget) { target in
                StorefrontView(
                    store: target.store,
                    initialTableNumber: target.initialTableNumber,
                    initialBranchId: target.initialBranchId
                )
            }
            .sheet(isPresented: $qrScannerPresented) {
                QRScannerSheet(accentColor: Color(red: 0.86, green: 0.15, blue: 0.15)) { parsed in
                    openFromParsedQR(parsed)
                }
            }
            .sheet(isPresented: $joinSplitPresented) {
                JoinSplitBillSheet(accentColor: Color(red: 0.86, green: 0.15, blue: 0.15)) { room in
                    activeSplitRoom = room
                }
            }
            .sheet(item: $activeSplitRoom) { room in
                SplitBillRoomSheet(
                    initialRoom: room,
                    defaultPayerName: globalAuth.profile?.name
                )
            }
            .sheet(isPresented: $globalAccountPresented) {
                GlobalAccountSheet(
                    globalAuth: globalAuth,
                    firstStoreSlug: viewModel.stores.first?.slug
                )
            }
            .alert(
                "Info QR",
                isPresented: Binding(
                    get: { scanFeedbackMessage != nil },
                    set: { if !$0 { scanFeedbackMessage = nil } }
                )
            ) {
                Button("OK", role: .cancel) { scanFeedbackMessage = nil }
            } message: {
                Text(scanFeedbackMessage ?? "")
            }
            .onChange(of: deepLinkRouter.pendingQR) { _, newValue in
                if let parsed = newValue {
                    _ = deepLinkRouter.consume()
                    openFromParsedQR(parsed)
                }
            }
            .task {
                if viewModel.stores.isEmpty {
                    await viewModel.loadStores()
                }
                await globalAuth.refreshGlobalIdentity()
                if let pending = deepLinkRouter.consume() {
                    openFromParsedQR(pending)
                }
            }
        }
    }

    private var storeListContent: some View {
        List {
            if viewModel.searchText.isEmpty {
                Section {
                    ZStack(alignment: .bottomLeading) {
                        BundledHeroPhoto(name: "cafe-counter", ext: "jpg")
                            .frame(height: 156)
                            .frame(maxWidth: .infinity)
                            .clipped()

                        LinearGradient(
                            colors: [Color.black.opacity(0.05), Color.black.opacity(0.74)],
                            startPoint: .top,
                            endPoint: .bottom
                        )

                        HStack(alignment: .bottom, spacing: 12) {
                            VStack(alignment: .leading, spacing: 3) {
                                Text("Mitra Coffee & Dining")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(.white.opacity(0.85))
                                Text("Pesan kopi tanpa antre")
                                    .font(.title3.weight(.bold))
                                    .foregroundStyle(.white)
                                Text("Scan QR meja di kedai atau pesan antar ke lokasi Anda")
                                    .font(.caption2)
                                    .foregroundStyle(.white.opacity(0.85))
                                    .lineLimit(2)
                            }
                            Spacer(minLength: 8)
                            Button {
                                qrScannerPresented = true
                            } label: {
                                Label("Scan QR", systemImage: "qrcode.viewfinder")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(.black)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 8)
                                    .background(Color.white)
                                    .clipShape(Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(14)
                    }
                    .frame(height: 156)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 4, trailing: 16))
                    .listRowBackground(Color.clear)
                }
            }

            if let lastStore = viewModel.lastOpenedStore, viewModel.searchText.isEmpty {
                Section("Terakhir Dibuka") {
                    Button {
                        openStore(lastStore)
                    } label: {
                        HStack(spacing: 12) {
                            StoreLogoThumbnail(store: lastStore, size: 46)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(lastStore.businessName)
                                    .font(.headline)
                                    .foregroundStyle(.primary)
                                Text("Lanjutkan pesan di /store/\(lastStore.slug)")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Image(systemName: "arrow.right.circle.fill")
                                .font(.title3)
                                .foregroundStyle(lastStore.accentColor)
                        }
                        .padding(.vertical, 4)
                    }
                    .buttonStyle(.plain)
                }
            }

            Section {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(StoreFilter.allCases) { filter in
                            let isSelected = viewModel.selectedFilter == filter
                            Button {
                                viewModel.selectedFilter = filter
                            } label: {
                                Text(filter.rawValue)
                                    .font(.caption.weight(.semibold))
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(isSelected ? Color.primary : Color(.secondarySystemFill))
                                    .foregroundStyle(isSelected ? Color(.systemBackground) : Color.primary)
                                    .clipShape(Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.vertical, 4)
                }
                .listRowInsets(EdgeInsets(top: 4, leading: 16, bottom: 4, trailing: 16))
                .listRowBackground(Color.clear)
            }

            Section("Daftar Kedai Kopi & Toko (\(viewModel.filteredStores.count))") {
                if viewModel.filteredStores.isEmpty {
                    VStack(spacing: 8) {
                        Image(systemName: "cup.and.saucer")
                            .font(.title2)
                            .foregroundStyle(.secondary)
                        Text("Belum ada kedai kopi yang cocok")
                            .font(.subheadline.weight(.semibold))
                        Text("Tarik ke bawah untuk muat ulang atau ubah filter pencarian.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 24)
                } else {
                    ForEach(viewModel.filteredStores) { store in
                        StoreRowCard(
                            store: store,
                            isFavorite: viewModel.favoriteSlugs.contains(store.slug),
                            onOpen: { openStore(store) },
                            onToggleFavorite: { viewModel.toggleFavorite(store.slug) }
                        )
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
    }

    private func openStore(_ store: StoreDirectoryItem) {
        viewModel.markOpened(store.slug)
        selectedTarget = StoreNavigationTarget(
            store: store,
            initialTableNumber: nil,
            initialBranchId: nil
        )
    }

    private func openFromParsedQR(_ qr: ParsedTableQR) {
        if let splitCode = qr.splitCode, !splitCode.isEmpty {
            Task {
                do {
                    let room = try await MitraStoreAPI.shared.fetchSplitBillRoom(splitCode: splitCode)
                    await MainActor.run {
                        activeSplitRoom = room
                    }
                } catch {
                    if !MitraErrorSanitizer.isCancellation(error) {
                        await MainActor.run {
                            scanFeedbackMessage = MitraErrorSanitizer.friendly(
                                error,
                                fallback: "Ruang Split Bill dengan kode \(splitCode) tidak ditemukan."
                            )
                        }
                    }
                }
            }
            return
        }
        guard let slug = qr.slug, !slug.isEmpty else {
            scanFeedbackMessage = "Pilih kedai terlebih dahulu, lalu scan QR meja di dalam halaman toko."
            return
        }
        let store = viewModel.stores.first(where: { $0.slug.lowercased() == slug.lowercased() })
            ?? StoreDirectoryItem(
                id: slug,
                businessName: slug.replacingOccurrences(of: "-", with: " ").capitalized,
                businessType: "coffee_shop",
                logoUrl: nil,
                promoBannerUrl: nil,
                storeAccentColor: nil,
                storeHours: nil,
                storeDescription: nil,
                businessAddress: nil,
                branchesCount: nil,
                onlineStoreEnabled: true,
                slug: slug
            )
        viewModel.markOpened(store.slug)
        selectedTarget = StoreNavigationTarget(
            store: store,
            initialTableNumber: qr.formattedTableLabel,
            initialBranchId: qr.branchId
        )
    }
}

private struct StoreLogoThumbnail: View {
    let store: StoreDirectoryItem
    let size: CGFloat

    var body: some View {
        Group {
            if let logoURL = store.resolvedLogoURL {
                AsyncImage(url: logoURL) { phase in
                    switch phase {
                    case .empty:
                        SkeletonBox(width: size, height: size, cornerRadius: 12)
                    case .success(let image):
                        image
                            .resizable()
                            .scaledToFill()
                    default:
                        monogramView
                    }
                }
            } else {
                monogramView
            }
        }
        .frame(width: size, height: size)
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(Color.secondary.opacity(0.2), lineWidth: 1)
        )
    }

    private var monogramView: some View {
        ZStack {
            store.accentColor
            Text(store.initialLetter)
                .font(.system(size: size * 0.42, weight: .black))
                .foregroundStyle(.white)
        }
    }
}

private struct StoreRowCard: View {
    let store: StoreDirectoryItem
    let isFavorite: Bool
    let onOpen: () -> Void
    let onToggleFavorite: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Button(action: onOpen) {
                HStack(spacing: 12) {
                    StoreLogoThumbnail(store: store, size: 54)

                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) {
                            Text(store.businessName)
                                .font(.headline)
                                .foregroundStyle(.primary)
                                .lineLimit(1)

                            Text(store.displayTypeLabel)
                                .font(.caption2.weight(.bold))
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(store.accentColor.opacity(0.14))
                                .foregroundStyle(store.accentColor)
                                .clipShape(Capsule())
                        }

                        if let desc = store.storeDescription, !desc.isEmpty {
                            Text(desc)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                        }

                        HStack(spacing: 8) {
                            if let hours = store.storeHours, !hours.isEmpty {
                                Label(hours, systemImage: "clock")
                            } else {
                                Label("/store/\(store.slug)", systemImage: "link")
                            }

                            if let count = store.branchesCount, count > 1 {
                                Text("· \(count) Cabang")
                                    .fontWeight(.semibold)
                                    .foregroundStyle(store.accentColor)
                            }
                        }
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            Button(action: onToggleFavorite) {
                Image(systemName: isFavorite ? "star.fill" : "star")
                    .font(.body)
                    .foregroundStyle(isFavorite ? .yellow : .secondary)
                    .frame(width: 36, height: 36)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(isFavorite ? "Hapus dari favorit" : "Tambah ke favorit")
        }
        .padding(.vertical, 4)
    }
}

private struct GlobalAccountSheet: View {
    @ObservedObject var globalAuth: GlobalCustomerAuthStore
    let firstStoreSlug: String?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Group {
                if let profile = globalAuth.profile {
                    ScrollView {
                        VStack(spacing: 14) {
                            VStack(spacing: 12) {
                                ZStack {
                                    Circle()
                                        .fill(Color(red: 0.86, green: 0.15, blue: 0.15).opacity(0.14))
                                        .frame(width: 64, height: 64)
                                    Text(String(profile.name.prefix(1)).uppercased())
                                        .font(.title.weight(.semibold))
                                        .foregroundStyle(Color(red: 0.86, green: 0.15, blue: 0.15))
                                }

                                VStack(spacing: 4) {
                                    Text(profile.name)
                                        .font(.title3.weight(.semibold))
                                    Text(profile.phone)
                                        .font(.subheadline.monospaced().weight(.semibold))
                                        .foregroundStyle(.secondary)
                                    if let email = profile.email, !email.isEmpty {
                                        Text(email)
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                }

                                HStack(spacing: 6) {
                                    WhatsAppLogoView(style: .badge, size: 16)
                                    Text("Terverifikasi via WhatsApp")
                                        .font(.caption2.weight(.bold))
                                        .foregroundStyle(.green)
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(Color.green.opacity(0.12))
                                .clipShape(Capsule())
                            }
                            .padding(20)
                            .frame(maxWidth: .infinity)
                            .background(Color(.secondarySystemGroupedBackground))
                            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))

                            VStack(alignment: .leading, spacing: 10) {
                                Text("Info Akun Member Global")
                                    .font(.subheadline.weight(.bold))
                                accountInfoRow(
                                    icon: "globe",
                                    title: "Aktif di Semua Kedai",
                                    subtitle: "Buka kedai mana pun di MITRA tanpa perlu login ulang."
                                )
                                accountInfoRow(
                                    icon: "star.circle.fill",
                                    title: "Poin & Voucher Per Kedai",
                                    subtitle: "Saldo poin loyalitas dan voucher tetap tersimpan terpisah di setiap kedai."
                                )
                                accountInfoRow(
                                    icon: "receipt",
                                    title: "Riwayat Pesanan Otomatis",
                                    subtitle: "Buka halaman kedai lalu ketuk ikon Profil untuk melihat pesanan aktif & selesai."
                                )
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
                    .safeAreaInset(edge: .bottom) {
                        Button(role: .destructive) {
                            globalAuth.logout()
                            dismiss()
                        } label: {
                            Label("Keluar Akun Member", systemImage: "rectangle.portrait.and.arrow.right")
                                .font(.headline)
                                .foregroundStyle(.white)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 14)
                                .background(Color.red)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .background(.ultraThinMaterial)
                        .overlay(alignment: .top) {
                            Divider()
                        }
                    }
                } else {
                    WhatsAppLoginView(
                        slug: nil,
                        accentColor: Color(red: 0.86, green: 0.15, blue: 0.15)
                    ) { customer, token, _ in
                        globalAuth.save(profile: customer, token: token)
                        dismiss()
                    }
                }
            }
            .navigationTitle(globalAuth.profile == nil ? "Masuk via WhatsApp" : "Akun Saya")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Tutup") { dismiss() }
                }
            }
        }
    }

    private func accountInfoRow(icon: String, title: String, subtitle: String) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: icon)
                .font(.subheadline)
                .foregroundStyle(Color(red: 0.86, green: 0.15, blue: 0.15))
                .frame(width: 24, height: 24)
                .background(Color(red: 0.86, green: 0.15, blue: 0.15).opacity(0.12))
                .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.caption.weight(.bold))
                Text(subtitle)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
