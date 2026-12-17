@preconcurrency import CoreLocation
@preconcurrency import MapKit
import SwiftUI

struct PickedDeliveryLocation: Codable, Equatable, Sendable {
    let latitude: Double
    let longitude: Double
    let address: String
    let postalCode: String?
    let areaLabel: String
}

private struct MapSearchSuggestion: Identifiable {
    let id = UUID()
    let title: String
    let subtitle: String
    let coordinate: CLLocationCoordinate2D
    let postalCode: String?
}

@MainActor
private final class OneShotLocationHelper: NSObject, ObservableObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    @Published var isLocating = false
    @Published var statusError: String?
    private var onLocated: ((CLLocationCoordinate2D) -> Void)?

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
    }

    func requestCurrentLocation(completion: @escaping (CLLocationCoordinate2D) -> Void) {
        statusError = nil
        onLocated = completion
        let auth = manager.authorizationStatus
        switch auth {
        case .notDetermined:
            isLocating = true
            manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways:
            isLocating = true
            manager.requestLocation()
        default:
            statusError = "Izin lokasi belum aktif. Geser peta secara manual atau aktifkan izin lokasi di Pengaturan."
        }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        Task { @MainActor in
            if status == .authorizedWhenInUse || status == .authorizedAlways {
                if self.isLocating {
                    self.manager.requestLocation()
                }
            } else if status == .denied || status == .restricted {
                self.isLocating = false
                self.statusError = "Izin lokasi ditolak. Geser pin peta secara manual untuk memilih alamat."
            }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let coord = locations.last?.coordinate else { return }
        Task { @MainActor in
            self.isLocating = false
            self.statusError = nil
            self.onLocated?(coord)
            self.onLocated = nil
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in
            self.isLocating = false
            self.statusError = "Lokasi GPS belum terdeteksi. Geser peta atau cari alamat di kolom atas."
        }
    }
}

struct DeliveryMapPickerSheet: View {
    let initialCoordinate: CLLocationCoordinate2D?
    let accentColor: Color
    let onConfirm: (PickedDeliveryLocation) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var locationHelper = OneShotLocationHelper()

    // Default to Jakarta/Jabodetabek center when no previous pin exists
    private static let defaultCoord = CLLocationCoordinate2D(latitude: -6.2088, longitude: 106.8456)

    @State private var cameraPosition: MapCameraPosition
    @State private var centerCoordinate: CLLocationCoordinate2D
    @State private var searchQuery = ""
    @State private var isSearching = false
    @State private var suggestions: [MapSearchSuggestion] = []

    @State private var resolvedAddress = ""
    @State private var resolvedAreaLabel = ""
    @State private var resolvedPostalCode: String?
    @State private var isGeocoding = false
    @State private var geocodeTask: Task<Void, Never>?

    init(
        initialCoordinate: CLLocationCoordinate2D?,
        accentColor: Color,
        onConfirm: @escaping (PickedDeliveryLocation) -> Void
    ) {
        self.initialCoordinate = initialCoordinate
        self.accentColor = accentColor
        self.onConfirm = onConfirm

        let startCoord = initialCoordinate ?? Self.defaultCoord
        _centerCoordinate = State(initialValue: startCoord)
        _cameraPosition = State(
            initialValue: .region(
                MKCoordinateRegion(
                    center: startCoord,
                    span: MKCoordinateSpan(latitudeDelta: 0.008, longitudeDelta: 0.008)
                )
            )
        )
    }

