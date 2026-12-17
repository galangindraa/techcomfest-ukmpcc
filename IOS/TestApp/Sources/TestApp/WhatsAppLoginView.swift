import SwiftUI

struct WhatsAppLoginView: View {
    let slug: String?
    let accentColor: Color
    let onAuthenticated: (CustomerProfileDTO, String, [StoreVoucherDTO]?) -> Void

    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var scenePhase

    @State private var challenge: WALoginInitResponse?
    @State private var expiresAt: Date?
    @State private var remainingSeconds: Int = 0
    @State private var starting = false
    @State private var checking = false
    @State private var completed = false
    @State private var statusNote: String?
    @State private var errorNote: String?

    private let waGreen = Color(red: 0.08, green: 0.64, blue: 0.30)

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                headerCard

                if let active = challenge {
                    activeChallengeCard(active)
                } else {
                    howItWorksCard
                }

                if let note = statusNote {
                    HStack(alignment: .top, spacing: 8) {
                        Image(systemName: "info.circle.fill")
                            .foregroundStyle(.orange)
                            .padding(.top, 1)
                        Text(note)
                            .font(.caption)
                            .foregroundStyle(.primary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .padding(12)
                    .background(Color.orange.opacity(0.12))
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                if let err = errorNote {
                    HStack(alignment: .top, spacing: 8) {
                        Image(systemName: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                            .padding(.top, 1)
                        Text(err)
                            .font(.caption)
                            .foregroundStyle(.red)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .padding(12)
                    .background(Color.red.opacity(0.10))
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                memberBenefitsCard
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, 24)
        }
        .background(Color(.systemGroupedBackground))
        .safeAreaInset(edge: .bottom) {
            bottomActionBar
        }
        .task(id: challenge?.challengeId) {
            guard challenge != nil else { return }
            await runPollingLoop()
        }
        .onChange(of: scenePhase) { _, newPhase in
            if newPhase == .active, challenge != nil, !completed {
                Task { await checkStatus(manual: false) }
            }
        }
    }

    private var headerCard: some View {
        VStack(spacing: 10) {
            WhatsAppLogoView(style: .badge, size: 56)
            Text("Masuk atau daftar lewat WhatsApp")
                .font(.title3.weight(.semibold))
                .multilineTextAlignment(.center)
            Text("Tanpa kata sandi dan tanpa tunggu SMS OTP. Kirim satu pesan verifikasi ke WhatsApp MITRA.")
                .font(.caption)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding(18)
        .frame(maxWidth: .infinity)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Color.primary.opacity(0.08), lineWidth: 1)
        )
    }

    private var howItWorksCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Cara masuk")
                .font(.subheadline.weight(.semibold))
            stepRow(number: "1", text: "Ketuk tombol di bawah untuk membuka WhatsApp dengan pesan verifikasi otomatis.")
            stepRow(number: "2", text: "Kirim pesan tersebut ke nomor WhatsApp resmi MITRA.")
            stepRow(number: "3", text: "Kembali ke aplikasi ini lalu ketuk Refresh agar akun langsung aktif.")
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Color.primary.opacity(0.08), lineWidth: 1)
        )
    }

    private func activeChallengeCard(_ active: WALoginInitResponse) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                HStack(spacing: 6) {
                    WhatsAppLogoView(style: .badge, size: 18)
                    Text("Pesan Verifikasi WhatsApp")
                        .font(.subheadline.weight(.bold))
                }
                Spacer()
                Text(formattedCountdown)
                    .font(.caption.monospacedDigit().weight(.bold))
                    .padding(.horizontal, 9)
                    .padding(.vertical, 4)
                    .background(waGreen.opacity(0.14))
                    .foregroundStyle(waGreen)
                    .clipShape(Capsule())
            }

            Text(active.messageText)
                .font(.caption)
                .foregroundStyle(.primary)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(12)
                .background(Color(.tertiarySystemBackground))
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

            HStack(spacing: 8) {
                Circle()
                    .fill(waGreen)
                    .frame(width: 8, height: 8)
                Text("Menunggu pesan WhatsApp Anda terkirim... otomatis dicek saat Anda kembali.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private var memberBenefitsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Keuntungan Akun Member MITRA")
                .font(.subheadline.weight(.bold))

            benefitRow(
                icon: "globe",
                title: "1 Akun untuk Semua Kedai",
                subtitle: "Masuk sekali saja, otomatis aktif di seluruh outlet MITRA tanpa login ulang."
            )
            benefitRow(
                icon: "star.circle.fill",
                title: "Poin & Voucher Terpisah per Kedai",
                subtitle: "Kumpulkan poin loyalitas dan klaim promo eksklusif di masing-masing kedai favorit."
            )
            benefitRow(
                icon: "clock.arrow.circlepath",
                title: "Riwayat & Status Pesanan Real-Time",
                subtitle: "Pantau antrean dapur, kurir pengantaran, dan struk belanja kapan saja."
            )
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    @ViewBuilder
    private var bottomActionBar: some View {
        VStack(spacing: 10) {
            if let active = challenge {
                Button {
                    if let url = URL(string: active.waUrl) {
                        openURL(url)
                    }
                } label: {
                    HStack(spacing: 8) {
                        WhatsAppLogoView(style: .whiteGlyph, size: 20)
                        Text("Buka WhatsApp & Kirim Pesan")
                            .font(.subheadline.weight(.bold))
                    }
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 13)
                    .background(waGreen)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                Button {
                    Task { await checkStatus(manual: true) }
                } label: {
                    HStack(spacing: 8) {
                        if checking {
                            ProgressView()
                                .tint(accentColor)
                        } else {
                            Image(systemName: "arrow.clockwise")
                        }
                        Text(checking ? "Memeriksa Verifikasi..." : "Refresh & Lanjutkan Login")
                            .font(.subheadline.weight(.bold))
                    }
                    .foregroundStyle(accentColor)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 12)
                    .background(Color(.secondarySystemGroupedBackground))
                    .overlay(
                        RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .stroke(accentColor, lineWidth: 1.5)
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .disabled(checking)

                Button {
                    Task { await startChallenge() }
                } label: {
                    Text("Buat kode verifikasi baru")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                }
                .disabled(starting)
            } else {
                Button {
                    Task { await startChallenge() }
                } label: {
                    HStack(spacing: 8) {
                        if starting {
                            ProgressView()
                                .tint(.white)
                        } else {
                            WhatsAppLogoView(style: .whiteGlyph, size: 22)
                        }
                        Text(starting ? "Menyiapkan WhatsApp..." : "Masuk / Daftar via WhatsApp")
                            .font(.headline.weight(.bold))
                    }
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(waGreen)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .disabled(starting)

                Text("Nomor WhatsApp Anda hanya digunakan untuk verifikasi akun & info pesanan.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 10)
        .padding(.bottom, 10)
        .background(.ultraThinMaterial)
        .overlay(alignment: .top) {
            Divider()
        }
    }

    private func stepRow(number: String, text: String) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Text(number)
                .font(.caption2.monospacedDigit().weight(.semibold))
                .foregroundStyle(.white)
                .frame(width: 20, height: 20)
                .background(waGreen)
                .clipShape(Circle())
            Text(text)
                .font(.caption)
                .foregroundStyle(.primary)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func benefitRow(icon: String, title: String, subtitle: String) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: icon)
                .font(.subheadline)
                .foregroundStyle(waGreen)
                .frame(width: 24, height: 24)
                .background(waGreen.opacity(0.12))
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

    private var formattedCountdown: String {
        let m = remainingSeconds / 60
        let s = remainingSeconds % 60
        return String(format: "%02d:%02d", m, s)
    }

    private func startChallenge() async {
        starting = true
        errorNote = nil
        statusNote = nil
        completed = false
        defer { starting = false }

        do {
            let res = try await MitraStoreAPI.shared.initWhatsAppLogin(slug: slug)
            challenge = res
            let ttl = max(60, res.expiresInSeconds)
            expiresAt = Date().addingTimeInterval(TimeInterval(ttl))
            remainingSeconds = ttl
            if let url = URL(string: res.waUrl) {
                openURL(url)
            }
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return }
            errorNote = MitraErrorSanitizer.friendly(
                error,
                fallback: "Gagal menyiapkan login WhatsApp. Silakan coba lagi sebentar."
            )
        }
    }

    private func runPollingLoop() async {
        var tickCounter = 0
        while !Task.isCancelled && !completed {
            if let exp = expiresAt {
                let left = max(0, Int(exp.timeIntervalSinceNow.rounded(.up)))
                remainingSeconds = left
                if left <= 0 {
                    challenge = nil
                    statusNote = "Kode login sudah kedaluwarsa. Silakan buat kode baru."
                    return
                }
            }

            if tickCounter > 0 && tickCounter % 3 == 0 && scenePhase == .active {
                await checkStatus(manual: false)
            }
            tickCounter += 1

            try? await Task.sleep(nanoseconds: 1_000_000_000)
        }
    }

    private func checkStatus(manual: Bool) async {
        guard let active = challenge, !completed else { return }
        if manual {
            checking = true
            statusNote = nil
            errorNote = nil
        }
        defer {
            if manual { checking = false }
        }

        do {
            let res = try await MitraStoreAPI.shared.checkWhatsAppLoginStatus(
                challengeId: active.challengeId,
                slug: slug
            )
            if res.status == "VERIFIED", let customer = res.customer, let token = res.token {
                completed = true
                onAuthenticated(customer, token, res.vouchers)
                return
            }
            if res.status == "EXPIRED" {
                challenge = nil
                statusNote = "Kode login sudah kedaluwarsa. Silakan buat kode baru."
                return
            }
            if manual {
                statusNote = res.message ?? "Pesan WhatsApp belum terdeteksi. Pastikan sudah menekan Kirim di WhatsApp lalu ketuk Refresh."
            }
        } catch {
            if MitraErrorSanitizer.isCancellation(error) { return }
            if manual {
                errorNote = MitraErrorSanitizer.friendly(
                    error,
                    fallback: "Belum dapat memeriksa status login saat ini."
                )
            }
        }
    }
}
