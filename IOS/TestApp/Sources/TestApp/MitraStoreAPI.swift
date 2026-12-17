import Foundation

final class MitraStoreAPI: Sendable {
    static let shared = MitraStoreAPI()

    private let session: URLSession

    init() {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 20
        config.timeoutIntervalForResource = 30
        config.httpCookieStorage = .shared
        config.httpShouldSetCookies = true
        self.session = URLSession(configuration: config)
    }

    private func buildURL(_ path: String, query: [URLQueryItem] = []) -> URL {
        let cleanPath = path.hasPrefix("/") ? String(path.dropFirst()) : path
        var url = MitraAppConfig.apiBaseURL.appendingPathComponent(cleanPath)
        if !query.isEmpty {
            var comps = URLComponents(url: url, resolvingAgainstBaseURL: false)
            comps?.queryItems = query
            if let composed = comps?.url {
                url = composed
            }
        }
        return url
    }

    private func perform<T: Decodable>(
        path: String,
        method: String = "GET",
        query: [URLQueryItem] = [],
        bodyData: Data? = nil,
        bearerToken: String? = nil
    ) async throws -> T {
        var request = URLRequest(url: buildURL(path, query: query))
        request.httpMethod = method
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("application/json", forHTTPHeaderField: "Accept")

        if let bodyData {
            request.httpBody = bodyData
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        if let bearerToken, !bearerToken.isEmpty {
            request.setValue("Bearer \(bearerToken)", forHTTPHeaderField: "Authorization")
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            if MitraErrorSanitizer.isCancellation(error) {
                throw MitraAPIError.cancelled
            }
            let nsErr = error as NSError
            if nsErr.domain == NSURLErrorDomain && nsErr.code == NSURLErrorTimedOut {
                throw MitraAPIError.network("Koneksi membutuhkan waktu terlalu lama. Silakan coba beberapa saat lagi.")
            }
            throw MitraAPIError.network("Koneksi internet terputus. Periksa jaringan Anda lalu coba lagi.")
        }

        guard let http = response as? HTTPURLResponse else {
            throw MitraAPIError.network("Layanan sedang mengalami kendala. Silakan coba lagi sebentar.")
        }

        if !(200...299).contains(http.statusCode) {
            let errPayload = try? JSONDecoder().decode(APIErrorEnvelope.self, from: data)
            let rawMsg = errPayload?.error?.message ?? errPayload?.detail ?? errPayload?.message
            #if DEBUG
            print("[MitraStoreAPI] HTTP \(http.statusCode) on \(path): \(rawMsg ?? "no payload")")
            #endif
            let friendlyMsg = MitraErrorSanitizer.message(
                forStatusCode: http.statusCode,
                serverMessage: rawMsg
            )
            throw MitraAPIError.server(statusCode: http.statusCode, message: friendlyMsg)
        }

        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            #if DEBUG
            print("[MitraStoreAPI] Decoding error on \(path): \(error)")
            #endif
            throw MitraAPIError.decoding("Gagal memuat data saat ini. Silakan muat ulang halaman.")
        }
    }

    // MARK: - Public Endpoints

    func fetchDirectory() async throws -> [StoreDirectoryItem] {
        try await perform(path: "store/directory/list")
    }

    func fetchStorefront(slug: String, branchId: String? = nil) async throws -> StorefrontPayload {
        var query: [URLQueryItem] = []
        if let branchId, !branchId.isEmpty {
            query.append(URLQueryItem(name: "branch_id", value: branchId))
        }
        return try await perform(path: "store/\(slug)", query: query)
    }

    func fetchVouchers(slug: String, token: String?, phone: String?, customerId: String?) async throws -> [StoreVoucherDTO] {
        var query: [URLQueryItem] = []
        if let phone, !phone.isEmpty {
            query.append(URLQueryItem(name: "phone", value: phone))
        }
        if let customerId, !customerId.isEmpty {
            query.append(URLQueryItem(name: "customer_id", value: customerId))
        }
        let res: VoucherListResponse = try await perform(
            path: "store/\(slug)/vouchers",
            query: query,
            bearerToken: token
        )
        return res.vouchers
    }

    func validateVoucher(slug: String, code: String, subtotal: Double, phone: String?) async throws -> VoucherValidateResponse {
        struct Payload: Encodable {
            let code: String
            let subtotal: Int
            let customerPhone: String?
            enum CodingKeys: String, CodingKey {
                case code, subtotal
                case customerPhone = "customer_phone"
            }
        }
        let body = try JSONEncoder().encode(Payload(
            code: code.trimmingCharacters(in: .whitespacesAndNewlines),
            subtotal: Int(subtotal.rounded()),
            customerPhone: phone
        ))
        return try await perform(path: "store/\(slug)/vouchers/validate", method: "POST", bodyData: body)
    }

    // MARK: - Customer Member Auth & History

    func loginCustomer(slug: String, phone: String, password: String) async throws -> CustomerAuthResponse {
        struct Payload: Encodable {
            let phone: String
            let password: String
        }
        let body = try JSONEncoder().encode(Payload(phone: phone, password: password))
        return try await perform(path: "store/\(slug)/customer/login", method: "POST", bodyData: body)
    }

