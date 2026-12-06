import {
  LaundryOrderStatus,
  SaleTransaction,
  StoreSettings,
} from "@/types/nextpos";

export function formatIDR(amount: number): string {
  const rounded = Math.round(amount || 0);
  return "Rp " + rounded.toLocaleString("id-ID");
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
}

export function formatShortTime(date: Date = new Date()): string {
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatFullDate(date: Date = new Date()): string {
  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateOnly(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTimeLabel(isoOrLocal: string | undefined): string {
  if (!isoOrLocal) return "-";
  const d = new Date(isoOrLocal);
  if (Number.isNaN(d.getTime())) return isoOrLocal;
  const datePart = d.toLocaleDateString("id-ID", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const timePart = d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${datePart}, Pukul ${timePart}`;
}

export function normalizeWhatsappNumber(rawPhone?: string): string {
  if (!rawPhone) return "";
  let digits = rawPhone.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("8")) {
    digits = "62" + digits;
  }
  return digits;
}

export function getLaundryStatusMeta(status?: LaundryOrderStatus): {
  label: string;
  shortLabel: string;
  badgeClass: string;
  stepIndex: number;
} {
  switch (status) {
    case "DITERIMA":
      return {
        label: "Pesanan Diterima",
        shortLabel: "Diterima",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
        stepIndex: 0,
      };
    case "DIPROSES":
      return {
        label: "Sedang Dicuci",
        shortLabel: "Dicuci",
        badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
        stepIndex: 1,
      };
    case "PENGERINGAN":
      return {
        label: "Pengeringan",
        shortLabel: "Pengeringan",
        badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
        stepIndex: 2,
      };
    case "PENYETRIKAAN":
      return {
        label: "Penyetrikaan & Packing",
        shortLabel: "Setrika",
        badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
        stepIndex: 3,
      };
    case "SIAP_DIAMBIL":
      return {
        label: "Siap Diambil / Diantar",
        shortLabel: "Siap Ambil",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-300",
        stepIndex: 4,
      };
    case "SUDAH_DIAMBIL":
      return {
        label: "Sudah Diambil (Selesai)",
        shortLabel: "Selesai",
        badgeClass: "bg-emerald-600 text-white border-emerald-600",
        stepIndex: 5,
      };
    default:
      return {
        label: "Pesanan Diterima",
        shortLabel: "Diterima",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
        stepIndex: 0,
      };
  }
}

export function buildLaundryWhatsappMessage(
  sale: SaleTransaction,
  settings: StoreSettings,
  type:
    | "ORDER_RECEIVED"
    | "ORDER_READY"
    | "STATUS_UPDATE"
    | "PAYMENT_REMINDER" = "ORDER_RECEIVED"
): string {
  const storeName = settings.storeName || "KELOKRA WASH";
  const statusMeta = getLaundryStatusMeta(sale.laundryStatus);
  const readyLabel =
    sale.estimatedReadyLabel || formatDateTimeLabel(sale.estimatedReadyAt);

  const itemsText = sale.items
    .map(
      (i) =>
        `• ${i.productName} (${i.quantity} ${i.unit || "kg"} x ${formatIDR(
          i.unitPrice
        )}) = *${formatIDR(i.subtotal)}*`
    )
    .join("\n");

  const deliveryLabel =
    sale.deliveryType === "DELIVERY"
      ? "Layanan Antar (Delivery)"
      : sale.deliveryType === "PICKUP_DELIVERY"
      ? "Layanan Jemput"
      : "Ambil Sendiri di Outlet";

  const paymentStatusLabel =
    sale.paymentStatus === "LUNAS"
      ? `LUNAS (${sale.paymentDetail || sale.paymentMethod})`
      : sale.paymentStatus === "DP"
      ? `DP / Uang Muka (${formatIDR(sale.amountPaid || 0)}) — Sisa Tagihan: ${formatIDR(
          sale.remainingBalance || 0
        )}`
      : `BELUM BAYAR / Bayar Saat Ambil (Tagihan: ${formatIDR(sale.grandTotal)})`;

  // Apply custom template if configured and matching type
  const rawTemplate =
    type === "ORDER_RECEIVED"
      ? settings.waTemplateOrderReceived
      : type === "ORDER_READY"
      ? settings.waTemplateOrderReady
      : type === "STATUS_UPDATE"
      ? settings.waTemplateStatusUpdate
      : settings.waTemplatePaymentReminder;

  if (rawTemplate && rawTemplate.trim().length > 15) {
    return rawTemplate
      .replace(/\{toko\}/gi, storeName)
      .replace(/\{nama\}/gi, sale.customerName || "Pelanggan")
      .replace(/\{no_hp\}/gi, sale.customerPhone || "-")
      .replace(/\{invoice\}/gi, sale.invoiceNumber)
      .replace(/\{layanan\}/gi, itemsText)
      .replace(/\{total\}/gi, formatIDR(sale.grandTotal))
      .replace(/\{status_bayar\}/gi, paymentStatusLabel)
      .replace(/\{sisa_tagihan\}/gi, formatIDR(sale.remainingBalance || 0))
      .replace(/\{kapan_diambil\}/gi, readyLabel)
      .replace(/\{status_pesanan\}/gi, statusMeta.label)
      .replace(/\{pengambilan\}/gi, deliveryLabel)
      .replace(/\{alamat\}/gi, sale.customerAddress || "-");
  }

  const divider = "────────────────────────";

  if (type === "ORDER_READY") {
    return [
      `*PEMBERITAHUAN CUCIAN SELESAI*`,
      `*${storeName.toUpperCase()}*`,
      divider,
      `Yth. Kak *${sale.customerName}*,`,
      `Pesanan laundry Anda dengan nomor nota *${sale.invoiceNumber}* telah *SELESAI* diproses dan siap diambil / diantar.`,
      "",
      `*RINCIAN PESANAN*`,
      itemsText,
      sale.garmentCount ? `Jumlah Pakaian : *${sale.garmentCount} potong*` : null,
      sale.perfumeVariant ? `Aroma Parfum   : *${sale.perfumeVariant}*` : null,
      "",
      `*INFORMASI PEMBAYARAN & PENGAMBILAN*`,
      `Total Tagihan  : *${formatIDR(sale.grandTotal)}*`,
      `Status Bayar   : *${paymentStatusLabel}*`,
      `Pengambilan    : *${deliveryLabel}*`,
      sale.customerAddress && sale.deliveryType !== "AMBIL_SENDIRI"
        ? `Alamat Antar   : ${sale.customerAddress}`
        : null,
      divider,
      `Silakan tunjukkan pesan ini saat pengambilan di outlet *${storeName}*${
        sale.deliveryType !== "AMBIL_SENDIRI"
          ? ", atau kurir kami akan segera menghubungi Anda untuk pengantaran"
          : ""
      }. Terima kasih.`,
    ]
      .filter((line): line is string => line !== null)
      .join("\n");
  }

  if (type === "STATUS_UPDATE") {
    return [
      `*PEMBARUAN STATUS LAUNDRY*`,
      `*${storeName.toUpperCase()}*`,
      divider,
      `Yth. Kak *${sale.customerName}*,`,
      `Status pesanan laundry Anda (*${sale.invoiceNumber}*) saat ini adalah:`,
      `*${statusMeta.label.toUpperCase()}*`,
      "",
      `Estimasi Selesai : *${readyLabel}*`,
      `Total Tagihan    : *${formatIDR(sale.grandTotal)}* (${paymentStatusLabel})`,
      divider,
      `Terima kasih telah mempercayakan cucian Anda kepada *${storeName}*.`,
    ].join("\n");
  }

  if (type === "PAYMENT_REMINDER") {
    return [
      `*PENGINGAT PENGAMBILAN & PEMBAYARAN*`,
      `*${storeName.toUpperCase()}*`,
      divider,
      `Yth. Kak *${sale.customerName}*,`,
      `Kami menginformasikan kembali rincian pesanan laundry Anda dengan nomor nota *${sale.invoiceNumber}*:`,
      "",
      `• Status Cucian : *${statusMeta.label}*`,
      `• Jadwal Ambil  : *${readyLabel}*`,
      `• Total Tagihan : *${formatIDR(sale.grandTotal)}*`,
      `• Sisa Tagihan  : *${formatIDR(sale.remainingBalance || 0)}*`,
      divider,
      `Mohon konfirmasi untuk jadwal pengambilan atau pelunasan tagihan. Terima kasih atas perhatiannya.`,
    ].join("\n");
  }

  // Default: ORDER_RECEIVED (Sent immediately from Cashier after creating transaction)
  return [
    `*NOTA RESMI PEMESANAN LAUNDRY*`,
    `*${storeName.toUpperCase()}*`,
    divider,
    `No. Invoice   : *${sale.invoiceNumber}*`,
    `Tanggal Masuk : ${formatDateTimeLabel(sale.createdAt)}`,
    `Kasir         : ${sale.cashierName}`,
    "",
    `*DATA PELANGGAN*`,
    `Nama          : *${sale.customerName}*`,
    sale.customerPhone ? `No. WhatsApp  : ${sale.customerPhone}` : null,
    `Pengambilan   : *${deliveryLabel}*`,
    sale.customerAddress ? `Alamat        : ${sale.customerAddress}` : null,
    "",
    `*RINCIAN LAYANAN*`,
    itemsText,
    sale.garmentCount ? `Jumlah Pakaian: ${sale.garmentCount} potong` : null,
    sale.perfumeVariant ? `Aroma Parfum  : ${sale.perfumeVariant}` : null,
    sale.priority && sale.priority !== "REGULER"
      ? `Prioritas     : *${sale.priority}*`
      : null,
    sale.notes ? `Catatan       : _${sale.notes}_` : null,
    "",
    `*RINCIAN PEMBAYARAN*`,
    `Subtotal      : ${formatIDR(sale.subtotal)}`,
    sale.discountTotal > 0 ? `Diskon        : -${formatIDR(sale.discountTotal)}` : null,
    (sale.deliveryFee || 0) > 0
      ? `Antar-Jemput  : +${formatIDR(sale.deliveryFee || 0)}`
      : null,
    sale.taxTotal > 0 ? `Pajak         : +${formatIDR(sale.taxTotal)}` : null,
    `*Total Tagihan: ${formatIDR(sale.grandTotal)}*`,
    `Status Bayar  : *${paymentStatusLabel}*`,
    "",
    `*ESTIMASI SELESAI / PENGAMBILAN*`,
    `Jadwal        : *${readyLabel}*`,
    `Status        : *${statusMeta.label}*`,
    divider,
    `${
      settings.receiptFooter ||
      "Terima kasih telah mempercayakan pakaian Anda kepada kami. Simpan nota ini sebagai bukti pengambilan yang sah."
    }`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

export function buildCustomerWaUrl(
  rawPhone: string | undefined,
  message: string
): string {
  const digits = normalizeWhatsappNumber(rawPhone);
  const encoded = encodeURIComponent(message);
  return digits
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function addDaysToIso(baseIso: string, days: number): string {
  const date = new Date(baseIso);
  if (Number.isNaN(date.getTime())) {
    const now = new Date();
    now.setDate(now.getDate() + days);
    return now.toISOString();
  }
  date.setDate(date.getDate() + days);
  return date.toISOString();
}

export function formatSubscriptionDuration(
  durationMonths: number,
  compact = false
): string {
  if (durationMonths === 0) {
    return compact ? "Trial 25 Hari" : "25 Hari (Free Trial)";
  }
  if (durationMonths >= 12) {
    return compact
      ? `Tahunan (${durationMonths} Bln)`
      : durationMonths === 12
      ? "1 Tahun (12 Bulan)"
      : `${durationMonths} Bulan`;
  }
  return compact ? `Bulanan (${durationMonths} Bln)` : `${durationMonths} Bulan`;
}

export function addMonthsToIso(baseIso: string, months: number): string {
  const date = new Date(baseIso);
  if (Number.isNaN(date.getTime())) {
    const now = new Date();
    now.setMonth(now.getMonth() + months);
    return now.toISOString();
  }
  date.setMonth(date.getMonth() + months);
  return date.toISOString();
}

export interface RemainingTimeInfo {
  isExpired: boolean;
  isExpiringSoon: boolean;
  totalDaysLeft: number;
  label: string;
}

export function getRemainingTimeInfo(expiresAtIso: string): RemainingTimeInfo {
  const now = Date.now();
  const exp = new Date(expiresAtIso).getTime();
  if (Number.isNaN(exp)) {
    return {
      isExpired: true,
      isExpiringSoon: false,
      totalDaysLeft: 0,
      label: "Tanggal tidak valid",
    };
  }

  const diffMs = exp - now;
  if (diffMs <= 0) {
    return {
      isExpired: true,
      isExpiringSoon: false,
      totalDaysLeft: 0,
      label: "Sudah Kadaluwarsa",
    };
  }

  const totalHours = Math.ceil(diffMs / (1000 * 60 * 60));
  const totalDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (totalDays <= 1) {
    return {
      isExpired: false,
      isExpiringSoon: true,
      totalDaysLeft: totalDays,
      label: `Tinggal ${totalHours} jam lagi`,
    };
  }

  if (totalDays < 30) {
    return {
      isExpired: false,
      isExpiringSoon: totalDays <= 7,
      totalDaysLeft: totalDays,
      label: `Tinggal ${totalDays} hari lagi`,
    };
  }

  const months = Math.floor(totalDays / 30);
  const remDays = totalDays % 30;

  if (months >= 12) {
    const years = Math.floor(months / 12);
    const remMonths = months % 12;
    const label =
      remMonths > 0
        ? `Tinggal ${years} tahun ${remMonths} bulan lagi (${totalDays} hari)`
        : `Tinggal ${years} tahun lagi (${totalDays} hari)`;
    return {
      isExpired: false,
      isExpiringSoon: false,
      totalDaysLeft: totalDays,
      label,
    };
  }

  const label =
    remDays > 0
      ? `Tinggal ${months} bulan ${remDays} hari lagi`
      : `Tinggal ${months} bulan lagi`;

  return {
    isExpired: false,
    isExpiringSoon: false,
    totalDaysLeft: totalDays,
    label,
  };
}
