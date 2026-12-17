import type { Metadata } from "next";
import {
  Bricolage_Grotesque,
  DM_Sans,
  IBM_Plex_Mono,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { Toaster } from "sonner";
import { getDefaultSiteOrigin } from "@/lib/store-seo";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const bricolageGrotesque = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-landing",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-receipt",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(getDefaultSiteOrigin()),
  title: "MITRA | Kasir Pintar, Toko Online & Asisten WhatsApp untuk UMKM",
  description:
    "MITRA membantu pemilik warung kopi, kafe, dan resto mengelola kasir (tetap jalan saat internet mati + cetak struk Bluetooth), pesan mandiri lewat QR meja & antar GoSend/GrabExpress, layar dapur, stok bahan otomatis, hingga catat belanja cukup lewat WhatsApp.",
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "MITRA",
    title: "MITRA | Kasir Pintar, Toko Online & Asisten WhatsApp untuk UMKM",
    description:
      "Kasir pintar, toko online QR meja, pesan antar GoSend/GrabExpress, layar dapur KDS, dan asisten WhatsApp untuk UMKM kuliner.",
  },
  twitter: {
    card: "summary_large_image",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${plusJakartaSans.variable} ${bricolageGrotesque.variable} ${dmSans.variable} ${ibmPlexMono.variable}`}
      suppressHydrationWarning
    >
      <body
        className="min-h-screen bg-slate-50 font-sans antialiased text-slate-900"
        suppressHydrationWarning
      >
        {children}
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
