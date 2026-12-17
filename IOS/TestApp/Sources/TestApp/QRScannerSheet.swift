@preconcurrency import AVFoundation
import SwiftUI
import UIKit

// MARK: - Parsed Table QR & Deep-Link Model

struct ParsedTableQR: Equatable, Hashable, Sendable {
    let rawCode: String
    let slug: String?
    let tableNumber: String?
    let branchId: String?
    let splitCode: String?

    init(
        rawCode: String,
        slug: String?,
        tableNumber: String?,
        branchId: String?,
        splitCode: String? = nil
    ) {
        self.rawCode = rawCode
        self.slug = slug
        self.tableNumber = tableNumber
        self.branchId = branchId
        self.splitCode = splitCode
    }

    var formattedTableLabel: String? {
        guard let raw = tableNumber?.trimmingCharacters(in: .whitespacesAndNewlines),
              !raw.isEmpty else {
            return nil
        }
        let decoded = raw.removingPercentEncoding ?? raw
        let cleaned = decoded
            .replacingOccurrences(of: "-", with: " ")
            .replacingOccurrences(of: "_", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleaned.isEmpty else { return nil }
        if cleaned.lowercased().hasPrefix("meja") {
            return cleaned
        }
        return "Meja \(cleaned)"
    }

    static func parse(_ rawInput: String) -> ParsedTableQR? {
        let trimmed = rawInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        // 1. Handle URLs:
        //    - https://.../store/{slug}/split/{code}
        //    - mitrastore://split/{slug}/{code}
        //    - https://.../store/{slug}/{table}?branch={id}
        //    - https://.../store/{slug}?branch={id}&table={table}
        //    - mitrastore://store/{slug}/{table}?branch={id}
        if let url = URL(string: trimmed),
           let comps = URLComponents(url: url, resolvingAgainstBaseURL: false),
           let scheme = comps.scheme?.lowercased(),
           ["http", "https", "mitrastore"].contains(scheme) {
            let queryItems = comps.queryItems ?? []
            let branchId = queryItems.first(where: { $0.name == "branch" || $0.name == "branch_id" })?.value?
                .trimmingCharacters(in: .whitespacesAndNewlines)
            let queryTable = queryItems.first(where: { $0.name == "table" || $0.name == "meja" })?.value?
                .trimmingCharacters(in: .whitespacesAndNewlines)

            let segments = url.pathComponents.filter { $0 != "/" && !$0.isEmpty }
            if scheme == "mitrastore", let host = url.host?.lowercased(), host == "split" {
                // mitrastore://split/{slug}/{code} or mitrastore://split/{code}
                let slug = segments.count >= 2 ? segments[0].lowercased() : nil
                let code = (segments.count >= 2 ? segments[1] : segments.first)?.uppercased()
                if let code, !code.isEmpty {
                    return ParsedTableQR(
                        rawCode: trimmed,
                        slug: slug,
                        tableNumber: nil,
                        branchId: nil,
                        splitCode: code
                    )
                }
            } else if scheme == "mitrastore", let host = url.host?.lowercased(), host == "store" {
                // mitrastore://store/{slug}/split/{code} OR mitrastore://store/{slug}/{table?}
                let slug = segments.first?.lowercased()
                if segments.count >= 3, segments[1].lowercased() == "split" {
                    return ParsedTableQR(
                        rawCode: trimmed,
                        slug: slug,
                        tableNumber: nil,
                        branchId: nil,
                        splitCode: segments[2].uppercased()
                    )
                }
                let pathTable = segments.count >= 2 ? segments[1] : nil
                let chosenTable = (pathTable?.isEmpty == false ? pathTable : queryTable)
                if let slug, !slug.isEmpty {
                    return ParsedTableQR(
                        rawCode: trimmed,
                        slug: slug,
                        tableNumber: sanitizeTableSegment(chosenTable),
                        branchId: (branchId?.isEmpty == false) ? branchId : nil
                    )
                }
            } else if let storeIdx = segments.firstIndex(where: { $0.lowercased() == "store" }) {
                let after = Array(segments.dropFirst(storeIdx + 1))
                let slug = after.first?.lowercased()
                let second = after.count >= 2 ? after[1] : nil
                if second?.lowercased() == "split", after.count >= 3 {
                    let code = after[2].trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
                    if !code.isEmpty {
                        return ParsedTableQR(
                            rawCode: trimmed,
                            slug: slug,
                            tableNumber: nil,
                            branchId: nil,
                            splitCode: code
                        )
                    }
                }
                let ignoredSubroutes: Set<String> = ["login", "register", "profile", "checkout", "takeaway", "delivery", "split"]
                let pathTable: String? = {
                    guard let second, !ignoredSubroutes.contains(second.lowercased()) else { return nil }
                    return second
                }()
                let chosenTable = (pathTable?.isEmpty == false ? pathTable : queryTable)
                if let slug, !slug.isEmpty {
                    return ParsedTableQR(
                        rawCode: trimmed,
                        slug: slug,
                        tableNumber: sanitizeTableSegment(chosenTable),
                        branchId: (branchId?.isEmpty == false) ? branchId : nil
                    )
                }
            }
            return nil
        }

        // 2. Plain Split Bill code like "KOPI-7F3A9"
        let upper = trimmed.uppercased()
        if upper.range(of: #"^[A-Z0-9]{2,6}-[A-Z0-9]{4,8}$"#, options: .regularExpression) != nil {
            return ParsedTableQR(
                rawCode: trimmed,
                slug: nil,
                tableNumber: nil,
                branchId: nil,
                splitCode: upper
            )
        }

        // 3. Fallback: plain text QR like "Meja 04", "MEJA-04", "04", "A1"
        if trimmed.count <= 32, !trimmed.contains("://") {
            return ParsedTableQR(
                rawCode: trimmed,
                slug: nil,
                tableNumber: sanitizeTableSegment(trimmed),
                branchId: nil
            )
        }

        return nil
    }

    private static func sanitizeTableSegment(_ raw: String?) -> String? {
        guard let raw else { return nil }
        let clean = (raw.removingPercentEncoding ?? raw)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return nil }
        let lower = clean.lowercased()
        if lower == "takeaway" || lower == "delivery" || lower == "counter" {
            return nil
        }
        return clean
    }
}

