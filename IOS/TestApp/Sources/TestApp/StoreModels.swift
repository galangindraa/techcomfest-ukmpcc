import Foundation
import SwiftUI

enum MitraAppConfig {
    static let baseWebURL = URL(string: "https://frontend-zeta-one-lkftmiwcdb.vercel.app")!
    static let apiBaseURL = URL(string: "https://frontend-zeta-one-lkftmiwcdb.vercel.app/api/v1")!
}

// MARK: - Formatting & Color Helpers

func formatIDR(_ amount: Double) -> String {
    let rounded = Int(amount.rounded())
    let formatter = NumberFormatter()
    formatter.numberStyle = .decimal
    formatter.groupingSeparator = "."
    formatter.locale = Locale(identifier: "id_ID")
    let numStr = formatter.string(from: NSNumber(value: rounded)) ?? "\(rounded)"
    return "Rp \(numStr)"
}

extension Color {
    init?(hexString: String?) {
        guard let raw = hexString?.trimmingCharacters(in: .whitespacesAndNewlines),
              !raw.isEmpty else {
            return nil
        }
        let hex = raw.hasPrefix("#") ? String(raw.dropFirst()) : raw
        guard hex.count == 6, let value = UInt64(hex, radix: 16) else {
            return nil
        }
        let r = Double((value >> 16) & 0xFF) / 255.0
        let g = Double((value >> 8) & 0xFF) / 255.0
        let b = Double(value & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: 1.0)
    }
}

func resolveStoreAssetURL(_ raw: String?) -> URL? {
    guard let trimmed = raw?.trimmingCharacters(in: .whitespacesAndNewlines),
          !trimmed.isEmpty else {
        return nil
    }
    if trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://") {
        return URL(string: trimmed)
    }
    let cleaned = trimmed.hasPrefix("/") ? String(trimmed.dropFirst()) : trimmed
    return MitraAppConfig.baseWebURL.appendingPathComponent(cleaned)
}

// MARK: - Error Decoding & Friendly Sanitizer

struct APIErrorEnvelope: Decodable {
    struct InnerError: Decodable {
        let code: String?
        let message: String?
    }
    struct ValidationDetailItem: Decodable {
        let msg: String?
    }

    let error: InnerError?
    let detail: String?
    let message: String?

    enum CodingKeys: String, CodingKey {
        case error, detail, message
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.error = try? container.decodeIfPresent(InnerError.self, forKey: .error)
        self.message = try? container.decodeIfPresent(String.self, forKey: .message)
        if let detailStr = try? container.decodeIfPresent(String.self, forKey: .detail) {
            self.detail = detailStr
        } else if let detailArr = try? container.decodeIfPresent([ValidationDetailItem].self, forKey: .detail) {
            self.detail = detailArr.compactMap(\.msg).first
        } else {
            self.detail = nil
        }
    }
}

enum MitraAPIError: LocalizedError {
    case cancelled
    case network(String)
    case server(statusCode: Int, message: String)
    case decoding(String)

    var errorDescription: String? {
        switch self {
        case .cancelled:
            return nil
        case .network(let msg):
            return msg
        case .server(_, let msg):
            return msg
        case .decoding(let msg):
            return msg
        }
    }
}

enum MitraErrorSanitizer {
    private static let technicalMarkers: [String] = [
        "not found",
        "internal server error",
        "a server error has occurred",
        "method not allowed",
        "bad gateway",
        "service unavailable",
        "gateway timeout",
        "function_invocation_failed",
        "unauthorized",
        "forbidden",
        "bad request",
        "unprocessable entity",
        "too many requests",
        "request failed",
        "status code",
        "http 4",
        "http 5",
        "(http",
        "failed to fetch",
        "network error",
        "unexpected token",
        "traceback",
        "syntaxerror",
        "typeerror",
        "valueerror",
        "keyerror",
        "nameerror",
        "sqlalchemy",
        "pymysql",
        "asyncmy",
        "nsurlerror",
        "cfnetwork",
        "aswebauthenticationsession",
        "the operation couldn",
        "data couldn't be read",
        "couldn't be read",
        "format data dari server",
        "terjadi kesalahan server",
        "could not connect to the server",
        "the internet connection appears to be offline",
        "the request timed out",
        "a server with the specified hostname",
        "field required",
        "input should be",
        "value is not a valid",
        "string should have",
    ]

