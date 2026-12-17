import SwiftUI

struct VoucherKamuContent: View {
    @ObservedObject var session: StoreSessionViewModel
    let onVoucherSelected: (StoreVoucherDTO) -> Void
    let onBackToMenu: (() -> Void)?

    @State private var manualCode = ""
    @State private var applyingCode: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            voucherHeroCard

            if let appliedCode = session.appliedVoucherCode {
                activeVoucherStrip(code: appliedCode)
            }

            if session.vouchers.isEmpty {
                emptyVoucherCard
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text("Voucher tersedia (\(session.vouchers.count))")
                            .font(.subheadline.weight(.semibold))
                        Spacer()
                        Text("Ketuk untuk langsung pakai")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }

                    ForEach(session.vouchers) { voucher in
                        let isSelected = session.appliedVoucherCode?.uppercased() == voucher.code.uppercased()
                        VoucherTicketCard(
                            voucher: voucher,
                            accentColor: session.accentColor,
                            currentSubtotal: session.subtotal,
                            isSelected: isSelected,
                            isApplying: applyingCode == voucher.code
                        ) {
                            Task {
                                applyingCode = voucher.code
                                await session.selectVoucherFromCard(voucher)
                                applyingCode = nil
                                onVoucherSelected(voucher)
                            }
                        }
                    }
                }
            }

            manualCodeCard
        }
    }

    private var voucherHeroCard: some View {
        HStack(alignment: .top, spacing: 12) {
            ZStack {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(session.accentColor.opacity(0.12))
                    .frame(width: 44, height: 44)
                Image(systemName: "ticket")
                    .font(.title3.weight(.medium))
                    .foregroundStyle(session.accentColor)
            }

            VStack(alignment: .leading, spacing: 4) {
                Text(
                    session.vouchers.isEmpty
                        ? "Promo \(session.storefront?.businessName ?? session.storeSummary.businessName)"
                        : "\(session.vouchers.count) voucher siap dipakai"
                )
                .font(.headline.weight(.semibold))
                .foregroundStyle(.primary)

                Text("Ketuk kartu voucher di bawah agar potongan langsung diterapkan ke keranjang Anda.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(16)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Color.primary.opacity(0.08), lineWidth: 1)
        )
    }

    private func activeVoucherStrip(code: String) -> some View {
        HStack(spacing: 10) {
            Image(systemName: "checkmark.circle.fill")
                .font(.body)
                .foregroundStyle(.green)

            VStack(alignment: .leading, spacing: 2) {
                Text("Voucher aktif: \(code)")
                    .font(.subheadline.weight(.semibold))
                if session.effectiveDiscount > 0 {
                    Text("Hemat \(formatIDR(session.effectiveDiscount)) di pesanan ini")
                        .font(.caption)
                        .foregroundStyle(.green)
                } else if let note = session.voucherStatusMessage, !note.isEmpty {
                    Text(note)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                } else {
                    Text("Otomatis diterapkan saat belanja memenuhi syarat")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }

            Spacer()

            Button("Hapus") {
                session.removeVoucher()
            }
            .font(.caption.weight(.semibold))
            .foregroundStyle(.red)
        }
        .padding(12)
        .background(Color(.secondarySystemGroupedBackground))
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(Color.green.opacity(0.45), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private var emptyVoucherCard: some View {
        VStack(spacing: 10) {
            Image(systemName: "ticket")
                .font(.title2)
                .foregroundStyle(.secondary)
            Text("Belum ada voucher publik aktif")
                .font(.subheadline.weight(.semibold))
            Text("Cek kembali promo dari \(session.storefront?.businessName ?? session.storeSummary.businessName) atau masukkan kode promo khusus di bawah.")
                .font(.caption)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)

            if let onBackToMenu {
                Button {
                    onBackToMenu()
                } label: {
                    Text("Lihat menu")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .background(session.accentColor)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
                .padding(.top, 4)
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Color.primary.opacity(0.08), lineWidth: 1)
        )
    }

    private var manualCodeCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Punya kode promo khusus?")
                .font(.caption.weight(.medium))
                .foregroundStyle(.secondary)
            HStack(spacing: 8) {
                TextField("Kode promo", text: $manualCode)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(Color(.tertiarySystemBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                Button {
                    let clean = manualCode.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !clean.isEmpty else { return }
                    Task {
                        applyingCode = clean
                        await session.applyVoucher(code: clean)
                        applyingCode = nil
                        manualCode = ""
                    }
                } label: {
                    Text("Pakai")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .background(manualCode.trimmingCharacters(in: .whitespaces).isEmpty ? Color.secondary.opacity(0.4) : session.accentColor)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
                .disabled(manualCode.trimmingCharacters(in: .whitespaces).isEmpty || applyingCode != nil)
            }
        }
        .padding(16)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(Color.primary.opacity(0.08), lineWidth: 1)
        )
    }
}

private struct VoucherTicketCard: View {
    let voucher: StoreVoucherDTO
    let accentColor: Color
    let currentSubtotal: Double
    let isSelected: Bool
    let isApplying: Bool
    let onTap: () -> Void

    private var minReq: Double { voucher.minOrder ?? 0 }
    private var missingAmount: Double { max(0, minReq - currentSubtotal) }
    private var isEligibleNow: Bool { currentSubtotal > 0 && missingAmount <= 0 }

    var body: some View {
        Button(action: onTap) {
            HStack(spacing: 0) {
                VStack(spacing: 2) {
                    Text(voucher.shortBadgeValue)
                        .font(.headline.monospacedDigit().weight(.bold))
                        .foregroundStyle(.white)
                        .minimumScaleFactor(0.75)
                        .lineLimit(1)
                    Text(voucher.isPercent ? "Diskon" : "Potongan")
                        .font(.caption2.weight(.medium))
                        .foregroundStyle(.white.opacity(0.9))
                }
                .frame(width: 88)
                .frame(maxHeight: .infinity)
                .padding(.vertical, 16)
                .background(isSelected ? Color(red: 0.08, green: 0.55, blue: 0.27) : accentColor)

                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .top, spacing: 8) {
                        Text(voucher.title)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.primary)
                            .multilineTextAlignment(.leading)
                            .lineLimit(2)
                        Spacer(minLength: 4)
                        if isApplying {
                            ProgressView()
                                .controlSize(.small)
                        } else if isSelected {
                            Label("Dipakai", systemImage: "checkmark")
                                .font(.caption2.weight(.semibold))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                                .background(Color.green.opacity(0.14))
                                .foregroundStyle(Color(red: 0.08, green: 0.55, blue: 0.27))
                                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        } else {
                            Text("Pakai")
                                .font(.caption2.weight(.semibold))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 4)
                                .background(accentColor)
                                .foregroundStyle(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        }
                    }

                    if let desc = voucher.description, !desc.isEmpty {
                        Text(desc)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                    }

                    HStack(spacing: 8) {
                        Text(voucher.code)
                            .font(.caption2.monospaced().weight(.medium))
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Color(.tertiarySystemFill))
                            .foregroundStyle(.primary)
                            .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))

                        if minReq > 0 {
                            Text("Min. \(formatIDR(minReq))")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        } else {
                            Text("Tanpa minimal belanja")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                    }

                    if (voucher.maxDiscount ?? 0) > 0 && voucher.isPercent || currentSubtotal > 0 {
                        HStack(spacing: 8) {
                            if let maxDisc = voucher.maxDiscount, maxDisc > 0, voucher.isPercent {
                                Text("Maks. \(formatIDR(maxDisc))")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                            }

                            if currentSubtotal > 0 {
                                if isEligibleNow {
                                    Text("Siap potong otomatis")
                                        .font(.caption2.weight(.medium))
                                        .foregroundStyle(Color(red: 0.08, green: 0.55, blue: 0.27))
                                } else {
                                    Text("Tambah \(formatIDR(missingAmount)) lagi")
                                        .font(.caption2.weight(.medium))
                                        .foregroundStyle(.orange)
                                }
                            }
                        }
                    }
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .background(Color(.secondarySystemGroupedBackground))
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(isSelected ? Color(red: 0.08, green: 0.55, blue: 0.27) : Color.primary.opacity(0.08), lineWidth: isSelected ? 1.5 : 1)
            )
        }
        .buttonStyle(.plain)
    }
}

struct VoucherKamuSheet: View {
    @ObservedObject var session: StoreSessionViewModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VoucherKamuContent(
                    session: session,
                    onVoucherSelected: { _ in
                        dismiss()
                    },
                    onBackToMenu: {
                        dismiss()
                    }
                )
                .padding(16)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Voucher Kamu")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Tutup") { dismiss() }
                }
            }
            .task {
                await session.loadVouchers()
            }
        }
    }
}