// MARK: - App-Wide Deep Link Router (Universal Links & mitrastore://)

@MainActor
final class AppDeepLinkRouter: ObservableObject {
    @Published var pendingQR: ParsedTableQR?

    func handleIncomingURL(_ url: URL) {
        guard let parsed = ParsedTableQR.parse(url.absoluteString),
              parsed.slug != nil || parsed.splitCode != nil else {
            return
        }
        pendingQR = parsed
    }

    func consume() -> ParsedTableQR? {
        let current = pendingQR
        pendingQR = nil
        return current
    }
}

// MARK: - Native Camera QR Scanner Sheet

struct QRScannerSheet: View {
    let accentColor: Color
    let onScanned: (ParsedTableQR) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var authStatus = AVCaptureDevice.authorizationStatus(for: .video)
    @State private var torchOn = false
    @State private var scanError: String?

    var body: some View {
        NavigationStack {
            ZStack {
                Color.black.ignoresSafeArea()

                switch authStatus {
                case .authorized:
                    QRCameraPreview(
                        torchOn: $torchOn,
                        onDetect: { rawCode in
                            if let parsed = ParsedTableQR.parse(rawCode) {
                                let generator = UINotificationFeedbackGenerator()
                                generator.notificationOccurred(.success)
                                onScanned(parsed)
                                dismiss()
                            } else {
                                scanError = "QR Code tidak dikenali sebagai QR meja atau toko MITRA."
                            }
                        }
                    )
                    .ignoresSafeArea()

                    scannerOverlay

                case .notDetermined:
                    VStack(spacing: 14) {
                        Image(systemName: "camera.viewfinder")
                            .font(.system(size: 48))
                            .foregroundStyle(.white)
                        Text("Izinkan Akses Kamera")
                            .font(.headline)
                            .foregroundStyle(.white)
                        Text("Kamera diperlukan untuk memindai QR Code pada meja kedai.")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.8))
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 32)
                        Button("Izinkan Kamera") {
                            Task {
                                let granted = await AVCaptureDevice.requestAccess(for: .video)
                                await MainActor.run {
                                    authStatus = granted ? .authorized : .denied
                                }
                            }
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(accentColor)
                    }

                default:
                    VStack(spacing: 14) {
                        Image(systemName: "camera.fill")
                            .font(.system(size: 44))
                            .foregroundStyle(.white.opacity(0.85))
                        Text("Akses Kamera Ditolak")
                            .font(.headline)
                            .foregroundStyle(.white)
                        Text("Aktifkan izin kamera untuk aplikasi ini di Pengaturan iPhone agar bisa memindai QR Meja.")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.8))
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 32)
                        Button("Buka Pengaturan") {
                            if let settingsURL = URL(string: UIApplication.openSettingsURLString) {
                                UIApplication.shared.open(settingsURL)
                            }
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(accentColor)
                    }
                }
            }
            .navigationTitle("Scan QR Meja")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbarBackground(Color.black.opacity(0.65), for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Tutup") { dismiss() }
                        .foregroundStyle(.white)
                }
                if authStatus == .authorized {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button {
                            torchOn.toggle()
                        } label: {
                            Image(systemName: torchOn ? "flashlight.on.fill" : "flashlight.off.fill")
                                .foregroundStyle(torchOn ? .yellow : .white)
                        }
                        .accessibilityLabel("Lampu Flash")
                    }
                }
            }
            .task {
                if authStatus == .notDetermined {
                    let granted = await AVCaptureDevice.requestAccess(for: .video)
                    authStatus = granted ? .authorized : .denied
                }
            }
        }
    }

    private var scannerOverlay: some View {
        VStack(spacing: 22) {
            Spacer()

            ZStack {
                RoundedRectangle(cornerRadius: 24, style: .continuous)
                    .stroke(accentColor, lineWidth: 3)
                    .frame(width: 245, height: 245)
                    .background(Color.white.opacity(0.05).clipShape(RoundedRectangle(cornerRadius: 24)))
            }

            VStack(spacing: 6) {
                Text("Arahkan kamera ke QR Code di meja")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(.white)
                Text("Nomor meja & cabang otomatis terisi setelah dipindai.")
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.8))
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
            .background(Color.black.opacity(0.62))
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))

            if let err = scanError {
                Text(err)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .background(Color.red.opacity(0.88))
                    .clipShape(Capsule())
            }

            Spacer()
        }
        .padding()
    }
}