    static func isTechnicalMessage(_ raw: String) -> Bool {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return true }
        let lower = trimmed.lowercased()
        if lower.hasPrefix("<!doctype") || lower.hasPrefix("<html") || lower.contains("</html>") {
            return true
        }
        if lower.range(of: #"\b(400|401|403|404|405|408|422|429|500|502|503|504)\b"#, options: .regularExpression) != nil {
            return true
        }
        for marker in technicalMarkers {
            if lower.contains(marker) {
                return true
            }
        }
        return false
    }

    static func message(forStatusCode code: Int, serverMessage: String? = nil, fallback: String? = nil) -> String {
        if let raw = serverMessage?.trimmingCharacters(in: .whitespacesAndNewlines),
           !raw.isEmpty,
           !isTechnicalMessage(raw) {
            return raw
        }

        if let fallback, !fallback.isEmpty {
            return fallback
        }

        switch code {
        case 400, 422:
            return "Data yang dimasukkan belum sesuai. Mohon periksa kembali."
        case 401:
            return "Sesi Anda telah berakhir. Silakan masuk kembali."
        case 403:
            return "Maaf, layanan ini belum tersedia saat ini."
        case 404:
            return "Data atau layanan tidak tersedia saat ini. Silakan coba lagi nanti."
        case 408, 504:
            return "Koneksi membutuhkan waktu terlalu lama. Silakan coba beberapa saat lagi."
        case 429:
            return "Terlalu banyak percobaan. Mohon tunggu sebentar lalu coba lagi."
        case 500...599:
            return "Layanan sedang sibuk sementara. Mohon coba beberapa saat lagi."
        default:
            return "Terjadi kendala sementara. Silakan coba lagi."
        }
    }

    static func isCancellation(_ error: Error) -> Bool {
        if error is CancellationError { return true }
        if case MitraAPIError.cancelled = error { return true }
        let nsErr = error as NSError
        if nsErr.domain == NSURLErrorDomain && nsErr.code == NSURLErrorCancelled {
            return true
        }
        return false
    }

    static func friendly(_ error: Error, fallback: String = "Terjadi kendala sementara. Silakan coba lagi.") -> String {
        if let apiErr = error as? MitraAPIError {
            switch apiErr {
            case .cancelled:
                return ""
            case .network(let msg):
                return isTechnicalMessage(msg) ? fallback : msg
            case .server(let code, let msg):
                return message(forStatusCode: code, serverMessage: msg, fallback: code == 404 ? fallback : nil)
            case .decoding(let msg):
                return isTechnicalMessage(msg) ? fallback : msg
            }
        }

        let nsErr = error as NSError
        if nsErr.domain == NSURLErrorDomain {
            switch nsErr.code {
            case NSURLErrorNotConnectedToInternet, NSURLErrorDataNotAllowed, NSURLErrorNetworkConnectionLost:
                return "Koneksi internet terputus. Periksa jaringan Anda lalu coba lagi."
            case NSURLErrorTimedOut:
                return "Koneksi terlalu lama. Silakan coba beberapa saat lagi."
            default:
                return "Tidak dapat terhubung saat ini. Periksa koneksi internet Anda dan coba lagi."
            }
        }

        let raw = error.localizedDescription
        return isTechnicalMessage(raw) ? fallback : raw
    }
}

// MARK: - Directory Models

struct StoreDirectoryItem: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let businessName: String
    let businessType: String
    let logoUrl: String?
    let promoBannerUrl: String?
    let storeAccentColor: String?
    let storeHours: String?
    let storeDescription: String?
    let businessAddress: String?
    let branchesCount: Int?
    let onlineStoreEnabled: Bool?
    let slug: String

    enum CodingKeys: String, CodingKey {
        case id
        case businessName = "business_name"
        case businessType = "business_type"
        case logoUrl = "logo_url"
        case promoBannerUrl = "promo_banner_url"
        case storeAccentColor = "store_accent_color"
        case storeHours = "store_hours"
        case storeDescription = "store_description"
        case businessAddress = "business_address"
        case branchesCount = "branches_count"
        case onlineStoreEnabled = "online_store_enabled"
        case slug
    }

    var resolvedLogoURL: URL? { resolveStoreAssetURL(logoUrl) }

    var shareURL: URL {
        MitraAppConfig.baseWebURL
            .appendingPathComponent("store")
            .appendingPathComponent(slug)
    }

    var displayTypeLabel: String {
        switch businessType.lowercased() {
        case "coffee_shop": return "Kedai Kopi"
        case "cafe": return "Kafe & Bistro"
        case "restaurant": return "Restoran"
        case "bakery": return "Bakery & Pastry"
        case "retail": return "Toko Ritel"
        default: return "Kuliner & Kopi"
        }
    }

    var accentColor: Color {
        Color(hexString: storeAccentColor) ?? Color(red: 0.86, green: 0.15, blue: 0.15)
    }

    var initialLetter: String {
        let first = businessName.trimmingCharacters(in: .whitespacesAndNewlines).first
        return first.map { String($0).uppercased() } ?? "M"
    }
}