    func globalLoginCustomer(phone: String, password: String) async throws -> CustomerAuthResponse {
        struct Payload: Encodable {
            let phone: String
            let password: String
        }
        let body = try JSONEncoder().encode(Payload(phone: phone, password: password))
        return try await perform(path: "store/global/customer/login", method: "POST", bodyData: body)
    }

    func fetchGlobalCustomerMe(token: String) async throws -> GlobalCustomerMeResponse {
        try await perform(path: "store/global/customer/me", bearerToken: token)
    }

    func fetchCustomerProfile(slug: String, token: String) async throws -> CustomerProfileResponse {
        try await perform(path: "store/\(slug)/customer/profile", bearerToken: token)
    }

    func initWhatsAppLogin(slug: String? = nil) async throws -> WALoginInitResponse {
        struct Payload: Encodable {
            let businessSlug: String?
            enum CodingKeys: String, CodingKey {
                case businessSlug = "business_slug"
            }
        }
        let body = try JSONEncoder().encode(Payload(businessSlug: slug))
        return try await perform(path: "store/auth/wa/init", method: "POST", bodyData: body)
    }

    func checkWhatsAppLoginStatus(challengeId: String, slug: String? = nil) async throws -> WALoginStatusResponse {
        var query: [URLQueryItem] = []
        if let slug, !slug.isEmpty {
            query.append(URLQueryItem(name: "business_slug", value: slug))
        }
        return try await perform(path: "store/auth/wa/status/\(challengeId)", query: query)
    }

    func requestRegisterOTP(
        slug: String,
        name: String?,
        phone: String,
        password: String?,
        email: String?,
        googleSignupToken: String? = nil
    ) async throws -> CustomerOtpRequestResponse {
        struct Payload: Encodable {
            let name: String?
            let phone: String
            let password: String?
            let email: String?
            let googleSignupToken: String?

            enum CodingKeys: String, CodingKey {
                case name, phone, password, email
                case googleSignupToken = "google_signup_token"
            }
        }
        let cleanEmail = email?.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanName = name?.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanPass = password?.trimmingCharacters(in: .whitespacesAndNewlines)
        let body = try JSONEncoder().encode(
            Payload(
                name: (cleanName?.isEmpty == false) ? cleanName : nil,
                phone: phone,
                password: (cleanPass?.isEmpty == false) ? cleanPass : nil,
                email: (cleanEmail?.isEmpty == false) ? cleanEmail : nil,
                googleSignupToken: googleSignupToken
            )
        )
        return try await perform(path: "store/\(slug)/customer/register/request-otp", method: "POST", bodyData: body)
    }

    func getGoogleAuthUrl(slug: String? = nil, mode: String = "login") async throws -> GoogleAuthUrlResponse {
        var query = [
            URLQueryItem(name: "mode", value: mode),
            URLQueryItem(name: "auth_scope", value: "store_customer"),
            URLQueryItem(name: "client_platform", value: "ios"),
        ]
        if let slug, !slug.isEmpty {
            query.append(URLQueryItem(name: "business_slug", value: slug))
        }
        return try await perform(path: "auth/google/url", query: query)
    }

    func completeGoogleCallback(code: String, state: String?) async throws -> GoogleCallbackResponse {
        struct Payload: Encodable {
            let code: String
            let state: String?
        }
        let body = try JSONEncoder().encode(Payload(code: code, state: state))
        return try await perform(path: "auth/google/callback", method: "POST", bodyData: body)
    }

    func verifyRegisterOTP(slug: String, phone: String, otpCode: String) async throws -> CustomerAuthResponse {
        struct Payload: Encodable {
            let phone: String
            let otpCode: String
            enum CodingKeys: String, CodingKey {
                case phone
                case otpCode = "otp_code"
            }
        }
        let body = try JSONEncoder().encode(Payload(phone: phone, otpCode: otpCode))
        return try await perform(path: "store/\(slug)/customer/register/verify-otp", method: "POST", bodyData: body)
    }

    func fetchCustomerOrders(slug: String, token: String, phone: String?, customerId: String?) async throws -> CustomerOrdersResponse {
        var query: [URLQueryItem] = []
        if let phone, !phone.isEmpty { query.append(URLQueryItem(name: "phone", value: phone)) }
        if let customerId, !customerId.isEmpty { query.append(URLQueryItem(name: "customer_id", value: customerId)) }
        return try await perform(
            path: "store/\(slug)/customer/orders",
            query: query,
            bearerToken: token
        )
    }

    // MARK: - Delivery

    func searchDeliveryAreas(slug: String, query: String) async throws -> [DeliveryAreaOption] {
        let res: DeliveryAreasResponse = try await perform(
            path: "store/\(slug)/delivery/areas",
            query: [URLQueryItem(name: "q", value: query)]
        )
        return res.areas
    }

