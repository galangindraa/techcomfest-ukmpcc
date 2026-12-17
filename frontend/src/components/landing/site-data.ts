export type WaScenarioId = "expense" | "ocr" | "restock" | "report";
export type RoleTab = "customer" | "cashier" | "owner";
export type BillingCycle = "monthly" | "yearly";

export const SITE_NAV_LINKS = [
  { href: "/", label: "Beranda", exact: true },
  { href: "/fitur", label: "Fitur", exact: false },
  { href: "/ai-agent", label: "Asisten AI", exact: false },
  { href: "/harga", label: "Harga", exact: false },
];

export const PAYMENT_LOGOS = [
  { name: "QRIS", src: "/images/payments/qris.jpg" },
  { name: "BCA", src: "/images/payments/bca.png" },
  { name: "BNI", src: "/images/payments/bni.jpg" },
  { name: "BRI", src: "/images/payments/bri.png" },
  { name: "Mandiri", src: "/images/payments/mandiri.png" },
];

export const COURIER_LOGOS = [
  { name: "GoSend (Gojek)", src: "/couriers/gojek.png" },
  { name: "GrabExpress (Grab)", src: "/couriers/grab.png" },
];

export const WA_SCENARIOS: Record<
  WaScenarioId,
  {
    id: WaScenarioId;
    label: string;
    senderNote: string;
    ownerPrompt: string;
    agentTag: string;
    botReply: string;
    dbEffects: Array<{ label: string; value: string; tone?: "positive" | "negative" | "neutral" }>;
  }
> = {
  expense: {
    id: "expense",
    label: "Catat Belanja",
    senderNote: "WhatsApp Pemilik · 09:14 WIB",
    ownerPrompt: "Beli biji kopi Arabika 2kg 170rb dan susu UHT 12 liter 216rb",
    agentTag: "Bagian Keuangan",
    botReply:
      "Siap, sudah dicatat! Belanja bahan baku Rp 386.000 masuk buku kas, stok Biji Kopi Arabika (+2.000 gram) dan Susu UHT (+12.000 ml) langsung bertambah.",
    dbEffects: [
      { label: "Catat Pengeluaran Belanja", value: "-Rp 386.000", tone: "negative" },
      { label: "Stok Biji Kopi Arabika", value: "+2.000 gram", tone: "positive" },
      { label: "Stok Susu UHT", value: "+12.000 ml", tone: "positive" },
    ],
  },
  ocr: {
    id: "ocr",
    label: "Foto & Cek Nota",
    senderNote: "WhatsApp Pemilik · 14:22 WIB",
    ownerPrompt: "[Kirim foto struk belanja atau bon pesanan #ORD-7BE15F]",
    agentTag: "Baca Foto Nota",
    botReply:
      "Foto nota sudah terbaca. Pesanan #ORD-7BE15F jam 14:18 WIB sebesar Rp 42.000 cocok dan sudah masuk catatan penjualan. Aman, tidak ada bon yang terlewat.",
    dbEffects: [
      { label: "Isi Nota Terbaca", value: "3 menu / item", tone: "neutral" },
      { label: "Cek Catatan Penjualan", value: "Cocok · Sudah masuk", tone: "positive" },
      { label: "Selisih Uang Kas", value: "Rp 0", tone: "positive" },
    ],
  },
  restock: {
    id: "restock",
    label: "Pengingat & Pesan Stok",
    senderNote: "Pengingat Otomatis · Jumat 16:00 WIB",
    ownerPrompt: "Setuju, pesan sekarang ke Supplier Kopi Nusantara",
    agentTag: "Bagian Stok & Supplier",
    botReply:
      "Akhir pekan ini diprediksi ramai. Pesanan stok #PO-2026-041 (3 kg Biji Kopi & 24 L Susu) sudah otomatis dikirim ke WhatsApp Supplier Kopi Nusantara.",
    dbEffects: [
      { label: "Perkiraan Akhir Pekan", value: "Stok cukup < 2 hari", tone: "negative" },
      { label: "Pesanan ke Supplier", value: "Sudah terkirim via WA", tone: "positive" },
      { label: "Persetujuan Pemilik", value: "Sudah disetujui", tone: "neutral" },
    ],
  },
  report: {
    id: "report",
    label: "Tanya Omzet",
    senderNote: "WhatsApp Pemilik · 21:05 WIB",
    ownerPrompt: "Omzet minggu ini berapa? Sekalian kirim file Excel-nya ya",
    agentTag: "Bagian Laporan",
    botReply:
      "Omzet 7 hari terakhir Rp 8.420.000 (Kasir 54%, QR Meja 28%, Pesan Antar 18%). Menu paling laris: Es Kopi Susu Gula Aren. File Excel rekap sudah saya lampirkan.",
    dbEffects: [
      { label: "Total Omzet 7 Hari", value: "Rp 8.420.000", tone: "positive" },
      { label: "Saran Promo Jam Sepi", value: "Diskon jam 14.00–16.00", tone: "neutral" },
      { label: "File Laporan Excel", value: "rekap-mingguan.xlsx", tone: "positive" },
    ],
  },
};