enum StoreFilter: String, CaseIterable, Identifiable {
    case all = "Semua"
    case coffee = "Kedai Kopi"
    case favorites = "Favorit"

    var id: String { rawValue }
}

// MARK: - Storefront Payload Models

struct StoreBranchDTO: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let code: String?
    let address: String?
    let phoneNumber: String?
    let isMain: Bool?

    enum CodingKeys: String, CodingKey {
        case id, name, code, address
        case phoneNumber = "phone_number"
        case isMain = "is_main"
    }

    var displayName: String {
        let cleaned = name
            .replacingOccurrences(of: "(Pusat)", with: "", options: .caseInsensitive)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return cleaned.isEmpty ? name : cleaned
    }
}

struct StoreProductDTO: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let description: String?
    let category: String?
    let unit: String?
    let price: Double
    let imageUrl: String?
    let isAvailable: Bool?
    let available: Bool?
    let isDeliveryAvailable: Bool?
    let maxProducible: Int?

    enum CodingKeys: String, CodingKey {
        case id, name, description, category, unit, price, available
        case imageUrl = "image_url"
        case isAvailable = "is_available"
        case isDeliveryAvailable = "is_delivery_available"
        case maxProducible = "max_producible"
    }

    var resolvedImageURL: URL? { resolveStoreAssetURL(imageUrl) }

    var inStock: Bool {
        available ?? isAvailable ?? true
    }

    var canDeliver: Bool {
        isDeliveryAvailable ?? true
    }

    var isDrink: Bool {
        let c = (category ?? "").lowercased()
        let n = name.lowercased()
        return c.contains("minum") || c.contains("kopi") || c.contains("coffee")
            || c.contains("beverage") || c.contains("tea") || c.contains("drink")
            || n.contains("americano") || n.contains("latte") || n.contains("kopi")
            || n.contains("espresso") || n.contains("matcha")
    }
}

struct StorefrontPayload: Codable, Sendable {
    let businessName: String
    let logoUrl: String?
    let promoBannerUrl: String?
    let description: String?
    let address: String?
    let openingHours: String?
    let accentColorHex: String?
    let whatsapp: String?
    let paymentEnabled: Bool?
    let deliveryEnabled: Bool?
    let deliveryOriginArea: String?
    let activeVoucherCount: Int?
    let hasActiveVouchers: Bool?
    let selectedBranchId: String?
    let selectedBranchName: String?
    let branches: [StoreBranchDTO]?
    let products: [StoreProductDTO]

    enum CodingKeys: String, CodingKey {
        case businessName = "business_name"
        case logoUrl = "logo_url"
        case promoBannerUrl = "promo_banner_url"
        case description
        case address
        case openingHours = "opening_hours"
        case accentColorHex = "accent_color"
        case whatsapp
        case paymentEnabled = "payment_enabled"
        case deliveryEnabled = "delivery_enabled"
        case deliveryOriginArea = "delivery_origin_area"
        case activeVoucherCount = "active_voucher_count"
        case hasActiveVouchers = "has_active_vouchers"
        case selectedBranchId = "selected_branch_id"
        case selectedBranchName = "selected_branch_name"
        case branches
        case products
    }

    var accentColor: Color {
        Color(hexString: accentColorHex) ?? Color(red: 0.86, green: 0.15, blue: 0.15)
    }

    var resolvedLogoURL: URL? { resolveStoreAssetURL(logoUrl) }
    var resolvedBannerURL: URL? { resolveStoreAssetURL(promoBannerUrl) }
}

// MARK: - Cart