    func fetchDeliveryRates(
        slug: String,
        branchId: String? = nil,
        areaId: String? = nil,
        postalCode: String? = nil,
        latitude: Double? = nil,
        longitude: Double? = nil,
        items: [CartLineItem]
    ) async throws -> [DeliveryRateOption] {
        struct RateItem: Encodable {
            let name: String
            let value: Int
            let quantity: Int
            let weight: Int
        }
        struct Payload: Encodable {
            let branchId: String?
            let destinationAreaId: String?
            let destinationPostalCode: String?
            let destinationLatitude: Double?
            let destinationLongitude: Double?
            let items: [RateItem]

            enum CodingKeys: String, CodingKey {
                case items
                case branchId = "branch_id"
                case destinationAreaId = "destination_area_id"
                case destinationPostalCode = "destination_postal_code"
                case destinationLatitude = "destination_latitude"
                case destinationLongitude = "destination_longitude"
            }
        }
        let rateItems = items.map {
            RateItem(name: $0.name, value: max(1000, Int($0.price.rounded())), quantity: $0.quantity, weight: 350)
        }
        let body = try JSONEncoder().encode(
            Payload(
                branchId: branchId,
                destinationAreaId: areaId,
                destinationPostalCode: postalCode,
                destinationLatitude: latitude,
                destinationLongitude: longitude,
                items: rateItems
            )
        )
        let res: DeliveryRatesResponse = try await perform(
            path: "store/\(slug)/delivery/rates",
            method: "POST",
            bodyData: body
        )
        return res.rates
    }

    // MARK: - Checkout & Payments

    func createOrder(
        slug: String,
        payload: CreateOrderRequest,
        customerToken: String?
    ) async throws -> CreateOrderResponse {
        let body = try JSONEncoder().encode(payload)
        return try await perform(
            path: "store/\(slug)/orders",
            method: "POST",
            bodyData: body,
            bearerToken: customerToken
        )
    }

    func chargeCorePayment(
        orderId: String,
        accessToken: String? = nil,
        paymentMethod: PaymentMethodChoice,
        customerToken: String?
    ) async throws -> CoreApiChargeResponse {
        struct Payload: Encodable {
            let accessToken: String?
            let paymentMethod: String
            enum CodingKeys: String, CodingKey {
                case accessToken = "access_token"
                case paymentMethod = "payment_method"
            }
        }
        let body = try JSONEncoder().encode(
            Payload(accessToken: accessToken, paymentMethod: paymentMethod.rawValue)
        )
        return try await perform(
            path: "store/orders/\(orderId)/charge",
            method: "POST",
            bodyData: body,
            bearerToken: customerToken
        )
    }

    func getOrderStatus(orderId: String, accessToken: String) async throws -> OrderStatusResponse {
        try await perform(
            path: "store/orders/\(orderId)/status",
            query: [URLQueryItem(name: "access_token", value: accessToken)]
        )
    }

    func syncOrderPayment(orderId: String, accessToken: String?, customerToken: String?) async throws -> OrderStatusResponse {
        struct Payload: Encodable {
            let accessToken: String?
            enum CodingKeys: String, CodingKey {
                case accessToken = "access_token"
            }
        }
        let body = accessToken != nil ? try JSONEncoder().encode(Payload(accessToken: accessToken)) : nil
        return try await perform(
            path: "store/orders/\(orderId)/sync-payment",
            method: "POST",
            bodyData: body,
            bearerToken: customerToken
        )
    }

    // MARK: - Cross-Platform Split Bill

    func createOrderSplitBill(
        orderId: String,
        payload: CreateSplitBillRequest,
        customerToken: String?
    ) async throws -> SplitBillRoomDTO {
        let body = try JSONEncoder().encode(payload)
        return try await perform(
            path: "store/orders/\(orderId)/split",
            method: "POST",
            bodyData: body,
            bearerToken: customerToken
        )
    }

    func fetchSplitBillRoom(splitCode: String) async throws -> SplitBillRoomDTO {
        let cleanCode = splitCode.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        return try await perform(path: "store/split/\(cleanCode)")
    }

    func chargeSplitBillShare(
        splitCode: String,
        shareId: String,
        paymentMethod: PaymentMethodChoice,
        payerName: String?
    ) async throws -> CoreApiChargeResponse {
        struct Payload: Encodable {
            let paymentMethod: String
            let payerName: String?
            enum CodingKeys: String, CodingKey {
                case paymentMethod = "payment_method"
                case payerName = "payer_name"
            }
        }
        let cleanCode = splitCode.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let cleanPayer = payerName?.trimmingCharacters(in: .whitespacesAndNewlines)
        let body = try JSONEncoder().encode(
            Payload(
                paymentMethod: paymentMethod.rawValue,
                payerName: (cleanPayer?.isEmpty == false) ? cleanPayer : nil
            )
        )
        return try await perform(
            path: "store/split/\(cleanCode)/shares/\(shareId)/charge",
            method: "POST",
            bodyData: body
        )
    }

    func syncSplitBillSharePayment(
        splitCode: String,
        shareId: String
    ) async throws -> SplitShareSyncResponse {
        let cleanCode = splitCode.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        return try await perform(
            path: "store/split/\(cleanCode)/shares/\(shareId)/sync-payment",
            method: "POST"
        )
    }
}
