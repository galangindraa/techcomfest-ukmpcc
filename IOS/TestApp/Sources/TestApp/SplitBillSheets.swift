import CoreImage.CIFilterBuiltins
import SwiftUI
import UIKit

// MARK: - QR Code Generator Helper

private func makeSplitQRImage(from text: String) -> UIImage? {
    let context = CIContext()
    let filter = CIFilter.qrCodeGenerator()
    filter.message = Data(text.utf8)
    filter.correctionLevel = "M"
    guard let output = filter.outputImage else { return nil }
    let scaled = output.transformed(by: CGAffineTransform(scaleX: 10, y: 10))
    guard let cgImage = context.createCGImage(scaled, from: scaled.extent) else { return nil }
    return UIImage(cgImage: cgImage)
}

// MARK: - Join Split Bill Sheet (Code Input or QR Scan)

struct JoinSplitBillSheet: View {
    let accentColor: Color
    let onJoined: (SplitBillRoomDTO) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var codeInput = ""
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var qrScannerPresented = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(spacing: 10) {
                            ZStack {
                                RoundedRectangle(cornerRadius: 12, style: .continuous)
                                    .fill(accentColor.opacity(0.14))
                                    .frame(width: 44, height: 44)
                                Image(systemName: "person.2.fill")
                                    .font(.title3)
                                    .foregroundStyle(accentColor)
                            }
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Gabung Ruang Split Bill")
                                    .font(.headline.weight(.bold))
                                Text("Masukkan kode patungan dari teman di Web atau iPhone, atau pindai QR Split Bill.")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }

                        Divider()

                        Text("Kode Split Bill atau Link")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.secondary)

                        TextField("Contoh: KOPI-7F3A9", text: $codeInput)
                            .textInputAutocapitalization(.characters)
                            .autocorrectionDisabled()
                            .font(.body.monospaced().weight(.semibold))
                            .padding(.horizontal, 14)
                            .padding(.vertical, 12)
                            .background(Color(.tertiarySystemFill))
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .submitLabel(.go)
                            .onSubmit {
                                Task { await joinByInput() }
                            }

                        if let errorMessage {
                            Text(errorMessage)
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.red)
                        }
                    }
                    .padding(16)
                    .background(Color(.secondarySystemGroupedBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))

                    Button {
                        qrScannerPresented = true
                    } label: {
                        HStack(spacing: 12) {
                            ZStack {
                                RoundedRectangle(cornerRadius: 10, style: .continuous)
                                    .fill(accentColor.opacity(0.12))
                                    .frame(width: 40, height: 40)
                                Image(systemName: "qrcode.viewfinder")
                                    .font(.title3)
                                    .foregroundStyle(accentColor)
                            }
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Scan QR Split Bill")
                                    .font(.subheadline.weight(.bold))
                                    .foregroundStyle(.primary)
                                Text("Arahkan kamera ke QR layar teman (Web atau iOS)")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.secondary)
                        }
                        .padding(14)
                        .background(Color(.secondarySystemGroupedBackground))
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                    .buttonStyle(.plain)

                    VStack(alignment: .leading, spacing: 8) {
                        Text("Cara Kerja Split Bill Lintas Perangkat")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(.secondary)
                        infoRow(number: "1", text: "Setiap teman bisa bergabung dari Web (Android/Desktop) maupun aplikasi iOS.")
                        infoRow(number: "2", text: "Pilih bagian masing-masing lalu bayar langsung lewat QRIS atau Virtual Account.")
                        infoRow(number: "3", text: "Status lunas tersinkronisasi otomatis. Setelah semua lunas, pesanan masuk ke dapur.")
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
            .navigationTitle("Gabung Split Bill")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Batal") { dismiss() }
                        .disabled(isLoading)
                }
            }
            .sheet(isPresented: $qrScannerPresented) {
                QRScannerSheet(accentColor: accentColor) { parsed in
                    if let code = parsed.splitCode, !code.isEmpty {
                        codeInput = code
                        Task { await fetchAndJoin(code: code) }
                    } else {
                        errorMessage = "QR yang dipindai bukan QR Ruang Split Bill."
                    }
                }
            }
            .safeAreaInset(edge: .bottom) {
                Button {
                    Task { await joinByInput() }
                } label: {
                    HStack(spacing: 8) {
                        if isLoading {
                            ProgressView().tint(.white)
                            Text("Mencari Ruang...")
                        } else {
                            Image(systemName: "arrow.right.circle.fill")
                            Text("Buka Ruang Split Bill")
                        }
                    }
                    .font(.headline)
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(accentColor)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .disabled(isLoading || codeInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(.ultraThinMaterial)
                .overlay(alignment: .top) { Divider() }
            }
        }
    }

    private func infoRow(number: String, text: String) -> some View {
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

    private func extractCode(from raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if let parsed = ParsedTableQR.parse(trimmed), let splitCode = parsed.splitCode {
            return splitCode
        }
        return trimmed.uppercased()
    }

    private func joinByInput() async {
        let code = extractCode(from: codeInput)
        await fetchAndJoin(code: code)
    }

    private func fetchAndJoin(code: String) async {
        guard !code.isEmpty else {
            errorMessage = "Masukkan kode Split Bill terlebih dahulu."
            return
        }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            let room = try await MitraStoreAPI.shared.fetchSplitBillRoom(splitCode: code)
            onJoined(room)
            dismiss()
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return }
            errorMessage = MitraErrorSanitizer.friendly(
                error,
                fallback: "Kode Split Bill tidak ditemukan. Pastikan kode sudah benar."
            )
        }
    }
}