struct CartLineItem: Identifiable, Hashable, Sendable {
    let id: String
    let productId: String
    let name: String
    let price: Double
    var quantity: Int
    let imageUrl: String?
    let temperature: String?
    let sugar: String?
    let ice: String?
    let notes: String?
    let isDeliveryAvailable: Bool

    var customizationSummary: String? {
        let parts = [temperature, sugar, ice, notes]
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    var subtotal: Double {
        price * Double(quantity)
    }
}

// MARK: - Vouchers

struct StoreVoucherDTO: Codable, Identifiable, Hashable, Sendable {
    var id: String { code }
    let code: String
    let title: String
    let description: String?
    let discountType: String
    let discountValue: Double
    let minOrder: Double?
    let maxDiscount: Double?

    enum CodingKeys: String, CodingKey {
        case code, title, description
        case discountType = "discount_type"
        case discountValue = "discount_value"
        case minOrder = "min_order"
        case maxDiscount = "max_discount"
    }

    var isPercent: Bool {
        discountType.uppercased() == "PERCENT"
    }

    var shortBadgeValue: String {
        if isPercent {
            return "\(Int(discountValue.rounded()))%"
        }
        if discountValue >= 1000 && Int(discountValue.rounded()) % 1000 == 0 {
            return "Rp \(Int(discountValue.rounded()) / 1000)rb"
        }
        return formatIDR(discountValue)
    }

    var badgeSubtitle: String {
        isPercent ? "DISKON" : "POTONGAN"
    }
}

struct VoucherListResponse: Decodable, Sendable {
    let vouchers: [StoreVoucherDTO]
}

struct VoucherValidateResponse: Decodable, Sendable {
    let valid: Bool
    let code: String
    let title: String
    let discountAmount: Double
    let finalSubtotal: Double
    let message: String

    enum CodingKeys: String, CodingKey {
        case valid, code, title, message
        case discountAmount = "discount_amount"
        case finalSubtotal = "final_subtotal"
    }
}

// MARK: - Customer Member & Orders

struct CustomerProfileDTO: Codable, Sendable {
    let id: String
    let name: String
    let phone: String
    let email: String?
    let points: Int
    let membershipTier: String
    let totalOrders: Int?
    let totalSpent: Double?
    let joinedAt: String?

    enum CodingKeys: String, CodingKey {
        case id, name, phone, email, points
        case membershipTier = "membership_tier"
        case totalOrders = "total_orders"
        case totalSpent = "total_spent"
        case joinedAt = "joined_at"
    }
}

struct CustomerAuthResponse: Decodable, Sendable {
    let status: String
    let message: String
    let customer: CustomerProfileDTO
    let token: String
    let vouchers: [StoreVoucherDTO]?
}

struct CustomerProfileResponse: Decodable, Sendable {
    let status: String
    let customer: CustomerProfileDTO
    let vouchers: [StoreVoucherDTO]?
}

struct GlobalCustomerMeResponse: Decodable, Sendable {
    let status: String
    let customer: CustomerProfileDTO
}

struct WALoginInitResponse: Decodable, Sendable, Equatable {
    let status: String
    let challengeId: String
    let botPhone: String
    let messageText: String
    let waUrl: String
    let expiresInSeconds: Int

    enum CodingKeys: String, CodingKey {
        case status
        case challengeId = "challenge_id"
        case botPhone = "bot_phone"
        case messageText = "message_text"
        case waUrl = "wa_url"
        case expiresInSeconds = "expires_in_seconds"
    }
}

struct WALoginStatusResponse: Decodable, Sendable {
    let status: String
    let message: String?
    let customer: CustomerProfileDTO?
    let token: String?
    let vouchers: [StoreVoucherDTO]?
}

struct CustomerOtpRequestResponse: Decodable, Sendable {
    let status: String
    let message: String
    let phone: String
    let wahaSent: Bool?
    let devOtpCode: String?

    enum CodingKeys: String, CodingKey {
        case status, message, phone
        case wahaSent = "waha_sent"
        case devOtpCode = "dev_otp_code"
    }
}

struct GoogleAuthUrlResponse: Decodable, Sendable {
    let configured: Bool
    let authUrl: String?
    let redirectUri: String?
    let message: String?