    var body: some View {
        NavigationStack {
            ZStack(alignment: .bottom) {
                // Full interactive Apple Map with fixed center pin
                ZStack {
                    Map(position: $cameraPosition)
                        .mapStyle(.standard)
                        .onMapCameraChange(frequency: .onEnd) { context in
                            let next = context.region.center
                            centerCoordinate = next
                            scheduleReverseGeocode(for: next)
                        }

                    // Center Pin Overlay (tip lands at exact center)
                    VStack(spacing: 0) {
                        ZStack {
                            Circle()
                                .fill(accentColor)
                                .frame(width: 34, height: 34)
                                .shadow(color: .black.opacity(0.28), radius: 5, y: 3)
                            Image(systemName: "mappin")
                                .font(.system(size: 16, weight: .bold))
                                .foregroundStyle(.white)
                        }
                        Rectangle()
                            .fill(accentColor)
                            .frame(width: 3, height: 10)
                        Ellipse()
                            .fill(Color.black.opacity(0.28))
                            .frame(width: 14, height: 5)
                    }
                    .offset(y: -22)
                    .allowsHitTesting(false)
                }
                .ignoresSafeArea(edges: .bottom)

                // Top Search Overlay
                VStack(spacing: 8) {
                    HStack(spacing: 8) {
                        Image(systemName: "magnifyingglass")
                            .foregroundStyle(.secondary)
                        TextField("Cari alamat, jalan, atau gedung...", text: $searchQuery)
                            .textInputAutocapitalization(.never)
                            .submitLabel(.search)
                            .onSubmit {
                                Task { await runAddressSearch() }
                            }
                        if !searchQuery.isEmpty {
                            Button {
                                searchQuery = ""
                                suggestions = []
                            } label: {
                                Image(systemName: "xmark.circle.fill")
                                    .foregroundStyle(.secondary)
                            }
                        }
                        Button(isSearching ? "..." : "Cari") {
                            Task { await runAddressSearch() }
                        }
                        .font(.caption.weight(.bold))
                        .foregroundStyle(accentColor)
                        .disabled(isSearching || searchQuery.trimmingCharacters(in: .whitespaces).count < 2)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(.regularMaterial)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .shadow(color: .black.opacity(0.12), radius: 6, y: 2)

                    if !suggestions.isEmpty {
                        VStack(spacing: 0) {
                            ForEach(suggestions.prefix(5)) { item in
                                Button {
                                    pickSuggestion(item)
                                } label: {
                                    HStack(spacing: 10) {
                                        Image(systemName: "mappin.circle.fill")
                                            .foregroundStyle(accentColor)
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(item.title)
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(.primary)
                                                .lineLimit(1)
                                            if !item.subtitle.isEmpty {
                                                Text(item.subtitle)
                                                    .font(.caption2)
                                                    .foregroundStyle(.secondary)
                                                    .lineLimit(1)
                                            }
                                        }
                                        Spacer()
                                    }
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 9)
                                }
                                .buttonStyle(.plain)
                                Divider()
                            }
                        }
                        .background(.regularMaterial)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .shadow(color: .black.opacity(0.14), radius: 8, y: 3)
                    }

                    Spacer()
                }
                .padding(.horizontal)
                .padding(.top, 10)

                // Bottom Sheet Card + Floating GPS Button
                VStack(alignment: .trailing, spacing: 10) {
                    Button {
                        locationHelper.requestCurrentLocation { coord in
                            moveCamera(to: coord)
                            scheduleReverseGeocode(for: coord)
                        }
                    } label: {
                        HStack(spacing: 6) {
                            if locationHelper.isLocating {
                                ProgressView().controlSize(.small)
                            } else {
                                Image(systemName: "location.fill")
                            }
                            Text("Lokasi Saya")
                                .font(.caption.weight(.bold))
                        }
                        .foregroundStyle(accentColor)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(.regularMaterial)
                        .clipShape(Capsule())
                        .shadow(color: .black.opacity(0.16), radius: 6, y: 2)
                    }
                    .padding(.trailing, 16)

                    VStack(alignment: .leading, spacing: 10) {
                        HStack(spacing: 8) {
                            Image(systemName: "mappin.and.ellipse")
                                .foregroundStyle(accentColor)
                            Text("Titik Pengantaran")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(.secondary)
                            Spacer()
                            if let postal = resolvedPostalCode, !postal.isEmpty {
                                Text(postal)
                                    .font(.caption2.monospaced().weight(.bold))
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(accentColor.opacity(0.12))
                                    .foregroundStyle(accentColor)
                                    .clipShape(Capsule())
                            }
                        }

                        if isGeocoding {
                            VStack(alignment: .leading, spacing: 6) {
                                SkeletonBox(width: 150, height: 15, cornerRadius: 5)
                                SkeletonBox(height: 12, cornerRadius: 5)
                            }
                        } else {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(resolvedAreaLabel.isEmpty ? "Geser peta ke lokasi Anda" : resolvedAreaLabel)
                                    .font(.subheadline.weight(.bold))
                                    .lineLimit(1)
                                Text(
                                    resolvedAddress.isEmpty
                                        ? String(format: "%.5f, %.5f", centerCoordinate.latitude, centerCoordinate.longitude)
                                        : resolvedAddress
                                )
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .lineLimit(2)
                            }
                        }

                        if let locErr = locationHelper.statusError {
                            Text(locErr)
                                .font(.caption2)
                                .foregroundStyle(.orange)
                        }

                        Button {
                            let finalAddress = resolvedAddress.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                                ? String(format: "Titik Peta (%.5f, %.5f)", centerCoordinate.latitude, centerCoordinate.longitude)
                                : resolvedAddress
                            let finalLabel = resolvedAreaLabel.isEmpty ? finalAddress : resolvedAreaLabel
                            onConfirm(
                                PickedDeliveryLocation(
                                    latitude: centerCoordinate.latitude,
                                    longitude: centerCoordinate.longitude,
                                    address: finalAddress,
                                    postalCode: resolvedPostalCode,
                                    areaLabel: finalLabel
                                )
                            )
                            dismiss()
                        } label: {
                            Text(isGeocoding ? "Membaca Alamat..." : "Gunakan Lokasi Ini")
                                .font(.headline)
                                .foregroundStyle(.white)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 13)
                                .background(accentColor)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .disabled(isGeocoding)
                    }
                    .padding(16)
                    .background(.regularMaterial)
                    .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .shadow(color: .black.opacity(0.14), radius: 10, y: -2)
                    .padding(.horizontal, 12)
                    .padding(.bottom, 10)
                }
            }
            .navigationTitle("Pilih Lokasi di Peta")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Batal") { dismiss() }
                }
            }
            .task {
                scheduleReverseGeocode(for: centerCoordinate)
                if initialCoordinate == nil {
                    locationHelper.requestCurrentLocation { coord in
                        moveCamera(to: coord)
                        scheduleReverseGeocode(for: coord)
                    }
                }
            }
        }
    }

    private func moveCamera(to coord: CLLocationCoordinate2D) {
        centerCoordinate = coord
        withAnimation(.easeInOut(duration: 0.35)) {
            cameraPosition = .region(
                MKCoordinateRegion(
                    center: coord,
                    span: MKCoordinateSpan(latitudeDelta: 0.005, longitudeDelta: 0.005)
                )
            )
        }
    }

    private func pickSuggestion(_ item: MapSearchSuggestion) {
        suggestions = []
        searchQuery = item.title
        moveCamera(to: item.coordinate)
        if !item.subtitle.isEmpty {
            resolvedAreaLabel = item.title
            resolvedAddress = "\(item.title), \(item.subtitle)"
        }
        if let pc = item.postalCode, !pc.isEmpty {
            resolvedPostalCode = pc
        }
        scheduleReverseGeocode(for: item.coordinate)
    }

    private func runAddressSearch() async {
        let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard q.count >= 2 else { return }
        isSearching = true
        defer { isSearching = false }

        let req = MKLocalSearch.Request()
        req.naturalLanguageQuery = q
        req.region = MKCoordinateRegion(
            center: centerCoordinate,
            span: MKCoordinateSpan(latitudeDelta: 0.35, longitudeDelta: 0.35)
        )
        do {
            let response = try await MKLocalSearch(request: req).start()
            self.suggestions = response.mapItems.compactMap { item in
                let coord = item.placemark.coordinate
                let title = item.name ?? item.placemark.thoroughfare ?? q
                let subParts = [
                    item.placemark.subLocality,
                    item.placemark.locality,
                    item.placemark.administrativeArea,
                ].compactMap { $0 }.filter { !$0.isEmpty }
                return MapSearchSuggestion(
                    title: title,
                    subtitle: subParts.joined(separator: ", "),
                    coordinate: coord,
                    postalCode: item.placemark.postalCode
                )
            }
        } catch {
            self.suggestions = []
        }
    }

    private func scheduleReverseGeocode(for coord: CLLocationCoordinate2D) {
        geocodeTask?.cancel()
        geocodeTask = Task {
            isGeocoding = true
            try? await Task.sleep(for: .milliseconds(250))
            if Task.isCancelled { return }

            let location = CLLocation(latitude: coord.latitude, longitude: coord.longitude)
            let geocoder = CLGeocoder()
            do {
                let placemarks = try await geocoder.reverseGeocodeLocation(location)
                if Task.isCancelled { return }
                if let p = placemarks.first {
                    let street = [p.thoroughfare, p.subThoroughfare]
                        .compactMap { $0 }
                        .filter { !$0.isEmpty }
                        .joined(separator: " ")
                    let areaParts = [p.subLocality, p.locality]
                        .compactMap { $0 }
                        .filter { !$0.isEmpty }
                    let fullParts = [
                        street.isEmpty ? p.name : street,
                        p.subLocality,
                        p.locality,
                        p.administrativeArea,
                        p.postalCode,
                    ]
                    .compactMap { $0 }
                    .filter { !$0.isEmpty }

                    var deduped: [String] = []
                    for part in fullParts where !deduped.contains(part) {
                        deduped.append(part)
                    }

                    self.resolvedAreaLabel = areaParts.isEmpty
                        ? (p.name ?? "Titik Terpilih")
                        : areaParts.joined(separator: ", ")
                    self.resolvedAddress = deduped.joined(separator: ", ")
                    self.resolvedPostalCode = p.postalCode
                }
            } catch {
                if !Task.isCancelled && self.resolvedAddress.isEmpty {
                    self.resolvedAreaLabel = "Titik Peta Terpilih"
                    self.resolvedAddress = String(format: "Koordinat %.5f, %.5f", coord.latitude, coord.longitude)
                }
            }
            if !Task.isCancelled {
                isGeocoding = false
            }
        }
    }
}
