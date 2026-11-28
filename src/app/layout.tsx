import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KELOKRA WASH — Sistem Kasir & Manajemen Laundry (wash.kelokra)",
  description:
    "Platform Kasir & Manajemen Laundry Multi-Tenant Modern KELOKRA WASH. Mendukung Transaksi Kiloan/Satuan/Express, Jadwal Pengambilan, Notifikasi WhatsApp Otomatis, Tracking Cucian, Pickup & Delivery, dan Laporan Keuangan.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#0F2933",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-[#F8FAFC] text-[#0F2933]">
        {children}
      </body>
    </html>
  );
}