    enum CodingKeys: String, CodingKey {
        case configured, message
        case authUrl = "auth_url"
        case redirectUri = "redirect_uri"
    }
}

struct GoogleProfileDTO: Decodable, Sendable {
    let name: String?
    let email: String?
}

struct GoogleCallbackResponse: Decodable, Sendable {
    let authScope: String?
    let businessSlug: String?
    let requiresPhoneVerification: Bool?
    let googleSignupToken: String?
    let googleProfile: GoogleProfileDTO?
    let customer: CustomerProfileDTO?
    let customerToken: String?
    let vouchers: [StoreVoucherDTO]?

    enum CodingKeys: String, CodingKey {
        case customer, vouchers
        case authScope = "auth_scope"
        case businessSlug = "business_slug"
        case requiresPhoneVerification = "requires_phone_verification"
        case googleSignupToken = "google_signup_token"
        case googleProfile = "google_profile"
        case customerToken = "customer_token"
    }
}

struct CustomerOrderItemDTO: Codable, Identifiable, Sendable {
    let id: String
    let productName: String
    let quantity: Double
    let subtotal: Double

    enum CodingKeys: String, CodingKey {
        case id
        case productName = "product_name"
        case quantity, subtotal
    }
}

struct CustomerOrderHistoryDTO: Codable, Identifiable, Sendable {
    let id: String
    let orderNumber: String
    let status: String
    let statusLabel: String?
    let paymentStatus: String?
    let totalAmount: Double
    let fulfillmentMethod: String?
    let tableNumber: String?
    let courierServiceName: String?
    let driverName: String?
    let trackingUrl: String?
    let splitCode: String?
    let splitMode: String?
    let createdAt: String
    let items: [CustomerOrderItemDTO]

    enum CodingKeys: String, CodingKey {
        case id, status, items
        case orderNumber = "order_number"
        case statusLabel = "status_label"
        case paymentStatus = "payment_status"
        case totalAmount = "total_amount"
        case fulfillmentMethod = "fulfillment_method"
        case tableNumber = "table_number"
        case courierServiceName = "courier_service_name"
        case driverName = "driver_name"
        case trackingUrl = "tracking_url"
        case splitCode = "split_code"
        case splitMode = "split_mode"
        case createdAt = "created_at"
    }
}

struct CustomerOrdersResponse: Decodable, Sendable {
    let status: String
    let activeOrders: [CustomerOrderHistoryDTO]
    let pastOrders: [CustomerOrderHistoryDTO]

    enum CodingKeys: String, CodingKey {
        case status
        case activeOrders = "active_orders"
        case pastOrders = "past_orders"
    }
}

// MARK: - Delivery

struct DeliveryAreaOption: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let postalCode: String?

    enum CodingKeys: String, CodingKey {
        case id, name
        case postalCode = "postal_code"
    }
}

struct DeliveryAreasResponse: Decodable, Sendable {
    let areas: [DeliveryAreaOption]
}

struct DeliveryRateOption: Codable, Identifiable, Hashable, Sendable {
    var id: String { "\(courierCode)-\(courierServiceCode)" }
    let courierCode: String
    let courierName: String
    let courierServiceCode: String
    let courierServiceName: String
    let duration: String?
    let price: Double

    enum CodingKeys: String, CodingKey {
        case duration, price
        case courierCode = "courier_code"
        case courierName = "courier_name"
        case courierServiceCode = "courier_service_code"
        case courierServiceName = "courier_service_name"
    }
}

struct DeliveryRatesResponse: Decodable, Sendable {
    let rates: [DeliveryRateOption]
}

// MARK: - Checkout & Core API Payment

enum PaymentMethodChoice: String, CaseIterable, Identifiable, Sendable {
    case qris = "qris"
    case bcaVA = "bca_va"
    case bniVA = "bni_va"
    case briVA = "bri_va"
    case mandiri = "mandiri"

    var id: String { rawValue }

    var title: String {
        switch self {
        case .qris: return "QRIS (GoPay, OVO, DANA, ShopeePay, M-Banking)"
        case .bcaVA: return "BCA Virtual Account"
        case .bniVA: return "BNI Virtual Account"
        case .briVA: return "BRI Virtual Account"
        case .mandiri: return "Mandiri Bill Payment"
        }
    }

    var shortName: String {
        switch self {
        case .qris: return "QRIS Instan"
        case .bcaVA: return "BCA VA"
        case .bniVA: return "BNI VA"
        case .briVA: return "BRI VA"
        case .mandiri: return "Mandiri"
        }
    }