// MARK: - Active Share Payment Session Model

private struct ActiveSplitSharePayment: Identifiable, Sendable {
    var id: String { "\(share.id)-\(charge.paymentId)" }
    let splitCode: String
    let storeName: String
    let orderNumber: String
    let share: SplitBillShareDTO
    let method: PaymentMethodChoice
    let charge: CoreApiChargeResponse
}

// MARK: - Real-Time Cross-Platform Split Bill Room Sheet

struct SplitBillRoomSheet: View {
    @State private var room: SplitBillRoomDTO
    let defaultPayerName: String?
    var onRoomUpdated: ((SplitBillRoomDTO) -> Void)?

    @Environment(\.dismiss) private var dismiss
    @State private var isRefreshing = false
    @State private var showInviteQR = true
    @State private var copiedLabel: String?
    @State private var selectingShare: SplitBillShareDTO?
    @State private var activeSharePayment: ActiveSplitSharePayment?
    @State private var feedbackMessage: String?

    init(
        initialRoom: SplitBillRoomDTO,
        defaultPayerName: String? = nil,
        onRoomUpdated: ((SplitBillRoomDTO) -> Void)? = nil
    ) {
        _room = State(initialValue: initialRoom)
        self.defaultPayerName = defaultPayerName
        self.onRoomUpdated = onRoomUpdated
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    roomHeaderCard

                    if room.allPaid {
                        allPaidBanner
                    } else {
                        inviteFriendsCard
                    }

                    sharesSectionCard

                    if !room.items.isEmpty {
                        orderItemsCard
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)
                .padding(.bottom, 24)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Ruang Split Bill")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Tutup") { dismiss() }
                }
                if let shareURL = room.resolvedShareURL {
                    ToolbarItem(placement: .topBarTrailing) {
                        ShareLink(
                            item: shareURL,
                            subject: Text("Split Bill \(room.businessName)"),
                            message: Text("Yuk patungan bayar pesanan \(room.orderNumber) di \(room.businessName). Kode: \(room.splitCode)")
                        ) {
                            Image(systemName: "square.and.arrow.up")
                        }
                    }
                }
            }
            .sheet(item: $selectingShare) { share in
                SplitShareMethodSheet(
                    room: room,
                    share: share,
                    defaultPayerName: defaultPayerName
                ) { activePayment in
                    selectingShare = nil
                    Task { @MainActor in
                        try? await Task.sleep(nanoseconds: 220_000_000)
                        activeSharePayment = activePayment
                    }
                }
            }
            .sheet(item: $activeSharePayment) { payment in
                SplitShareCorePaymentSheet(
                    payment: payment,
                    accentColor: room.accentColor
                ) { updatedRoom in
                    room = updatedRoom
                    onRoomUpdated?(updatedRoom)
                    activeSharePayment = nil
                    feedbackMessage = updatedRoom.allPaid
                        ? "Semua bagian sudah lunas. Pesanan diteruskan ke dapur."
                        : "Pembayaran bagian \(payment.share.label) berhasil dikonfirmasi."
                }
                .interactiveDismissDisabled()
            }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 8) {
                    HStack(spacing: 8) {
                        Circle()
                            .fill(room.allPaid ? Color.green : room.accentColor)
                            .frame(width: 8, height: 8)
                        Text(
                            feedbackMessage
                                ?? (room.allPaid
                                    ? "Semua patungan lunas. Pesanan sedang diproses."
                                    : "Sinkronisasi real-time Web & iOS aktif setiap 3 detik")
                        )
                        .font(.caption.weight(.medium))
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                        Spacer()
                    }
                    .padding(.horizontal, 4)

                    if room.allPaid {
                        Button {
                            dismiss()
                        } label: {
                            Text("Selesai · Kembali ke Toko")
                                .font(.headline)
                                .foregroundStyle(.white)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 14)
                                .background(Color.green)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                    } else {
                        Button {
                            Task { await refreshRoom(manual: true) }
                        } label: {
                            HStack(spacing: 8) {
                                if isRefreshing {
                                    ProgressView().tint(.white)
                                } else {
                                    Image(systemName: "arrow.clockwise")
                                }
                                Text(isRefreshing ? "Menyegarkan..." : "Segarkan Status Patungan")
                            }
                            .font(.headline)
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                            .background(room.accentColor)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .disabled(isRefreshing)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 10)
                .padding(.bottom, 10)
                .background(.ultraThinMaterial)
                .overlay(alignment: .top) { Divider() }
            }
            .task {
                await pollRoomLoop()
            }
        }
    }

    private var roomHeaderCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(room.businessName)
                        .font(.headline.weight(.bold))
                    HStack(spacing: 6) {
                        Text(room.orderNumber)
                            .font(.caption.monospaced().weight(.semibold))
                            .foregroundStyle(.secondary)
                        if let table = room.tableLabel, !table.isEmpty {
                            Text("· \(table)")
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.secondary)
                        } else if let branch = room.branchName, !branch.isEmpty {
                            Text("· \(branch)")
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                Spacer()
                Button {
                    copyText(room.splitCode, label: "Kode")
                } label: {
                    HStack(spacing: 5) {
                        Text(room.splitCode)
                            .font(.caption.monospaced().weight(.bold))
                        Image(systemName: copiedLabel == "Kode" ? "checkmark" : "doc.on.doc")
                            .font(.caption2)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(room.accentColor.opacity(0.12))
                    .foregroundStyle(room.accentColor)
                    .clipShape(Capsule())
                }
                .buttonStyle(.plain)
            }

            Divider()

            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("Progres Patungan")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                    Spacer()
                    Text("\(room.paidCount) dari \(room.totalShares) bagian lunas")
                        .font(.caption.monospacedDigit().weight(.bold))
                        .foregroundStyle(room.allPaid ? .green : room.accentColor)
                }

                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule()
                            .fill(Color(.tertiarySystemFill))
                            .frame(height: 8)
                        Capsule()
                            .fill(room.allPaid ? Color.green : room.accentColor)
                            .frame(width: max(8, geo.size.width * room.progressFraction), height: 8)
                            .animation(.easeInOut(duration: 0.25), value: room.progressFraction)
                    }
                }
                .frame(height: 8)

                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Sudah Terkumpul")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                        Text(formatIDR(room.paidAmount))
                            .font(.subheadline.monospacedDigit().weight(.bold))
                            .foregroundStyle(.green)
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 2) {
                        Text("Sisa Tagihan")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                        Text(formatIDR(room.remainingAmount))
                            .font(.subheadline.monospacedDigit().weight(.bold))
                            .foregroundStyle(room.remainingAmount > 0 ? Color.primary : Color.green)
                    }
                }
                .padding(.top, 2)
            }
        }
        .padding(16)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private var allPaidBanner: some View {
        HStack(spacing: 12) {
            Image(systemName: "checkmark.seal.fill")
                .font(.title2)
                .foregroundStyle(.green)
            VStack(alignment: .leading, spacing: 3) {
                Text("Semua Bagian Sudah Lunas")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(.primary)
                Text("Total \(formatIDR(room.totalAmount)) terkonfirmasi. Pesanan otomatis masuk ke kasir dan dapur outlet.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
        }
        .padding(16)
        .background(Color.green.opacity(0.12))
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(Color.green.opacity(0.32), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private var inviteFriendsCard: some View {
        VStack(spacing: 12) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Ajak Teman Bayar (Web & iOS)")
                        .font(.subheadline.weight(.bold))
                    Text("Scan QR pakai kamera HP apa saja atau bagikan tautan ini")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Button(showInviteQR ? "Sembunyikan" : "Tampilkan QR") {
                    withAnimation(.easeInOut(duration: 0.2)) {
                        showInviteQR.toggle()
                    }
                }
                .font(.caption.weight(.bold))
                .foregroundStyle(room.accentColor)
            }

            if showInviteQR, let qrImage = makeSplitQRImage(from: room.shareUrl) {
                VStack(spacing: 8) {
                    Image(uiImage: qrImage)
                        .interpolation(.none)
                        .resizable()
                        .scaledToFit()
                        .frame(width: 185, height: 185)
                        .padding(12)
                        .background(Color.white)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .stroke(Color.secondary.opacity(0.2), lineWidth: 1)
                        )
                    Text("Kode Ruang: \(room.splitCode)")
                        .font(.caption.monospaced().weight(.bold))
                        .foregroundStyle(.secondary)
                }
            }

            HStack(spacing: 10) {
                if let shareURL = room.resolvedShareURL {
                    ShareLink(
                        item: shareURL,
                        subject: Text("Split Bill \(room.businessName)"),
                        message: Text("Yuk patungan bayar pesanan \(room.orderNumber) di \(room.businessName). Kode: \(room.splitCode)")
                    ) {
                        Label("Bagikan Link", systemImage: "paperplane.fill")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 10)
                            .background(room.accentColor)
                            .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
                    }
                }

                Button {
                    copyText(room.shareUrl, label: "Link")
                } label: {
                    Label(
                        copiedLabel == "Link" ? "Link Tersalin" : "Salin Link",
                        systemImage: copiedLabel == "Link" ? "checkmark" : "link"
                    )
                    .font(.caption.weight(.bold))
                    .foregroundStyle(.primary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(Color(.tertiarySystemFill))
                    .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(16)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private var sharesSectionCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Daftar Bagian Patungan")
                    .font(.subheadline.weight(.bold))
                Spacer()
                Text(room.splitMode.uppercased() == "BY_ITEM" ? "Per Item" : "Bagi Rata")
                    .font(.caption2.weight(.bold))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(Color(.tertiarySystemFill))
                    .clipShape(Capsule())
            }

            ForEach(room.shares) { share in
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .top, spacing: 10) {
                        ZStack {
                            Circle()
                                .fill(share.isPaid ? Color.green.opacity(0.15) : room.accentColor.opacity(0.14))
                                .frame(width: 34, height: 34)
                            if share.isPaid {
                                Image(systemName: "checkmark")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(.green)
                            } else {
                                Text("\(share.shareNumber)")
                                    .font(.caption.monospacedDigit().weight(.bold))
                                    .foregroundStyle(room.accentColor)
                            }
                        }

                        VStack(alignment: .leading, spacing: 3) {
                            HStack(spacing: 6) {
                                Text(share.label)
                                    .font(.subheadline.weight(.bold))
                                    .lineLimit(1)
                                Spacer()
                                Text(formatIDR(share.amount))
                                    .font(.subheadline.monospacedDigit().weight(.bold))
                                    .foregroundStyle(share.isPaid ? Color.green : Color.primary)
                            }

                            HStack(spacing: 6) {
                                Text(share.isPaid ? "Lunas" : "Belum Bayar")
                                    .font(.caption2.weight(.bold))
                                    .padding(.horizontal, 7)
                                    .padding(.vertical, 2)
                                    .background(share.isPaid ? Color.green.opacity(0.14) : Color.orange.opacity(0.15))
                                    .foregroundStyle(share.isPaid ? Color.green : Color.orange)
                                    .clipShape(Capsule())

                                if let payer = share.paidByName, !payer.isEmpty {
                                    Text(share.isPaid ? "oleh \(payer)" : "dipilih \(payer)")
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                }
                                if let pm = share.paymentMethod, !pm.isEmpty, share.isPaid {
                                    Text("· \(pm.uppercased())")
                                        .font(.caption2.monospaced())
                                        .foregroundStyle(.secondary)
                                }
                            }

                            if !share.items.isEmpty {
                                VStack(alignment: .leading, spacing: 2) {
                                    ForEach(Array(share.items.enumerated()), id: \.offset) { _, it in
                                        Text("\(Int(it.quantity))x \(it.name) (\(formatIDR(it.subtotal)))")
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    }
                                }
                                .padding(.top, 2)
                            }
                        }
                    }

                    if !share.isPaid && !room.allPaid {
                        Button {
                            selectingShare = share
                        } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "qrcode")
                                    .font(.caption.weight(.bold))
                                Text("Bayar Bagian Ini · \(formatIDR(share.amount))")
                                    .font(.caption.monospacedDigit().weight(.bold))
                            }
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 10)
                            .background(room.accentColor)
                            .clipShape(RoundedRectangle(cornerRadius: 11, style: .continuous))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(12)
                .background(Color(.tertiarySystemGroupedBackground))
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
        }
        .padding(16)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private var orderItemsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Rincian Pesanan (\(room.items.count) menu)")
                    .font(.subheadline.weight(.bold))
                Spacer()
                Text(formatIDR(room.totalAmount))
                    .font(.subheadline.monospacedDigit().weight(.bold))
                    .foregroundStyle(room.accentColor)
            }
            Divider()
            ForEach(room.items) { item in
                HStack {
                    Text("\(Int(item.quantity))x \(item.productName)")
                        .font(.caption)
                    Spacer()
                    Text(formatIDR(item.subtotal))
                        .font(.caption.monospacedDigit().weight(.medium))
                        .foregroundStyle(.secondary)
                }
            }
        }
        .padding(16)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func copyText(_ value: String, label: String) {
        UIPasteboard.general.string = value
        copiedLabel = label
        let generator = UINotificationFeedbackGenerator()
        generator.notificationOccurred(.success)
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(1.8))
            if copiedLabel == label { copiedLabel = nil }
        }
    }

    private func refreshRoom(manual: Bool) async {
        if manual { isRefreshing = true }
        defer { if manual { isRefreshing = false } }
        do {
            let latest = try await MitraStoreAPI.shared.fetchSplitBillRoom(splitCode: room.splitCode)
            let prevPaid = room.paidCount
            room = latest
            onRoomUpdated?(latest)
            if latest.paidCount > prevPaid {
                let generator = UINotificationFeedbackGenerator()
                generator.notificationOccurred(.success)
                feedbackMessage = latest.allPaid
                    ? "Semua bagian sudah lunas. Pesanan diteruskan ke dapur."
                    : "\(latest.paidCount) dari \(latest.totalShares) bagian sudah lunas."
            } else if manual {
                feedbackMessage = "Status terbaru sudah diperbarui."
            }
        } catch {
            if manual && !MitraErrorSanitizer.isCancellation(error) {
                feedbackMessage = MitraErrorSanitizer.friendly(error, fallback: "Status belum dapat diperbarui saat ini.")
            }
        }
    }

    private func pollRoomLoop() async {
        while !Task.isCancelled && !room.allPaid {
            try? await Task.sleep(for: .seconds(3))
            if Task.isCancelled || room.allPaid { break }
            await refreshRoom(manual: false)
        }
    }
}

