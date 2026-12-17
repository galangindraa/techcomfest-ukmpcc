import SwiftUI

@main
struct TestAppApp: App {
    @StateObject private var deepLinkRouter = AppDeepLinkRouter()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(deepLinkRouter)
                .onOpenURL { url in
                    deepLinkRouter.handleIncomingURL(url)
                }
        }
    }
}