    var iconName: String {
        switch self {
        case .qris: return "qrcode"
        default: return "building.columns.fill"
        }
    }
}

struct CreateOrderItemRequest: Encodable, Sendable {
    let productId: String
    let quantity: Int
    let notes: String?

    enum CodingKeys: String, CodingKey {
        case productId = "product_id"
        case quantity, notes
    }
}

struct CreateOrderRequest: Encodable, Sendable {
    let customerName: String
    let customerPhone: String
    let tableNumber: String?
    let branchId: String?
    let fulfillmentMethod: String
    let deliveryAddress: String?
    let deliveryAreaId: String?
    let deliveryPostalCode: String?
    let deliveryLatitude: Double?
    let deliveryLongitude: Double?
    let deliveryNote: String?
    let courierCompany: String?
    let courierType: String?
    let courierServiceName: String?
    let notes: String?
    let voucherCode: String?
    let items: [CreateOrderItemRequest]

    enum CodingKeys: String, CodingKey {
        case notes, items
        case customerName = "customer_name"
        case customerPhone = "customer_phone"
        case tableNumber = "table_number"
        case branchId = "branch_id"
        case fulfillmentMethod = "fulfillment_method"
        case deliveryAddress = "delivery_address"
        case deliveryAreaId = "delivery_area_id"
        case deliveryPostalCode = "delivery_postal_code"
        case deliveryLatitude = "delivery_latitude"
        case deliveryLongitude = "delivery_longitude"
        case deliveryNote = "delivery_note"
        case courierCompany = "courier_company"
        case courierType = "courier_type"
        case courierServiceName = "courier_service_name"
        case voucherCode = "voucher_code"
    }
}

struct CreateOrderResponse: Decodable, Sendable {
    let id: String
    let orderNumber: String
    let accessToken: String
    let totalAmount: Double
    let shippingFee: Double?
    let fulfillmentMethod: String?
    let status: String

    enum CodingKeys: String, CodingKey {
        case id, status
        case orderNumber = "order_number"
        case accessToken = "access_token"
        case totalAmount = "total_amount"
        case shippingFee = "shipping_fee"
        case fulfillmentMethod = "fulfillment_method"
    }
}

struct VirtualAccountInfo: Decodable, Identifiable, Sendable {
    var id: String { "\(bank)-\(vaNumber)" }
    let bank: String
    let vaNumber: String

    enum CodingKeys: String, CodingKey {
        case bank
        case vaNumber = "va_number"
    }
}

struct CoreApiChargeResponse: Decodable, Sendable {
    let paymentId: String
    let orderId: String
    let paymentType: String
    let paymentMethod: String
    let status: String
    let amount: Double
    let currency: String
    let qrCodeUrl: String?
    let qrString: String?
    let vaNumbers: [VirtualAccountInfo]?
    let billKey: String?
    let billerCode: String?
    let expiryTime: String?

    enum CodingKeys: String, CodingKey {
        case status, amount, currency
        case paymentId = "payment_id"
        case orderId = "order_id"
        case paymentType = "payment_type"
        case paymentMethod = "payment_method"
        case qrCodeUrl = "qr_code_url"
        case qrString = "qr_string"
        case vaNumbers = "va_numbers"
        case billKey = "bill_key"
        case billerCode = "biller_code"
        case expiryTime = "expiry_time"
    }
}

struct OrderStatusResponse: Decodable, Sendable {
    let id: String
    let orderNumber: String
    let status: String
    let paymentStatus: String
    let totalAmount: Double
    let fulfillmentMethod: String?
    let courierServiceName: String?
    let driverName: String?
    let trackingUrl: String?

    enum CodingKeys: String, CodingKey {
        case id, status
        case orderNumber = "order_number"
        case paymentStatus = "payment_status"
        case totalAmount = "total_amount"
        case fulfillmentMethod = "fulfillment_method"
        case courierServiceName = "courier_service_name"
        case driverName = "driver_name"
        case trackingUrl = "tracking_url"
    }

    var isPaid: Bool {
        status == "CONFIRMED" || status == "PREPARING" || paymentStatus == "SUCCESS"
    }
}

// MARK: - Cross-Platform Split Bill Models

struct SplitBillShareItemDTO: Codable, Hashable, Sendable {
    let name: String
    let quantity: Double
    let subtotal: Double
}