// MARK: - Select Payment Method for One Split Share

private struct SplitShareMethodSheet: View {
    let room: SplitBillRoomDTO
    let share: SplitBillShareDTO
    let defaultPayerName: String?
    let onCharged: (ActiveSplitSharePayment) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var payerName: String
    @State private var selectedMethod: PaymentMethodChoice = .qris
    @State private var isCharging = false
    @State private var errorMessage: String?

    init(
        room: SplitBillRoomDTO,
        share: SplitBillShareDTO,
        defaultPayerName: String?,
        onCharged: @escaping (ActiveSplitSharePayment) -> Void
    ) {
        self.room = room
        self.share = share
        self.defaultPayerName = defaultPayerName
        self.onCharged = onCharged
        _payerName = State(initialValue: share.paidByName ?? defaultPayerName ?? "")
    }

    var body: some View {
        NavigationStack {
            List {
                Section("Bagian yang Dibayar") {
                    HStack {
                        Text("Bagian")
                            .foregroundStyle(.secondary)
                        Spacer()
                        Text(share.label)
                            .fontWeight(.semibold)
                    }
                    HStack {
                        Text("Nominal Patungan")
                            .foregroundStyle(.secondary)
                        Spacer()
                        Text(formatIDR(share.amount))
                            .font(.headline.monospacedDigit().weight(.bold))
                            .foregroundStyle(room.accentColor)
                    }
                }

                Section("Nama Pembayar (Opsional)") {
                    TextField("Contoh: Galang / Budi", text: $payerName)
                        .textInputAutocapitalization(.words)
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
                                    .foregroundStyle(isSelected ? room.accentColor : .secondary.opacity(0.5))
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
            .navigationTitle("Bayar Patungan")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Batal") { dismiss() }
                        .disabled(isCharging)
                }
            }
            .safeAreaInset(edge: .bottom) {
                Button {
                    Task { await startCharge() }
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
                                ? "Menyiapkan Tagihan..."
                                : "Bayar \(formatIDR(share.amount)) · \(selectedMethod.shortName)"
                        )
                    }
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(room.accentColor)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .disabled(isCharging)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
                .background(.ultraThinMaterial)
                .overlay(alignment: .top) { Divider() }
            }
        }
    }

    private func startCharge() async {
        isCharging = true
        errorMessage = nil
        defer { isCharging = false }
        do {
            let charge = try await MitraStoreAPI.shared.chargeSplitBillShare(
                splitCode: room.splitCode,
                shareId: share.id,
                paymentMethod: selectedMethod,
                payerName: payerName
            )
            onCharged(
                ActiveSplitSharePayment(
                    splitCode: room.splitCode,
                    storeName: room.businessName,
                    orderNumber: room.orderNumber,
                    share: share,
                    method: selectedMethod,
                    charge: charge
                )
            )
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return }
            errorMessage = MitraErrorSanitizer.friendly(
                error,
                fallback: "Tagihan untuk bagian ini belum dapat dibuat. Silakan coba lagi."
            )
        }
    }
}