export const UMKM_PAIN_POINTS = [
  {
    problem: "Pemilik harus merangkap kasir, cek stok, rekap omzet, dan belanja sendiri",
    solution:
      "Asisten AI di WhatsApp membantu mencatat belanja, mengingatkan stok yang mau habis, dan mengirim rekap omzet harian otomatis.",
  },
  {
    problem: "Saat jam ramai, antrean kasir panjang & pesanan sering lupa dibuat barista",
    solution:
      "Pelanggan bisa pesan sendiri dari QR di meja atau dari rumah; begitu dibayar, pesanan langsung muncul di layar dapur/barista.",
  },
  {
    problem: "Bon kertas sering hilang, lupa dicatat, atau hitungan kas tidak cocok",
    solution:
      "Cukup foto nota di WhatsApp, MITRA langsung membaca isinya dan mencocokkan apakah penjualan sudah tercatat atau belum.",
  },
  {
    problem: "Bahan baku mendadak habis di akhir pekan sehingga harus belanja buru-buru",
    solution:
      "MITRA menghitung pemakaian bahan otomatis, mengingatkan sebelum habis, dan langsung menghubungi supplier begitu Anda setuju.",
  },
];

export const FEATURE_CATALOG = [
  {
    id: "kasir-pos",
    category: "Kasir & Printer Struk",
    title: "Kasir Cepat, Tetap Jalan Saat Internet Mati & Cetak Struk Bluetooth",
    summary:
      "Tampilan kasir simpel: pilih menu di kiri, lihat pesanan di kanan. Bisa tambah item dadakan di luar daftar menu, terima tunai atau QRIS, cetak langsung ke printer struk Bluetooth RPP02N, dan tetap jalan meski Wi-Fi putus.",
    highlights: [
      "Pilih menu dari daftar atau ketik pesanan manual bebas harga",
      "Wi-Fi mati tetap bisa jualan tunai, data otomatis masuk saat internet nyala lagi",
      "Langsung cetak struk 58mm ke printer Bluetooth RPP02N tanpa install driver ribet",
      "Nyaman dipakai di laptop, tablet kasir, maupun HP",
    ],
  },
  {
    id: "qr-delivery",
    category: "Pesan Online Pelanggan",
    title: "Scan QR di Meja (Dine In) & Pesan Antar GoSend / GrabExpress",
    summary:
      "Pelanggan tidak perlu download aplikasi apa pun. Scan QR di meja langsung pilih menu makan di tempat tanpa daftar akun. Buka link toko dari IG/WhatsApp langsung pesan antar dengan titik lokasi peta dan driver otomatis dipanggil.",
    highlights: [
      "QR di meja khusus pesan makan di tempat (Dine In) langsung dari kamera HP",
      "Link toko di bio IG/WA khusus pesan antar (Delivery) dengan pin alamat di peta",
      "Ongkir GoSend & GrabExpress terhitung otomatis, driver langsung dipanggil setelah lunas",
      "Pelanggan langsung dapat struk WhatsApp lengkap dengan link untuk melacak driver",
    ],
  },
  {
    id: "kds",
    category: "Dapur & Barista",
    title: "Layar Pesanan Dapur (Tanpa Kertas Bon Menumpuk)",
    summary:
      "Begitu pesanan dari kasir, QR meja, atau pesan antar sudah dibayar lunas, daftar pesanan langsung muncul rapi di layar tablet atau TV dapur. Barista tinggal ketuk status dari Disiapkan sampai Siap.",
    highlights: [
      "Hanya pesanan yang benar-benar sudah lunas yang masuk ke dapur",
      "Layar dapur bisa dibuka di tablet atau TV terpisah tanpa login akun pemilik",
      "Status pesanan di HP pelanggan ikut berubah otomatis secara langsung",
    ],
  },
  {
    id: "bom-stok",
    category: "Stok & Supplier",
    title: "Potong Bahan Otomatis, Pengingat Stok & Pesan Otomatis ke Supplier",
    summary:
      "Atur takaran bahan tiap menu (misalnya 18 gram kopi dan 150 ml susu per gelas). Tiap ada penjualan, stok bahan otomatis berkurang, sistem mengingatkan sebelum habis saat akhir pekan, dan bisa langsung kirim pesanan ke WhatsApp supplier.",
    highlights: [
      "Tiap menu terjual langsung mengurangi stok bahan baku sesuai takaran",
      "Pengingat otomatis sebelum bahan habis, terutama menjelang akhir pekan & hari libur",
      "Kirim daftar belanja ke WhatsApp supplier cukup dengan balas setuju",
      "Koreksi stok gampang lewat chat (contoh: 'Kurangi stok biji kopi 50 gram')",
    ],
  },
  {
    id: "ocr-finance",
    category: "Keuangan & Foto Nota",
    title: "Catat Belanja Lewat Foto Nota, Cek Bon & Laporan Excel Siap Unduh",
    summary:
      "Habis belanja di pasar atau supplier? Cukup foto struknya di WhatsApp. MITRA membaca daftar barang & harganya, mencatat pengeluaran, mengecek keabsahan bon kasir, dan menyusun laporan Excel bulanan otomatis.",
    highlights: [
      "Catat belanja cukup kirim chat biasa atau foto struk belanja",
      "Cek foto bon terhadap catatan kasir supaya tidak ada transaksi terlewat",
      "Pemasukan kasir, QR meja, pesan antar, dan pengeluaran terkumpul jadi satu file Excel",
    ],
  },
  {
    id: "promo-tim",
    category: "Promo, Member & Karyawan",
    title: "Saran Diskon Jam Sepi, Banner Promo, Poin Member & Absensi Staf",
    summary:
      "MITRA membantu mencari tahu jam berapa toko paling sepi lalu menyarankan promo voucher yang pas. Anda juga bisa pasang banner promo sendiri, beri poin pelanggan setia (1 poin = Rp 100), dan pantau absensi karyawan.",
    highlights: [
      "Saran voucher diskon otomatis untuk meramaikan jam sepi & menu yang jarang dibeli",
      "Pasang gambar banner promo dan atur warna tampilan halaman toko sendiri",
      "Poin pelanggan setia dan kode voucher diskon langsung terpotong otomatis saat bayar",
      "Catatan jam masuk/pulang karyawan + pisahkan akun Pemilik, Admin, dan Kasir",
    ],
  },
];