struct SplitBillShareDTO: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let shareNumber: Int
    let label: String
    let amount: Double
    let items: [SplitBillShareItemDTO]
    let status: String
    let paymentMethod: String?
    let paidByName: String?
    let paidAt: String?

    enum CodingKeys: String, CodingKey {
        case id, label, amount, items, status
        case shareNumber = "share_number"
        case paymentMethod = "payment_method"
        case paidByName = "paid_by_name"
        case paidAt = "paid_at"
    }

    var isPaid: Bool {
        status.uppercased() == "PAID"
    }
}

struct SplitBillOrderItemDTO: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let productName: String
    let quantity: Double
    let unit: String?
    let unitPrice: Double
    let subtotal: Double

    enum CodingKeys: String, CodingKey {
        case id, quantity, unit, subtotal
        case productName = "product_name"
        case unitPrice = "unit_price"
    }
}

struct SplitBillRoomDTO: Codable, Identifiable, Hashable, Sendable {
    var id: String { splitCode }

    let splitCode: String
    let splitMode: String
    let shareUrl: String
    let deepLinkUrl: String
    let orderId: String
    let orderNumber: String
    let orderStatus: String
    let paymentStatus: String
    let customerName: String
    let fulfillmentMethod: String?
    let tableLabel: String?
    let branchId: String?
    let branchName: String?
    let businessSlug: String
    let businessName: String
    let logoUrl: String?
    let accentColorHex: String?
    let totalAmount: Double
    let paidAmount: Double
    let remainingAmount: Double
    let paidCount: Int
    let totalShares: Int
    let allPaid: Bool
    let createdAt: String?
    let items: [SplitBillOrderItemDTO]
    let shares: [SplitBillShareDTO]

    enum CodingKeys: String, CodingKey {
        case items, shares
        case splitCode = "split_code"
        case splitMode = "split_mode"
        case shareUrl = "share_url"
        case deepLinkUrl = "deep_link_url"
        case orderId = "order_id"
        case orderNumber = "order_number"
        case orderStatus = "order_status"
        case paymentStatus = "payment_status"
        case customerName = "customer_name"
        case fulfillmentMethod = "fulfillment_method"
        case tableLabel = "table_label"
        case branchId = "branch_id"
        case branchName = "branch_name"
        case businessSlug = "business_slug"
        case businessName = "business_name"
        case logoUrl = "logo_url"
        case accentColorHex = "accent_color"
        case totalAmount = "total_amount"
        case paidAmount = "paid_amount"
        case remainingAmount = "remaining_amount"
        case paidCount = "paid_count"
        case totalShares = "total_shares"
        case allPaid = "all_paid"
        case createdAt = "created_at"
    }

    var accentColor: Color {
        Color(hexString: accentColorHex) ?? Color(red: 0.86, green: 0.15, blue: 0.15)
    }

    var resolvedShareURL: URL? {
        URL(string: shareUrl)
    }

    var progressFraction: Double {
        guard totalShares > 0 else { return 0 }
        return min(1.0, max(0.0, Double(paidCount) / Double(totalShares)))
    }
}

struct SplitBillShareInput: Encodable, Sendable {
    let label: String
    let amount: Double
    let items: [SplitBillShareItemDTO]?
}

struct CreateSplitBillRequest: Encodable, Sendable {
    let accessToken: String?
    let mode: String
    let participants: Int?
    let participantNames: [String]?
    let shares: [SplitBillShareInput]?

    enum CodingKeys: String, CodingKey {
        case mode, participants, shares
        case accessToken = "access_token"
        case participantNames = "participant_names"
    }
}

struct SplitShareSyncResponse: Decodable, Sendable {
    let shareId: String
    let shareStatus: String
    let paymentStatus: String
    let allPaid: Bool
    let orderStatus: String
    let room: SplitBillRoomDTO

    enum CodingKeys: String, CodingKey {
        case room
        case shareId = "share_id"
        case shareStatus = "share_status"
        case paymentStatus = "payment_status"
        case allPaid = "all_paid"
        case orderStatus = "order_status"
    }

    var isSharePaid: Bool {
        shareStatus.uppercased() == "PAID" || paymentStatus.uppercased() == "SUCCESS" || paymentStatus.uppercased() == "PAID"
    }
}
