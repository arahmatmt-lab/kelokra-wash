"use client";

import React, { useState } from "react";
import {
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Truck,
  MessageCircle,
  Printer,
  QrCode,
  ArrowRight,
  MapPin,
  Phone,
  Sparkles,
  Zap,
  Banknote,
  History,
  Save,
  RotateCcw,
  UserCheck,
  Tag,
  X,
} from "lucide-react";
import {
  DeliveryTrackingStatus,
  LaundryOrderStatus,
  SaleTransaction,
  StoreSettings,
} from "@/types/nextpos";
import {
  buildCustomerWaUrl,
  buildLaundryWhatsappMessage,
  formatDateTimeLabel,
  formatIDR,
  getLaundryStatusMeta,
} from "@/lib/format";
import { escapeHtml } from "@/lib/security";

interface LaundryOrdersTrackingViewProps {
  mode: "orders" | "pickup-delivery" | "whatsapp-center";
  sales: SaleTransaction[];
  storeSettings: StoreSettings;
  actorName: string;
  onUpdateLaundryStatus: (
    saleId: string,
    nextStatus: LaundryOrderStatus,
    note?: string
  ) => void;
  onSettlePayment: (saleId: string) => void;
  onUpdateDeliveryInfo: (
    saleId: string,
    deliveryStatus: DeliveryTrackingStatus,
    courierName: string
  ) => void;
  onUpdateSettings: (next: StoreSettings) => void;
  onNavigate?: (menu: string) => void;
}

const LAUNDRY_STAGES: { id: LaundryOrderStatus; label: string }[] = [
  { id: "DITERIMA", label: "Diterima" },
  { id: "DIPROSES", label: "Dicuci" },
  { id: "PENGERINGAN", label: "Pengeringan" },
  { id: "PENYETRIKAAN", label: "Setrika & Packing" },
  { id: "SIAP_DIAMBIL", label: "Siap Diambil" },
  { id: "SUDAH_DIAMBIL", label: "Sudah Diambil" },
];

const DELIVERY_STAGES: { id: DeliveryTrackingStatus; label: string }[] = [
  { id: "MENUNGGU_JEMPUT", label: "Menunggu Jemput" },
  { id: "SEDANG_DIJEMPUT", label: "Sedang Dijemput" },
  { id: "DI_OUTLET", label: "Diproses di Outlet" },
  { id: "SIAP_ANTAR", label: "Siap Diantar" },
  { id: "SEDANG_DIANTAR", label: "Sedang Diantar Kurir" },
  { id: "TERKIRIM", label: "Terkirim ke Pelanggan" },
];