export const ROLE_JOURNEYS: Record<
  RoleTab,
  {
    id: RoleTab;
    role: string;
    headline: string;
    summary: string;
    imageSrc: string;
    imageAlt: string;
    steps: Array<{ title: string; detail: string }>;
  }
> = {
  customer: {
    id: "customer",
    role: "Pelanggan",
    headline: "Tinggal scan QR di meja atau pesan antar dari rumah, tanpa install aplikasi.",
    summary:
      "Pelanggan yang duduk di kedai cukup scan QR meja untuk langsung pesan dan bayar. Pelanggan di rumah tinggal klik link toko di Instagram atau WhatsApp untuk pesan antar lewat GoSend atau GrabExpress.",
    imageSrc: "/images/landing/cafe-table.jpg",
    imageAlt: "Pelanggan menikmati kopi dan pastry di meja kayu kedai kopi",
    steps: [
      {
        title: "Pesan di Meja (Dine In) atau Pesan Antar (Delivery)",
        detail: "Scan QR meja langsung masuk menu makan di tempat tanpa login; link toko langsung membuka menu pesan antar.",
      },
      {
        title: "Tandai Lokasi di Peta & Simpan Alamat",
        detail: "Seperti belanja di marketplace, pelanggan cukup geser pin peta sekali, simpan alamat, lalu pilih ongkir GoSend atau GrabExpress.",
      },
      {
        title: "Bayar QRIS / Transfer & Terima Link Lacak di WhatsApp",
        detail: "Begitu lunas, driver otomatis dipanggil dan pelanggan langsung menerima struk serta link untuk memantau posisi driver di WhatsApp.",
      },
    ],
  },
  cashier: {
    id: "cashier",
    role: "Kasir & Barista",
    headline: "Kasir enteng dipakai saat ramai, tetap jalan kalau Wi-Fi mati, langsung cetak struk.",
    summary:
      "Kasir tinggal ketuk menu atau tambah pesanan manual jika ada permintaan khusus, langsung cetak ke printer struk Bluetooth RPP02N, dan pesanan otomatis terkirim ke layar barista di dapur.",
    imageSrc: "/images/landing/cafe-counter.jpg",
    imageAlt: "Barista dan kasir menyiapkan kopi di meja konter kedai kopi",
    steps: [
      {
        title: "Kasir Cepat & Aman Saat Internet Mati",
        detail: "Kalau Wi-Fi kedai mendadak putus, kasir tetap bisa terima pembayaran tunai dan mencatat pesanan; datanya masuk otomatis begitu internet normal.",
      },
      {
        title: "Cetak Struk Bluetooth 58mm Tanpa Ribet",
        detail: "Printer RPP02N langsung tersambung dari browser Chrome/Edge dan otomatis diingat, jadi tidak perlu pasang ulang tiap buka kasir.",
      },
      {
        title: "Layar Barista Rapi Tanpa Bon Kertas",
        detail: "Pesanan dari kasir, QR meja, dan pesan antar muncul berurutan di layar dapur sehingga tidak ada pesanan yang terlewat.",
      },
    ],
  },
  owner: {
    id: "owner",
    role: "Pemilik Usaha",
    headline: "Pantau omzet, foto nota belanja, dan pesan stok ke supplier cukup dari WhatsApp.",
    summary:
      "Pemilik tidak perlu buka laptop setiap hari atau belajar aplikasi pembukuan yang rumit. Semua angka penting, peringatan stok menipis, dan laporan Excel bisa diminta langsung lewat chat WhatsApp.",
    imageSrc: "/images/landing/kitchen-pass.jpg",
    imageAlt: "Dapur kafe dengan hidangan siap saji di meja pass",
    steps: [
      {
        title: "Stok Bahan Berkurang Otomatis & Pengingat Sebelum Habis",
        detail: "Setiap gelas kopi terjual langsung memotong takaran bahan baku. Sebelum stok habis di akhir pekan, Anda langsung dapat pesan WhatsApp.",
      },
      {
        title: "Saran Promo Jam Sepi & Banner Toko Sendiri",
        detail: "Sistem membantu menyarankan voucher di jam sepi dan Anda bisa mengganti banner promo halaman toko kapan saja.",
      },
      {
        title: "Laporan Excel, Absensi Karyawan & Banyak Cabang",
        detail: "Semua omzet dan pengeluaran rapi dalam satu file Excel (.xlsx), lengkap dengan catatan absensi staf dan pengaturan cabang.",
      },
    ],
  },
};

