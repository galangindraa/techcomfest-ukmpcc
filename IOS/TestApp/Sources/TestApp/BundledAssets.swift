import SwiftUI
import UIKit

enum BundledAssetLoader {
    static func uiImage(folder: String, name: String, ext: String) -> UIImage? {
        let bundles: [Bundle] = [Bundle.module, Bundle.main]
        let subdirs: [String?] = [
            "Resources/\(folder)",
            folder,
            "Resources",
            nil,
        ]
        for bundle in bundles {
            for subdir in subdirs {
                if let url = bundle.url(forResource: name, withExtension: ext, subdirectory: subdir),
                   let img = UIImage(contentsOfFile: url.path) {
                    return img
                }
            }
        }
        return nil
    }
}

struct PaymentLogoBadge: View {
    let method: PaymentMethodChoice
    var width: CGFloat = 52
    var height: CGFloat = 30

    private var assetSpec: (name: String, ext: String) {
        switch method {
        case .qris: return ("qris", "jpg")
        case .bcaVA: return ("bca", "png")
        case .bniVA: return ("bni", "jpg")
        case .briVA: return ("bri", "png")
        case .mandiri: return ("mandiri", "png")
        }
    }

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(Color.white)
                .overlay(
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .stroke(Color.secondary.opacity(0.22), lineWidth: 1)
                )

            if let uiImg = BundledAssetLoader.uiImage(
                folder: "payments",
                name: assetSpec.name,
                ext: assetSpec.ext
            ) {
                Image(uiImage: uiImg)
                    .resizable()
                    .scaledToFit()
                    .padding(.horizontal, 6)
                    .padding(.vertical, 4)
            } else {
                Image(systemName: method.iconName)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(.primary)
            }
        }
        .frame(width: width, height: height)
    }
}

struct CourierLogoBadge: View {
    let courierCode: String
    let courierName: String

    private var matchedAsset: (name: String, ext: String)? {
        let joined = "\(courierCode) \(courierName)".lowercased()
        if joined.contains("gojek") || joined.contains("gosend") {
            return ("gojek", "png")
        }
        if joined.contains("grab") {
            return ("grab", "png")
        }
        return nil
    }

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(Color.white)
                .overlay(
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .stroke(Color.secondary.opacity(0.22), lineWidth: 1)
                )

            if let spec = matchedAsset,
               let uiImg = BundledAssetLoader.uiImage(folder: "couriers", name: spec.name, ext: spec.ext) {
                Image(uiImage: uiImg)
                    .resizable()
                    .scaledToFit()
                    .padding(4)
            } else {
                Image(systemName: "shippingbox.fill")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .frame(width: 40, height: 28)
    }
}

struct BundledHeroPhoto: View {
    let name: String
    let ext: String

    var body: some View {
        if let uiImg = BundledAssetLoader.uiImage(folder: "landing", name: name, ext: ext) {
            Image(uiImage: uiImg)
                .resizable()
                .scaledToFill()
        } else {
            LinearGradient(
                colors: [Color(red: 0.12, green: 0.14, blue: 0.18), Color(red: 0.25, green: 0.16, blue: 0.14)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
        }
    }
}

struct WhatsAppLogoView: View {
    enum Style {
        case badge
        case whiteGlyph
    }

    let style: Style
    let size: CGFloat

    var body: some View {
        let name = style == .badge ? "whatsapp" : "whatsapp-white"
        if let uiImg = BundledAssetLoader.uiImage(folder: "icons", name: name, ext: "png") {
            Image(uiImage: uiImg)
                .resizable()
                .scaledToFit()
                .frame(width: size, height: size)
        } else {
            Image(systemName: "message.fill")
                .font(.system(size: size * 0.6))
                .foregroundStyle(style == .badge ? Color(red: 0.15, green: 0.83, blue: 0.40) : .white)
                .frame(width: size, height: size)
        }
    }
}