export function LaundryOrdersTrackingView({
  mode,
  sales,
  storeSettings,
  actorName,
  onUpdateLaundryStatus,
  onSettlePayment,
  onUpdateDeliveryInfo,
  onUpdateSettings,
  onNavigate,
}: LaundryOrdersTrackingViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("SEMUA");
  const [ordersSubTab, setOrdersSubTab] = useState<"daftar" | "portal">(
    "daftar"
  );
  const [portalInvoiceInput, setPortalInvoiceInput] = useState("");
  const [selectedHistorySale, setSelectedHistorySale] =
    useState<SaleTransaction | null>(null);

  // WhatsApp Template Editor state
  const [tplReceived, setTplReceived] = useState(
    storeSettings.waTemplateOrderReceived || ""
  );
  const [tplReady, setTplReady] = useState(
    storeSettings.waTemplateOrderReady || ""
  );
  const [tplStatus, setTplStatus] = useState(
    storeSettings.waTemplateStatusUpdate || ""
  );
  const [tplReminder, setTplReminder] = useState(
    storeSettings.waTemplatePaymentReminder || ""
  );
  const [autoOpenWa, setAutoOpenWa] = useState(
    storeSettings.autoOpenWhatsappOnCheckout !== false
  );

  const activeSales = sales.filter((s) => s.status === "COMPLETED");

  const isOrderOverdue = (s: SaleTransaction): boolean => {
    const st = s.laundryStatus || "DITERIMA";
    if (st === "SUDAH_DIAMBIL" || st === "SIAP_DIAMBIL") return false;
    if (!s.estimatedReadyAt) return false;
    const due = new Date(s.estimatedReadyAt).getTime();
    if (Number.isNaN(due)) return false;
    return Date.now() > due;
  };

  // KPI Counts
  const receivedCount = activeSales.filter(
    (s) => (s.laundryStatus || "DITERIMA") === "DITERIMA"
  ).length;
  const inProcessCount = activeSales.filter((s) =>
    ["DIPROSES", "PENGERINGAN", "PENYETRIKAAN"].includes(
      s.laundryStatus || "DITERIMA"
    )
  ).length;
  const readyCount = activeSales.filter(
    (s) => s.laundryStatus === "SIAP_DIAMBIL"
  ).length;
  const completedCount = activeSales.filter(
    (s) => s.laundryStatus === "SUDAH_DIAMBIL"
  ).length;
  const overdueCount = activeSales.filter((s) => isOrderOverdue(s)).length;

  const handleOpenWhatsApp = (
    sale: SaleTransaction,
    type:
      | "ORDER_RECEIVED"
      | "ORDER_READY"
      | "STATUS_UPDATE"
      | "PAYMENT_REMINDER"
  ) => {
    const msg = buildLaundryWhatsappMessage(sale, storeSettings, type);
    const url = buildCustomerWaUrl(sale.customerPhone, msg);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleAdvanceNextStage = (
    sale: SaleTransaction,
    autoNotifyWa: boolean
  ) => {
    const current = sale.laundryStatus || "DITERIMA";
    const idx = LAUNDRY_STAGES.findIndex((st) => st.id === current);
    const nextStage =
      idx >= 0 && idx < LAUNDRY_STAGES.length - 1
        ? LAUNDRY_STAGES[idx + 1].id
        : "SUDAH_DIAMBIL";
    onUpdateLaundryStatus(sale.id, nextStage);

    if (autoNotifyWa && sale.customerPhone) {
      const updatedSale: SaleTransaction = {
        ...sale,
        laundryStatus: nextStage,
      };
      const waType =
        nextStage === "SIAP_DIAMBIL" ? "ORDER_READY" : "STATUS_UPDATE";
      handleOpenWhatsApp(updatedSale, waType);
    }
  };

  const handlePrintGarmentLabel = (sale: SaleTransaction) => {
    const safeStore = escapeHtml(storeSettings.storeName);
    const safeInv = escapeHtml(sale.invoiceNumber);
    const safeCust = escapeHtml(sale.customerName);
    const safePhone = escapeHtml(sale.customerPhone || "-");
    const safeReady = escapeHtml(
      sale.estimatedReadyLabel || formatDateTimeLabel(sale.estimatedReadyAt)
    );
    const safePerfume = escapeHtml(sale.perfumeVariant || "-");
    const safePrio = escapeHtml(sale.priority || "REGULER");
    const itemsSummary = sale.items
      .map(
        (i) =>
          `${escapeHtml(i.productName)} (${i.quantity} ${escapeHtml(
            i.unit || "kg"
          )})`
      )
      .join(", ");

    const win = window.open("", "_blank", "width=400,height=520");
    if (!win) return;
    win.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Label Pakaian ${safeInv}</title>
          <style>
            body { font-family: Arial, sans-serif; width: 58mm; margin: 0 auto; padding: 6px; color: #000; }
            .card { border: 2px solid #000; border-radius: 6px; padding: 8px; text-align: center; }
            .inv { font-size: 16px; font-weight: 900; letter-spacing: 0.5px; margin: 4px 0; }
            .prio { display: inline-block; background: #000; color: #fff; font-size: 11px; font-weight: bold; padding: 2px 8px; border-radius: 4px; }
            .cust { font-size: 14px; font-weight: bold; margin-top: 6px; }
            .meta { font-size: 11px; text-align: left; margin-top: 6px; border-top: 1px dashed #000; padding-top: 6px; }
            .barcode { font-family: 'Courier New', monospace; font-size: 14px; font-weight: bold; letter-spacing: 3px; margin-top: 8px; padding: 4px; border: 1px solid #000; }
          </style>
        </head>
        <body onload="window.print(); window.close();">
          <div class="card">
            <div style="font-size:10px;font-weight:bold;">${safeStore} — LABEL CUCIAN</div>
            <div class="inv">${safeInv}</div>
            <div class="prio">${safePrio}</div>
            <div class="cust">${safeCust}</div>
            <div style="font-size:11px;">WA: ${safePhone}</div>
            <div class="meta">
              <div><b>Layanan:</b> ${itemsSummary}</div>
              ${
                sale.garmentCount
                  ? `<div><b>Jml Potong:</b> ${sale.garmentCount} Pcs</div>`
                  : ""
              }
              <div><b>Parfum:</b> ${safePerfume}</div>
              <div><b>Diambil:</b> ${safeReady}</div>
            </div>
            <div class="barcode">||| ${safeInv} |||</div>
          </div>
        </body>
      </html>
    `);
    win.document.close();
  };

  // ============================================================================
  // MODE 1: MENU C — PESANAN & TRACKING (+ MENU L PORTAL PELANGGAN & QR LABEL)
  // ============================================================================
  if (mode === "orders") {
    const filteredOrders = activeSales.filter((s) => {
      const st = s.laundryStatus || "DITERIMA";
      if (statusFilter === "TERLAMBAT") {
        if (!isOrderOverdue(s)) return false;
      } else if (statusFilter === "EXPRESS") {
        if (s.priority !== "EXPRESS" && s.priority !== "KILAT") return false;
      } else if (statusFilter === "BELUM_LUNAS") {
        if ((s.remainingBalance || 0) <= 0 && s.paymentStatus === "LUNAS")
          return false;
      } else if (statusFilter !== "SEMUA" && st !== statusFilter) {
        return false;
      }

      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;
      return (
        s.invoiceNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        (s.customerPhone || "").toLowerCase().includes(q)
      );
    });

    const portalMatchedSale = portalInvoiceInput.trim()
      ? activeSales.find(
          (s) =>
            s.invoiceNumber.toLowerCase() ===
              portalInvoiceInput.trim().toLowerCase() ||
            s.invoiceNumber
              .toLowerCase()
              .includes(portalInvoiceInput.trim().toLowerCase())
        )
      : activeSales[0] || null;

    return (
      <div className="space-y-5">
        {/* Header & Sub-Tab Switcher */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold mb-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Tracking Cucian &amp; Update WhatsApp Real-Time</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-navy-800">
              Pesanan &amp; Tracking Laundry
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Pantau proses pencucian, pengeringan, setrika, hingga siap diambil — kirim notifikasi WA ke pemesan dengan 1 klik.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setOrdersSubTab("daftar")}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                ordersSubTab === "daftar"
                  ? "bg-navy-800 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Daftar &amp; Tracking Pesanan ({activeSales.length})
            </button>
            <button
              onClick={() => setOrdersSubTab("portal")}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 ${
                ordersSubTab === "portal"
                  ? "bg-emerald-500 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Portal Cek Status Invoice</span>
            </button>
          </div>
        </div>

        {/* KPI Cards Status Cucian */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          <div
            onClick={() => setStatusFilter("DITERIMA")}
            className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card cursor-pointer hover:border-emerald-400 transition"
          >
            <p className="text-xs font-bold text-slate-500">Baru Diterima</p>
            <p className="text-2xl font-extrabold text-navy-800 mt-1">
              {receivedCount}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">Menunggu cuci</p>
          </div>

          <div
            onClick={() => setStatusFilter("DIPROSES")}
            className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card cursor-pointer hover:border-sky-400 transition"
          >
            <p className="text-xs font-bold text-sky-700">Sedang Diproses</p>
            <p className="text-2xl font-extrabold text-sky-700 mt-1">
              {inProcessCount}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Cuci / Kering / Setrika
            </p>
          </div>

          <div
            onClick={() => setStatusFilter("SIAP_DIAMBIL")}
            className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-card cursor-pointer hover:border-emerald-500 transition"
          >
            <p className="text-xs font-bold text-emerald-700">Siap Diambil</p>
            <p className="text-2xl font-extrabold text-emerald-600 mt-1">
              {readyCount}
            </p>
            <p className="text-[11px] text-emerald-600 font-semibold mt-0.5">
              Siap kirim WA selesai
            </p>
          </div>

          <div
            onClick={() => setStatusFilter("SUDAH_DIAMBIL")}
            className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card cursor-pointer hover:border-navy-800 transition"
          >
            <p className="text-xs font-bold text-slate-500">Sudah Diambil</p>
            <p className="text-2xl font-extrabold text-navy-800 mt-1">
              {completedCount}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">Pesanan selesai</p>
          </div>

          <div
            onClick={() => setStatusFilter("TERLAMBAT")}
            className="bg-white rounded-2xl border border-rose-200 p-4 shadow-card cursor-pointer hover:border-rose-400 transition"
          >
            <p className="text-xs font-bold text-rose-600 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Terlambat</span>
            </p>
            <p className="text-2xl font-extrabold text-rose-600 mt-1">
              {overdueCount}
            </p>
            <p className="text-[11px] text-rose-500 mt-0.5">
              Lewat estimasi selesai
            </p>
          </div>
        </div>

        {ordersSubTab === "portal" ? (
          /* PORTAL PELANGGAN CEK STATUS INVOICE (MENU L) */
          <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-card space-y-5">
            <div className="max-w-xl space-y-2">
              <h2 className="text-lg font-extrabold text-navy-800">
                Portal Cek Status Pesanan Pelanggan (Via Nomor Invoice)
              </h2>
              <p className="text-xs text-slate-500">
                Masukkan nomor nota/invoice (contoh: <b>WSH-2026-xxxx</b>) untuk melihat tahapan pengerjaan cucian, estimasi waktu selesai, dan status pembayaran.
              </p>
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={portalInvoiceInput}
                  onChange={(e) => setPortalInvoiceInput(e.target.value)}
                  placeholder="Ketik Nomor Invoice Laundry..."
                  className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-navy-800 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {portalMatchedSale ? (
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <span className="text-xs font-bold text-emerald-600 uppercase">
                      Invoice #{portalMatchedSale.invoiceNumber}
                    </span>
                    <h3 className="text-lg font-extrabold text-navy-800">
                      {portalMatchedSale.customerName} (
                      {portalMatchedSale.customerPhone || "-"})
                    </h3>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                      getLaundryStatusMeta(portalMatchedSale.laundryStatus)
                        .badgeClass
                    }`}
                  >
                    {
                      getLaundryStatusMeta(portalMatchedSale.laundryStatus)
                        .label
                    }
                  </span>
                </div>

                {/* Progress Stepper */}
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                  {LAUNDRY_STAGES.map((st, idx) => {
                    const currentIdx = getLaundryStatusMeta(
                      portalMatchedSale.laundryStatus
                    ).stepIndex;
                    const passed = idx <= currentIdx;
                    return (
                      <div
                        key={st.id}
                        className={`p-2.5 rounded-xl border text-center ${
                          passed
                            ? "bg-emerald-50 border-emerald-400 text-emerald-800"
                            : "bg-white border-slate-200 text-slate-400"
                        }`}
                      >
                        <p className="text-[10px] font-extrabold uppercase">
                          Tahap {idx + 1}
                        </p>
                        <p className="text-xs font-extrabold mt-0.5">
                          {st.label}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <p className="text-slate-400 font-semibold">
                      Estimasi Selesai / Diambil
                    </p>
                    <p className="text-sm font-extrabold text-navy-800 mt-0.5">
                      {portalMatchedSale.estimatedReadyLabel ||
                        formatDateTimeLabel(
                          portalMatchedSale.estimatedReadyAt
                        )}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <p className="text-slate-400 font-semibold">
                      Status Pembayaran
                    </p>
                    <p className="text-sm font-extrabold text-emerald-700 mt-0.5">
                      {portalMatchedSale.paymentStatus || "LUNAS"} •{" "}
                      {formatIDR(portalMatchedSale.grandTotal)}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <p className="text-slate-400 font-semibold">
                      Metode Pengambilan
                    </p>
                    <p className="text-sm font-extrabold text-navy-800 mt-0.5">
                      {portalMatchedSale.deliveryType === "DELIVERY"
                        ? "Diantar ke Alamat"
                        : portalMatchedSale.deliveryType === "PICKUP_DELIVERY"
                        ? "Jemput & Antar"
                        : "Ambil Sendiri di Outlet"}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-slate-400">
                Belum ada pesanan yang cocok dengan nomor invoice tersebut.
              </div>
            )}
          </div>
        ) : (
          /* DAFTAR PESANAN & TRACKING UTAMA */
          <>
            {/* Filter & Search Bar */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-card space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[240px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nomor invoice, nama pemesan, atau nomor WA..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-navy-800 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {onNavigate && (
                  <button
                    onClick={() => onNavigate("pos")}
                    className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs sm:text-sm font-extrabold shadow-xs transition flex items-center gap-1.5"
                  >
                    <span>+ Transaksi Laundry Baru</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {[
                  { id: "SEMUA", label: "Semua Pesanan" },
                  { id: "DITERIMA", label: "Diterima" },
                  { id: "DIPROSES", label: "Dicuci" },
                  { id: "PENGERINGAN", label: "Pengeringan" },
                  { id: "PENYETRIKAAN", label: "Setrika" },
                  { id: "SIAP_DIAMBIL", label: "Siap Diambil" },
                  { id: "SUDAH_DIAMBIL", label: "Sudah Diambil" },
                  { id: "BELUM_LUNAS", label: "DP / Belum Lunas" },
                  { id: "EXPRESS", label: "⚡ Express / Kilat" },
                  { id: "TERLAMBAT", label: "⚠️ Terlambat" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                      statusFilter === tab.id
                        ? "bg-emerald-500 text-white shadow-xs"
                        : "bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/80"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Order Cards List */}
            {filteredOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center space-y-3 shadow-card">
                <p className="text-sm font-extrabold text-navy-800">
                  Belum Ada Pesanan Laundry pada Filter Ini
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Buat pesanan baru melalui menu <b>Transaksi Laundry (Kasir)</b>. Setiap pesanan akan otomatis muncul di sini untuk dipantau proses pengerjaannya.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredOrders.map((sale) => {
                  const currentStatus = sale.laundryStatus || "DITERIMA";
                  const statusMeta = getLaundryStatusMeta(currentStatus);
                  const overdue = isOrderOverdue(sale);
                  const hasRemaining = (sale.remainingBalance || 0) > 0;
                  const isExpress =
                    sale.priority === "EXPRESS" || sale.priority === "KILAT";

                  return (
                    <div
                      key={sale.id}
                      className={`bg-white rounded-2xl border p-4 sm:p-5 shadow-card space-y-4 transition ${
                        overdue
                          ? "border-rose-300 ring-1 ring-rose-200"
                          : currentStatus === "SIAP_DIAMBIL"
                          ? "border-emerald-400"
                          : "border-slate-200/80"
                      }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-navy-800 font-mono">
                              {sale.invoiceNumber}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                            {isExpress && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-extrabold inline-flex items-center gap-1">
                                <Zap className="w-3 h-3" />
                                {sale.priority}
                              </span>
                            )}
                            {overdue && (
                              <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 text-[10px] font-extrabold inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" />
                                Terlambat Ambil/Selesai
                              </span>
                            )}
                            {sale.deliveryType &&
                              sale.deliveryType !== "AMBIL_SENDIRI" && (
                                <span className="px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-extrabold inline-flex items-center gap-1">
                                  <Truck className="w-3 h-3" />
                                  {sale.deliveryType === "DELIVERY"
                                    ? "Layanan Antar"
                                    : "Jemput & Antar"}
                                </span>
                              )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                            <span className="font-extrabold text-navy-800">
                              👤 {sale.customerName}
                            </span>
                            {sale.customerPhone && (
                              <span className="text-emerald-700 font-bold">
                                📱 {sale.customerPhone}
                              </span>
                            )}
                            <span>
                              ⏰ Diambil:{" "}
                              <b className="text-navy-800">
                                {sale.estimatedReadyLabel ||
                                  formatDateTimeLabel(sale.estimatedReadyAt)}
                              </b>
                            </span>
                          </div>

                          {sale.customerAddress && (
                            <p className="text-xs text-slate-500">
                              📍 Alamat: <b>{sale.customerAddress}</b>
                            </p>
                          )}
                        </div>

                        {/* Payment Badge & Total */}
                        <div className="flex items-center gap-3 self-start md:self-center">
                          <div className="text-right">
                            <p className="text-base font-extrabold text-navy-800">
                              {formatIDR(sale.grandTotal)}
                            </p>
                            {hasRemaining ? (
                              <p className="text-[11px] font-extrabold text-rose-600">
                                {sale.paymentStatus || "DP"} • Sisa:{" "}
                                {formatIDR(sale.remainingBalance || 0)}
                              </p>
                            ) : (
                              <p className="text-[11px] font-extrabold text-emerald-600">
                                LUNAS ({sale.paymentMethod})
                              </p>
                            )}
                          </div>

                          {hasRemaining && (
                            <button
                              onClick={() => onSettlePayment(sale.id)}
                              className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold shadow-xs transition flex items-center gap-1"
                              title="Tandai Sisa Tagihan Lunas"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              <span>Lunasi</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Items & Details */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 p-3 rounded-xl">
                        <div className="space-y-0.5">
                          <p className="font-bold text-navy-800">
                            {sale.items
                              .map(
                                (i) =>
                                  `${i.productName} (${i.quantity} ${
                                    i.unit || "kg"
                                  })`
                              )
                              .join(" • ")}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {sale.garmentCount
                              ? `${sale.garmentCount} potong pakaian • `
                              : ""}
                            Parfum: {sale.perfumeVariant || "Standar"}
                            {sale.notes ? ` • Catatan: "${sale.notes}"` : ""}
                          </p>
                        </div>

                        <button
                          onClick={() => setSelectedHistorySale(sale)}
                          className="text-[11px] font-bold text-slate-500 hover:text-navy-800 inline-flex items-center gap-1"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>
                            Riwayat Status ({sale.statusHistory?.length || 1})
                          </span>
                        </button>
                      </div>

                      {/* 3 Tombol Aksi Utama untuk Pengguna Awam + Tahapan Lengkap */}
                      <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200/80 space-y-2.5">
                        <p className="text-[11px] font-extrabold text-navy-800">
                          👇 Klik Tombol di Bawah Sesuai Kondisi Baju Saat Ini:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateLaundryStatus(sale.id, "DIPROSES")
                            }
                            className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                              ["DIPROSES", "PENGERINGAN", "PENYETRIKAAN"].includes(
                                currentStatus
                              )
                                ? "bg-sky-600 border-sky-600 text-white shadow-xs"
                                : "bg-white border-slate-200 text-navy-800 hover:border-sky-400"
                            }`}
                          >
                            <Clock className="w-4 h-4 shrink-0" />
                            <span>1. Sedang Dicuci / Diproses</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              onUpdateLaundryStatus(sale.id, "SIAP_DIAMBIL");
                              const updated: SaleTransaction = {
                                ...sale,
                                laundryStatus: "SIAP_DIAMBIL",
                              };
                              handleOpenWhatsApp(updated, "ORDER_READY");
                            }}
                            className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                              currentStatus === "SIAP_DIAMBIL"
                                ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                                : "bg-emerald-500 hover:bg-emerald-600 border-emerald-500 text-white shadow-xs"
                            }`}
                          >
                            <MessageCircle className="w-4 h-4 shrink-0" />
                            <span>2. Cucian Selesai &amp; Kabari WA</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (hasRemaining) {
                                onSettlePayment(sale.id);
                              }
                              onUpdateLaundryStatus(sale.id, "SUDAH_DIAMBIL");
                            }}
                            className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                              currentStatus === "SUDAH_DIAMBIL"
                                ? "bg-navy-800 border-navy-800 text-white shadow-xs"
                                : "bg-white border-slate-200 text-navy-800 hover:border-navy-800"
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>
                              3. Sudah Diambil{" "}
                              {hasRemaining ? "(+ Lunasi)" : "(Selesai)"}
                            </span>
                          </button>
                        </div>

                        {/* Tahapan Detail Opsional (6 Tahap) */}
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-1">
                          {LAUNDRY_STAGES.map((st, idx) => {
                            const isCurrent = currentStatus === st.id;
                            const isDone = idx < statusMeta.stepIndex;
                            return (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() =>
                                  onUpdateLaundryStatus(sale.id, st.id)
                                }
                                className={`py-1.5 px-2 rounded-lg border text-[10px] font-bold transition flex items-center justify-center gap-1 ${
                                  isCurrent
                                    ? "bg-navy-800 border-navy-800 text-white"
                                    : isDone
                                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                    : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                                }`}
                              >
                                {isDone && (
                                  <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                )}
                                <span className="truncate">{st.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Quick Action Buttons: Kirim Ulang Nota WA & Cetak Label */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenWhatsApp(sale, "ORDER_RECEIVED")
                            }
                            className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold transition inline-flex items-center gap-1.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Kirim Ulang Nota WA</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handlePrintGarmentLabel(sale)}
                          className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy-800 text-xs font-bold transition inline-flex items-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Cetak Label Pakaian</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Modal Riwayat Perubahan Status */}
        {selectedHistorySale && (
          <div className="fixed inset-0 z-50 bg-navy-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-navy-800">
                    Riwayat Status Pesanan
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedHistorySale.invoiceNumber} •{" "}
                    {selectedHistorySale.customerName}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedHistorySale(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {(selectedHistorySale.statusHistory || []).map((h, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-navy-800">
                        {getLaundryStatusMeta(h.status).label}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatDateTimeLabel(h.timestamp)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Oleh: <b>{h.actor}</b> {h.note ? `• ${h.note}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // MODE 2: MENU K — PICKUP & DELIVERY (LAYANAN JEMPUT & ANTAR CUCIAN)
  // ============================================================================
  if (mode === "pickup-delivery") {
    const deliverySales = activeSales.filter(
      (s) =>
        s.deliveryType === "DELIVERY" ||
        s.deliveryType === "PICKUP_DELIVERY" ||
        Boolean(s.customerAddress)
    );

    return (
      <div className="space-y-5">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold mb-1.5">
              <Truck className="w-3.5 h-3.5" />
              <span>Manajemen Kurir &amp; Antar-Jemput Cucian</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-navy-800">
              Pickup &amp; Delivery Laundry
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Pantau alamat penjemputan &amp; pengantaran pelanggan, penugasan kurir, dan hubungi pelanggan langsung via WhatsApp.
            </p>
          </div>

          {onNavigate && (
            <button
              onClick={() => onNavigate("pos")}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs sm:text-sm font-extrabold shadow-xs transition"
            >
              + Buat Pesanan Antar-Jemput
            </button>
          )}
        </div>

        {deliverySales.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center space-y-3 shadow-card">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <Truck className="w-6 h-6" />
            </div>
            <p className="text-sm font-extrabold text-navy-800">
              Belum Ada Pesanan Layanan Antar-Jemput
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Saat membuat transaksi di menu <b>Transaksi Laundry</b>, pilih opsi{" "}
              <b>Layanan Antar (Delivery)</b> atau <b>Jemput &amp; Antar</b> dan masukkan alamat pelanggan.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {deliverySales.map((sale) => {
              const curDelStatus = sale.deliveryStatus || "DI_OUTLET";
              return (
                <div
                  key={sale.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-card space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-navy-800 font-mono">
                          {sale.invoiceNumber}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-extrabold">
                          {sale.deliveryType === "PICKUP_DELIVERY"
                            ? "Jemput & Antar"
                            : "Layanan Antar"}
                        </span>
                        <span className="text-xs font-bold text-slate-500">
                          Ongkir: {formatIDR(sale.deliveryFee || 0)}
                        </span>
                      </div>
                      <p className="text-sm font-extrabold text-navy-800">
                        👤 {sale.customerName} ({sale.customerPhone || "-"})
                      </p>
                      <p className="text-xs text-slate-600 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span>
                          Alamat:{" "}
                          <b>{sale.customerAddress || "Alamat belum diisi"}</b>
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        defaultValue={sale.courierName || ""}
                        placeholder="Nama Kurir..."
                        onBlur={(e) =>
                          onUpdateDeliveryInfo(
                            sale.id,
                            curDelStatus,
                            e.target.value
                          )
                        }
                        className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-navy-800 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        onClick={() => handleOpenWhatsApp(sale, "ORDER_READY")}
                        className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>Hubungi WA Pelanggan</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5">
                    {DELIVERY_STAGES.map((st) => {
                      const active = curDelStatus === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            onUpdateDeliveryInfo(
                              sale.id,
                              st.id,
                              sale.courierName || actorName
                            )
                          }
                          className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition ${
                            active
                              ? "bg-navy-800 border-navy-800 text-white"
                              : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // MODE 3: MENU J — NOTIFIKASI WHATSAPP & PENGATURAN TEMPLATE PESAN
  // ============================================================================
  const readyToNotifySales = activeSales.filter(
    (s) => s.laundryStatus === "SIAP_DIAMBIL"
  );
  const unpaidSales = activeSales.filter(
    (s) => (s.remainingBalance || 0) > 0 || s.paymentStatus !== "LUNAS"
  );

  const handleSaveTemplates = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      ...storeSettings,
      autoOpenWhatsappOnCheckout: autoOpenWa,
      waTemplateOrderReceived: tplReceived,
      waTemplateOrderReady: tplReady,
      waTemplateStatusUpdate: tplStatus,
      waTemplatePaymentReminder: tplReminder,
    });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-card">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold mb-1.5">
          <MessageCircle className="w-3.5 h-3.5" />
          <span>WhatsApp Automation &amp; Template Notifikasi Laundry</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-navy-800">
          Pusat Notifikasi WhatsApp Pelanggan
        </h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Kirim pesan WhatsApp otomatis langsung ke nomor pemesan saat transaksi dibuat, cucian selesai, maupun pengingat pembayaran DP.
        </p>
      </div>

      {/* Antrean Cepat Kirim WA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-card space-y-3">
          <h2 className="text-base font-extrabold text-navy-800">
            ✨ Siap Diambil — Kirim WA Cucian Selesai (
            {readyToNotifySales.length})
          </h2>
          {readyToNotifySales.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">
              Belum ada pesanan berstatus Siap Diambil saat ini.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {readyToNotifySales.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-extrabold text-navy-800">
                      {s.customerName} ({s.customerPhone || "Tanpa No WA"})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {s.invoiceNumber} • {formatIDR(s.grandTotal)}
                    </p>
                  </div>
                  <button
                    onClick={() => handleOpenWhatsApp(s, "ORDER_READY")}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Kirim WA Selesai</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-card space-y-3">
          <h2 className="text-base font-extrabold text-navy-800">
            💳 Pengingat Pembayaran DP / Belum Lunas ({unpaidSales.length})
          </h2>
          {unpaidSales.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">
              Semua pesanan saat ini sudah berstatus Lunas.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {unpaidSales.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-extrabold text-navy-800">
                      {s.customerName} ({s.customerPhone || "Tanpa No WA"})
                    </p>
                    <p className="text-[11px] text-rose-600 font-bold">
                      {s.invoiceNumber} • Sisa Tagihan:{" "}
                      {formatIDR(s.remainingBalance || s.grandTotal)}
                    </p>
                  </div>
                  <button
                    onClick={() => handleOpenWhatsApp(s, "PAYMENT_REMINDER")}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold inline-flex items-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WA Pengingat</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Editor Template Pesan WhatsApp */}
      <form
        onSubmit={handleSaveTemplates}
        className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-card space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-extrabold text-navy-800">
              Pengaturan Template Pesan WhatsApp Otomatis
            </h2>
            <p className="text-xs text-slate-500">
              Kosongkan kolom template untuk menggunakan format nota standar KELOKRA WASH yang sudah lengkap, atau isi untuk kustomisasi.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs font-extrabold text-navy-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl cursor-pointer">
            <input
              type="checkbox"
              checked={autoOpenWa}
              onChange={(e) => setAutoOpenWa(e.target.checked)}
              className="w-4 h-4 accent-emerald-600"
            />
            <span>Otomatis buka WA Pemesan setelah transaksi kasir selesai</span>
          </label>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
          <b>Variabel Otomatis yang Didukung:</b>{" "}
          <code className="text-emerald-700 font-bold">
            {"{toko}"} {"{nama}"} {"{no_hp}"} {"{invoice}"} {"{layanan}"}{" "}
            {"{total}"} {"{status_bayar}"} {"{sisa_tagihan}"}{" "}
            {"{kapan_diambil}"} {"{status_pesanan}"} {"{pengambilan}"}{" "}
            {"{alamat}"}
          </code>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-extrabold text-navy-800 mb-1">
              1. Template Saat Pesanan Diterima (Kasir)
            </label>
            <textarea
              rows={4}
              value={tplReceived}
              onChange={(e) => setTplReceived(e.target.value)}
              placeholder="Kosongkan untuk memakai format lengkap otomatis (berisi rincian cucian, alamat antar, & jadwal kapan diambil)..."
              className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-navy-800 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold text-navy-800 mb-1">
              2. Template Saat Pesanan Selesai &amp; Siap Diambil
            </label>
            <textarea
              rows={4}
              value={tplReady}
              onChange={(e) => setTplReady(e.target.value)}
              placeholder="Kosongkan untuk memakai format notifikasi cucian selesai otomatis..."
              className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-navy-800 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setTplReceived("");
              setTplReady("");
              setTplStatus("");
              setTplReminder("");
            }}
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset ke Format Standar</span>
          </button>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold shadow-xs inline-flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            <span>Simpan Pengaturan WhatsApp</span>
          </button>
        </div>
      </form>
    </div>
  );
}