// MARK: - Native QRIS / VA Payment Sheet for One Split Share

private struct SplitShareCorePaymentSheet: View {
    let payment: ActiveSplitSharePayment
    let accentColor: Color
    let onPaid: (SplitBillRoomDTO) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var remainingSeconds = 1800
    @State private var isChecking = false
    @State private var statusFeedback: String?
    @State private var copiedLabel: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    amountCard

                    if payment.method == .qris {
                        qrisCard
                    } else {
                        vaCard
                    }

                    guideCard
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)
                .padding(.bottom, 24)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Bayar \(payment.share.label)")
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
                        Text(statusFeedback ?? "Mengecek status pembayaran otomatis...")
                            .font(.caption.weight(.medium))
                            .foregroundStyle(.secondary)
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
                .overlay(alignment: .top) { Divider() }
            }
            .task {
                await pollLoop()
            }
        }
    }

    private var formattedCountdown: String {
        let mins = max(0, remainingSeconds) / 60
        let secs = max(0, remainingSeconds) % 60
        return String(format: "%02d:%02d", mins, secs)
    }

    private var amountCard: some View {
        VStack(spacing: 10) {
            HStack {
                PaymentLogoBadge(method: payment.method, width: 64, height: 34)
                VStack(alignment: .leading, spacing: 2) {
                    Text(payment.storeName)
                        .font(.subheadline.weight(.bold))
                        .lineLimit(1)
                    Text("\(payment.orderNumber) · \(payment.share.label)")
                        .font(.caption2.monospaced().weight(.semibold))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer()
                HStack(spacing: 4) {
                    Image(systemName: "clock.fill").font(.caption2)
                    Text(formattedCountdown).font(.caption.monospacedDigit().weight(.bold))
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
                    Text("Nominal Bagian Ini")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Text(formatIDR(payment.share.amount))
                        .font(.title.monospacedDigit().weight(.bold))
                        .foregroundStyle(accentColor)
                }
                Spacer()
                Button {
                    copyValue(String(Int(payment.share.amount.rounded())), label: "Nominal")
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

            if let qrStr = payment.charge.qrString,
               let qrImage = makeSplitQRImage(from: qrStr) {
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
                    preview: SharePreview("QRIS Split \(payment.share.label)", image: Image(uiImage: qrImage))
                ) {
                    Label("Simpan / Bagikan Gambar QRIS", systemImage: "square.and.arrow.down")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(accentColor)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(accentColor.opacity(0.10))
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            } else if let qrURLStr = payment.charge.qrCodeUrl, let qrURL = URL(string: qrURLStr) {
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
            if let va = payment.charge.vaNumbers?.first {
                Text("Nomor Virtual Account (\(va.bank.uppercased()))")
                    .font(.caption.weight(.semibold))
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
            } else if let billKey = payment.charge.billKey {
                if let billerCode = payment.charge.billerCode {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Kode Perusahaan (Biller Code)")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            Text(billerCode)
                                .font(.headline.monospaced().weight(.bold))
                        }
                        Spacer()
                        Button(copiedLabel == "Biller" ? "Tersalin" : "Salin") {
                            copyValue(billerCode, label: "Biller")
                        }
                        .font(.caption.weight(.bold))
                        .foregroundStyle(accentColor)
                    }
                    Divider()
                }
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Kode Pembayaran (Bill Key)")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        Text(billKey)
                            .font(.title3.monospaced().weight(.bold))
                    }
                    Spacer()
                    Button(copiedLabel == "BillKey" ? "Tersalin" : "Salin") {
                        copyValue(billKey, label: "BillKey")
                    }
                    .font(.caption.weight(.bold))
                    .foregroundStyle(accentColor)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private var guideCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Cara Pembayaran")
                .font(.subheadline.weight(.bold))
            Text("1. Selesaikan pembayaran sesuai nominal bagian ini menggunakan aplikasi bank atau e-wallet Anda.")
                .font(.caption)
                .foregroundStyle(.secondary)
            Text("2. Setelah berhasil, status di Ruang Split Bill Anda dan semua teman (Web maupun iPhone) langsung berubah menjadi Lunas.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func copyValue(_ value: String, label: String) {
        UIPasteboard.general.string = value
        copiedLabel = label
        let generator = UINotificationFeedbackGenerator()
        generator.notificationOccurred(.success)
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(1.8))
            if copiedLabel == label { copiedLabel = nil }
        }
    }

    private func checkStatusManually() async {
        isChecking = true
        defer { isChecking = false }
        do {
            let res = try await MitraStoreAPI.shared.syncSplitBillSharePayment(
                splitCode: payment.splitCode,
                shareId: payment.share.id
            )
            if res.isSharePaid {
                let generator = UINotificationFeedbackGenerator()
                generator.notificationOccurred(.success)
                onPaid(res.room)
            } else {
                statusFeedback = "Pembayaran belum terdeteksi. Coba lagi sebentar setelah transfer."
            }
        } catch {
            if !MitraErrorSanitizer.isCancellation(error) {
                statusFeedback = MitraErrorSanitizer.friendly(error, fallback: "Status pembayaran belum dapat diperiksa.")
            }
        }
    }

    private func pollLoop() async {
        var tick = 0
        while !Task.isCancelled && remainingSeconds > 0 {
            try? await Task.sleep(for: .seconds(1))
            if Task.isCancelled { break }
            remainingSeconds -= 1
            tick += 1
            if tick % 3 == 0 {
                if let res = try? await MitraStoreAPI.shared.syncSplitBillSharePayment(
                    splitCode: payment.splitCode,
                    shareId: payment.share.id
                ), res.isSharePaid {
                    let generator = UINotificationFeedbackGenerator()
                    generator.notificationOccurred(.success)
                    onPaid(res.room)
                    return
                }
            }
        }
    }
}
