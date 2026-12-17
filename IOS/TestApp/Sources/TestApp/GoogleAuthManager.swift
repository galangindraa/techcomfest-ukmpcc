import AuthenticationServices
import Foundation
import UIKit

@MainActor
final class GoogleAuthSessionCoordinator: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = GoogleAuthSessionCoordinator()

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        if let active = scenes.first(where: { $0.activationState == .foregroundActive }),
           let key = active.windows.first(where: { $0.isKeyWindow }) ?? active.windows.first {
            return key
        }
        if let anyWindow = scenes.first?.windows.first {
            return anyWindow
        }
        return ASPresentationAnchor()
    }

    func authenticate(authURL: URL) async throws -> (code: String, state: String?) {
        try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(
                url: authURL,
                callbackURLScheme: "mitrastore"
            ) { callbackURL, error in
                if let error {
                    let nsErr = error as NSError
                    if nsErr.domain == ASWebAuthenticationSessionErrorDomain,
                       nsErr.code == ASWebAuthenticationSessionError.canceledLogin.rawValue {
                        continuation.resume(throwing: MitraAPIError.cancelled)
                    } else {
                        #if DEBUG
                        print("[GoogleAuth] ASWebAuthenticationSession error: \(error)")
                        #endif
                        continuation.resume(
                            throwing: MitraAPIError.network("Tidak dapat membuka halaman masuk Google. Silakan coba lagi.")
                        )
                    }
                    return
                }

                guard let callbackURL,
                      let comps = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false) else {
                    continuation.resume(
                        throwing: MitraAPIError.network("Proses masuk dengan Google terputus. Silakan coba lagi.")
                    )
                    return
                }

                let items = comps.queryItems ?? []
                if let oauthError = items.first(where: { $0.name == "error" })?.value {
                    if oauthError == "access_denied" {
                        continuation.resume(throwing: MitraAPIError.cancelled)
                    } else {
                        #if DEBUG
                        print("[GoogleAuth] OAuth error: \(oauthError)")
                        #endif
                        continuation.resume(
                            throwing: MitraAPIError.network("Masuk dengan Google belum berhasil. Silakan coba lagi.")
                        )
                    }
                    return
                }

                guard let code = items.first(where: { $0.name == "code" })?.value, !code.isEmpty else {
                    continuation.resume(
                        throwing: MitraAPIError.network("Proses masuk dengan Google belum selesai. Silakan coba lagi.")
                    )
                    return
                }

                let state = items.first(where: { $0.name == "state" })?.value
                continuation.resume(returning: (code: code, state: state))
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            session.start()
        }
    }
}