export const COMPARISON_ROWS: Array<{
  feature: string;
  mitra: boolean;
  majoo: boolean;
  moka: boolean;
  bukuWarung: boolean;
}> = [
  { feature: "Kelola & tanya laporan lewat WhatsApp Pemilik", mitra: true, majoo: false, moka: false, bukuWarung: false },
  { feature: "4 Asisten AI otomatis (Keuangan, Laporan, Stok, Pengatur)", mitra: true, majoo: false, moka: false, bukuWarung: false },
  { feature: "Pesan stok otomatis ke WhatsApp supplier", mitra: true, majoo: false, moka: false, bukuWarung: false },
  { feature: "Pengingat sebelum stok habis (cek kalender & akhir pekan)", mitra: true, majoo: false, moka: false, bukuWarung: false },
  { feature: "Saran promo voucher otomatis di jam sepi", mitra: true, majoo: false, moka: false, bukuWarung: false },
  { feature: "Pesan mandiri lewat QR meja & pesan antar driver", mitra: true, majoo: true, moka: true, bukuWarung: false },
  { feature: "Paket fleksibel sesuai kebutuhan usaha", mitra: true, majoo: true, moka: false, bukuWarung: false },
  { feature: "Pemilik cukup pakai WhatsApp tanpa aplikasi baru", mitra: true, majoo: false, moka: false, bukuWarung: false },
];

