import SwiftUI

// MARK: - Reusable Shimmer Modifier & Skeleton Box

struct ShimmerModifier: ViewModifier {
    @State private var phase: CGFloat = -1.2

    func body(content: Content) -> some View {
        content
            .overlay(
                GeometryReader { geo in
                    let width = max(geo.size.width, 1)
                    LinearGradient(
                        gradient: Gradient(stops: [
                            .init(color: Color.white.opacity(0.0), location: 0.0),
                            .init(color: Color.white.opacity(0.45), location: 0.5),
                            .init(color: Color.white.opacity(0.0), location: 1.0),
                        ]),
                        startPoint: .leading,
                        endPoint: .trailing
                    )
                    .frame(width: width * 0.85)
                    .offset(x: phase * width * 1.4)
                }
                .clipped()
            )
            .onAppear {
                withAnimation(.linear(duration: 1.25).repeatForever(autoreverses: false)) {
                    phase = 1.2
                }
            }
    }
}

struct SkeletonBox: View {
    var width: CGFloat? = nil
    var height: CGFloat
    var cornerRadius: CGFloat = 8

    var body: some View {
        RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
            .fill(Color(.secondarySystemFill))
            .frame(width: width, height: height)
            .modifier(ShimmerModifier())
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
    }
}

// MARK: - Store Directory Skeleton (ContentView)

struct StoreDirectorySkeletonView: View {
    var body: some View {
        List {
            Section {
                HStack(spacing: 8) {
                    SkeletonBox(width: 68, height: 28, cornerRadius: 14)
                    SkeletonBox(width: 96, height: 28, cornerRadius: 14)
                    SkeletonBox(width: 76, height: 28, cornerRadius: 14)
                    Spacer()
                }
                .padding(.vertical, 4)
                .listRowInsets(EdgeInsets(top: 4, leading: 16, bottom: 4, trailing: 16))
                .listRowBackground(Color.clear)
            }

            Section {
                ForEach(0..<6, id: \.self) { _ in
                    HStack(spacing: 12) {
                        SkeletonBox(width: 54, height: 54, cornerRadius: 12)
                        VStack(alignment: .leading, spacing: 7) {
                            HStack(spacing: 8) {
                                SkeletonBox(width: 135, height: 15, cornerRadius: 6)
                                SkeletonBox(width: 64, height: 15, cornerRadius: 8)
                            }
                            SkeletonBox(width: 190, height: 11, cornerRadius: 5)
                            SkeletonBox(width: 110, height: 10, cornerRadius: 5)
                        }
                        Spacer()
                        SkeletonBox(width: 24, height: 24, cornerRadius: 12)
                    }
                    .padding(.vertical, 6)
                }
            } header: {
                SkeletonBox(width: 170, height: 12, cornerRadius: 5)
            }
        }
        .listStyle(.insetGrouped)
        .allowsHitTesting(false)
    }
}

// MARK: - Storefront Menu Skeleton (StorefrontView)

struct StorefrontSkeletonView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                // Header card skeleton
                HStack(spacing: 12) {
                    SkeletonBox(width: 54, height: 54, cornerRadius: 14)
                    VStack(alignment: .leading, spacing: 7) {
                        SkeletonBox(width: 165, height: 17, cornerRadius: 6)
                        SkeletonBox(width: 115, height: 12, cornerRadius: 5)
                        SkeletonBox(width: 210, height: 11, cornerRadius: 5)
                    }
                    Spacer()
                }
                .padding(.horizontal)

                // Banner skeleton (16:7 landscape aspect ratio)
                SkeletonBox(height: 150, cornerRadius: 16)
                    .padding(.horizontal)

                // Search bar skeleton
                SkeletonBox(height: 38, cornerRadius: 12)
                    .padding(.horizontal)

                // Category chips skeleton
                HStack(spacing: 8) {
                    SkeletonBox(width: 92, height: 32, cornerRadius: 16)
                    SkeletonBox(width: 76, height: 32, cornerRadius: 16)
                    SkeletonBox(width: 88, height: 32, cornerRadius: 16)
                    SkeletonBox(width: 72, height: 32, cornerRadius: 16)
                    Spacer()
                }
                .padding(.horizontal)

                // Product rows skeleton
                VStack(spacing: 10) {
                    ForEach(0..<6, id: \.self) { _ in
                        HStack(spacing: 12) {
                            SkeletonBox(width: 72, height: 72, cornerRadius: 12)
                            VStack(alignment: .leading, spacing: 7) {
                                SkeletonBox(width: 150, height: 14, cornerRadius: 5)
                                SkeletonBox(width: 195, height: 11, cornerRadius: 5)
                                HStack {
                                    SkeletonBox(width: 80, height: 14, cornerRadius: 5)
                                    Spacer()
                                    SkeletonBox(width: 72, height: 24, cornerRadius: 12)
                                }
                            }
                        }
                        .padding(10)
                        .background(Color(.secondarySystemGroupedBackground))
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }
                .padding(.horizontal)
            }
            .padding(.top, 10)
            .padding(.bottom, 28)
        }
        .allowsHitTesting(false)
    }
}

// MARK: - Inline Delivery Rates & Order History Skeletons

struct DeliveryRatesSkeletonView: View {
    var body: some View {
        VStack(spacing: 10) {
            ForEach(0..<3, id: \.self) { _ in
                HStack(spacing: 10) {
                    SkeletonBox(width: 20, height: 20, cornerRadius: 10)
                    VStack(alignment: .leading, spacing: 5) {
                        SkeletonBox(width: 145, height: 12, cornerRadius: 5)
                        SkeletonBox(width: 95, height: 10, cornerRadius: 4)
                    }
                    Spacer()
                    SkeletonBox(width: 64, height: 13, cornerRadius: 5)
                }
                .padding(.vertical, 2)
            }
        }
    }
}

struct OrderHistorySkeletonRows: View {
    var body: some View {
        ForEach(0..<3, id: \.self) { _ in
            VStack(alignment: .leading, spacing: 7) {
                HStack {
                    SkeletonBox(width: 115, height: 12, cornerRadius: 5)
                    Spacer()
                    SkeletonBox(width: 72, height: 12, cornerRadius: 5)
                }
                SkeletonBox(width: 170, height: 11, cornerRadius: 4)
                HStack {
                    SkeletonBox(width: 90, height: 10, cornerRadius: 4)
                    Spacer()
                    SkeletonBox(width: 70, height: 12, cornerRadius: 5)
                }
            }
            .padding(.vertical, 4)
        }
    }
}