// MARK: - AVFoundation Camera Controller

private struct QRCameraPreview: UIViewControllerRepresentable {
    @Binding var torchOn: Bool
    let onDetect: (String) -> Void

    func makeUIViewController(context: Context) -> QRScannerViewController {
        let vc = QRScannerViewController()
        vc.onCodeDetected = onDetect
        return vc
    }

    func updateUIViewController(_ uiViewController: QRScannerViewController, context: Context) {
        uiViewController.setTorch(torchOn)
    }
}

private final class QRScannerViewController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var onCodeDetected: ((String) -> Void)?

    private let captureSession = AVCaptureSession()
    private var previewLayer: AVCaptureVideoPreviewLayer?
    private var didEmitCode = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        setupCamera()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer?.frame = view.bounds
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        didEmitCode = false
        let session = captureSession
        DispatchQueue.global(qos: .userInitiated).async {
            if !session.isRunning {
                session.startRunning()
            }
        }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        setTorch(false)
        let session = captureSession
        DispatchQueue.global(qos: .userInitiated).async {
            if session.isRunning {
                session.stopRunning()
            }
        }
    }

    func setTorch(_ on: Bool) {
        guard let device = AVCaptureDevice.default(for: .video), device.hasTorch else { return }
        try? device.lockForConfiguration()
        device.torchMode = on ? .on : .off
        device.unlockForConfiguration()
    }

    private func setupCamera() {
        guard let videoDevice = AVCaptureDevice.default(for: .video),
              let videoInput = try? AVCaptureDeviceInput(device: videoDevice),
              captureSession.canAddInput(videoInput) else {
            return
        }
        captureSession.addInput(videoInput)

        let metadataOutput = AVCaptureMetadataOutput()
        guard captureSession.canAddOutput(metadataOutput) else { return }
        captureSession.addOutput(metadataOutput)
        metadataOutput.setMetadataObjectsDelegate(self, queue: DispatchQueue.main)
        metadataOutput.metadataObjectTypes = [.qr]

        let preview = AVCaptureVideoPreviewLayer(session: captureSession)
        preview.videoGravity = .resizeAspectFill
        preview.frame = view.bounds
        view.layer.addSublayer(preview)
        self.previewLayer = preview
    }

    nonisolated func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput metadataObjects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard let readable = metadataObjects.first as? AVMetadataMachineReadableCodeObject,
              let code = readable.stringValue,
              !code.isEmpty else {
            return
        }
        Task { @MainActor [weak self] in
            guard let self, !self.didEmitCode else { return }
            self.didEmitCode = true
            self.captureSession.stopRunning()
            self.onCodeDetected?(code)
        }
    }
}