export const SUBSCRIPTION_PLANS = [
  {
    id: "starter",
    name: "Starter",
    description: "Pas untuk kedai atau warung baru yang ingin mulai merapikan kasir, stok, dan catat belanja lewat WhatsApp.",
    monthly: 99000,
    yearly: 990000,
    featured: false,
    features: [
      "Kasir POS & tetap jalan saat Wi-Fi mati",
      "Catat stok bahan baku & buku kas",
      "Asisten WhatsApp & baca foto nota belanja",
      "Cetak struk Bluetooth 58mm (RPP02N)",
    ],
  },
  {
    id: "pro",
    name: "Pro Business",
    description: "Pilihan utama untuk kedai kopi dan kafe yang ingin QR meja, pesan antar GoSend/Grab, dan potong bahan otomatis.",
    monthly: 149000,
    yearly: 1490000,
    featured: true,
    features: [
      "Hingga 3 cabang usaha",
      "Produk & takaran bahan otomatis tanpa batas",
      "Baca foto nota & pengingat stok sebelum habis",
      "QR Meja (Dine In) & Pesan Antar GoSend/Grab",
      "Terima QRIS/Transfer & cetak struk 58mm",
      "Unduh laporan keuangan Excel (.xlsx)",
    ],
  },
  {
    id: "growth",
    name: "Growth",
    description: "Cocok untuk usaha yang sudah punya tim kasir, beberapa supplier tetap, dan ingin pesan stok otomatis.",
    monthly: 249000,
    yearly: 2490000,
    featured: false,
    features: [
      "Semua fitur paket Pro Business",
      "4 Asisten AI lengkap (Keuangan, Laporan, Stok)",
      "Kirim pesanan stok otomatis ke WhatsApp supplier",
      "Saran promo jam sepi & absensi karyawan",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise Scale",
    description: "Untuk usaha dengan banyak cabang, gudang terpisah, dan kebutuhan pendampingan prioritas.",
    monthly: 399000,
    yearly: 3990000,
    featured: false,
    features: [
      "Cabang & gudang tanpa batas",
      "Asisten AI prioritas tinggi",
      "Pesan stok ke banyak supplier & banyak gudang",
      "WhatsApp notifikasi khusus & bantuan 24/7",
    ],
  },
];

export const GENERAL_FAQS = [
  {
    q: "Apakah saya harus paham IT untuk memakai MITRA?",
    a: "Tidak perlu. Kasirnya dibuat sederhana tinggal ketuk menu, dan untuk pemilik cukup pakai WhatsApp biasa. Tinggal kirim chat 'Beli kopi 2kg 170rb' atau foto struk belanja, semua langsung tercatat rapi.",
  },
  {
    q: "Apakah pelanggan harus download aplikasi dulu kalau mau pesan?",
    a: "Tidak. Pelanggan di meja tinggal scan QR pakai kamera HP, sedangkan pelanggan dari rumah tinggal buka link toko di Instagram/WhatsApp untuk pesan antar lewat GoSend atau GrabExpress.",
  },
  {
    q: "Bagaimana kalau Wi-Fi di kedai mendadak mati?",
    a: "Kasir tetap bisa dipakai seperti biasa untuk pembayaran tunai dan cetak struk. Semua transaksi disimpan sementara di perangkat kasir, lalu otomatis masuk laporan begitu internet nyala kembali.",
  },
  {
    q: "Printer struk apa yang cocok dipakai?",
    a: "Anda bisa langsung memakai printer struk Bluetooth 58mm yang populer di pasaran seperti RPP02N langsung dari Google Chrome atau Edge, tanpa perlu install driver yang rumit.",
  },
];

export function formatRupiah(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}
