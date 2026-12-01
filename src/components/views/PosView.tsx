"use client";

import React, { useState, useEffect } from "react";
import {
  Search,
  ScanBarcode,
  Plus,
  Minus,
  Trash2,
  PauseCircle,
  Banknote,
  QrCode,
  Building2,
  CheckCircle2,
  Printer,
  Share2,
  UserCheck,
  Tag,
  WifiOff,
  History,
  PackagePlus,
  Copy,
  AlertCircle,
  X,
  Phone,
  MapPin,
  CalendarClock,
  Truck,
  Sparkles,
  Shirt,
  MessageCircle,
  Zap,
  Clock,
} from "lucide-react";
import {
  CartItem,
  Customer,
  DeliveryType,
  HeldTransaction,
  LaundryPaymentStatus,
  LaundryPriority,
  PaymentMethod,
  Product,
  ProductCategory,
  SaleTransaction,
  StoreSettings,
  UserRole,
} from "@/types/nextpos";
import {
  buildCustomerWaUrl,
  buildLaundryWhatsappMessage,
  formatDateTimeLabel,
  formatIDR,
  formatShortTime,
  generateId,
  normalizeWhatsappNumber,
} from "@/lib/format";
import { clampNonNegative, copyTextSafe, escapeHtml } from "@/lib/security";

interface PosViewProps {
  tenantId?: string;
  userRole?: UserRole;
  products: Product[];
  sales?: SaleTransaction[];
  customers: Customer[];
  storeSettings: StoreSettings;
  isOnline: boolean;
  cashierName: string;
  onCompleteSale: (sale: SaleTransaction, autoCustomer?: Customer) => void;
  onNavigate?: (menu: string) => void;
  onLoadStarterServices?: () => void;
}

function getPkgDurationInfo(pkg: Product): {
  unit: "HARI" | "JAM";
  minVal: number;
  label: string;
} {
  const isHours =
    pkg.serviceDurationUnit === "JAM" ||
    (!pkg.serviceDurationDays &&
      typeof pkg.serviceDurationHours === "number" &&
      pkg.serviceDurationHours > 0 &&
      pkg.serviceDurationHours < 24);
  if (isHours) {
    const hrs = Math.max(1, Math.round(pkg.serviceDurationHours || 1));
    return { unit: "JAM", minVal: hrs, label: `${hrs} Jam` };
  }
  const days = Math.max(
    1,
    Math.round(
      pkg.serviceDurationDays ||
        (pkg.serviceDurationHours ? pkg.serviceDurationHours / 24 : 2)
    )
  );
  return { unit: "HARI", minVal: days, label: `${days} Hari` };
}

function getDefaultEstimatedReadyIso(hoursFromNow: number): string {
  const target = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, "0");
  const dd = String(target.getDate()).padStart(2, "0");
  const hh = String(target.getHours()).padStart(2, "0");
  const min = String(target.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function PosView({
  tenantId = "tenant-kelokra-wash-001",
  userRole = "OWNER",
  products,
  sales = [],
  customers,
  storeSettings,
  isOnline,
  cashierName,
  onCompleteSale,
  onNavigate,
}: PosViewProps) {
  const isPickupDeliveryActive = storeSettings.pickupDeliveryEnabled !== false;
  const stepPackagesNum = isPickupDeliveryActive ? 3 : 2;
  const stepPaymentNum = isPickupDeliveryActive ? 4 : 3;
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("Semua");

  // Data Pemesan Laundry (Nama, No HP/WA, Alamat Antar-Jemput, Kapan Diambil)
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [customerName, setCustomerName] = useState<string>("");
  const [customerPhone, setCustomerPhone] = useState<string>("");
  const [customerAddress, setCustomerAddress] = useState<string>("");
  const [deliveryType, setDeliveryType] =
    useState<DeliveryType>("AMBIL_SENDIRI");
  const [deliveryFeeInput, setDeliveryFeeInput] = useState<number>(0);

  // Pilihan Paket Layanan & Berapa Kg Baju
  const [selectedPackageId, setSelectedPackageId] = useState<string>("");
  const [weightKgInput, setWeightKgInput] = useState<number>(1);
  const [durationUnit, setDurationUnit] = useState<"HARI" | "JAM">("HARI");
  const [durationValueInput, setDurationValueInput] = useState<number>(2);

  // Kapan Diambil & Detail Cucian
  const [estimatedReadyAt, setEstimatedReadyAt] = useState<string>(() =>
    getDefaultEstimatedReadyIso(48)
  );
  const [manualReadyEdited, setManualReadyEdited] = useState<boolean>(false);
  const [priority, setPriority] = useState<LaundryPriority>("REGULER");
  const perfumes = storeSettings.defaultPerfumes?.length
    ? storeSettings.defaultPerfumes
    : [
        "Sakura Fresh",
        "Ocean Breeze",
        "Downy Mystique",
        "Snappy Clean",
        "Lavender Soft",
        "Tanpa Parfum",
      ];
  const [perfumeVariant, setPerfumeVariant] = useState<string>(perfumes[0]);
  const [garmentCount, setGarmentCount] = useState<number>(0);
  const [orderNotes, setOrderNotes] = useState<string>("");
  const [autoSendWa, setAutoSendWa] = useState<boolean>(
    storeSettings.autoOpenWhatsappOnCheckout !== false
  );

  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedDiscountId, setSelectedDiscountId] = useState<string>("");

  // Payment Status Laundry: LUNAS | DP | BELUM_BAYAR
  const [paymentStatus, setPaymentStatus] =
    useState<LaundryPaymentStatus>("LUNAS");
  const [dpAmountInput, setDpAmountInput] = useState<number>(0);

  // Filter hanya layanan laundry & jual bahan (bukan bahan baku stok internal) untuk ditampilkan di kasir
  const serviceProducts = products.filter((p) => p.itemType !== "SUPPLY");
  const selectedPackage = serviceProducts.find(
    (p) => p.id === selectedPackageId
  );
  const selectedPkgMinQty =
    selectedPackage && selectedPackage.itemType !== "MATERIAL"
      ? Math.max(0.1, selectedPackage.minOrderQty || 1)
      : 0.1;
  const selectedPkgDuration = selectedPackage
    ? getPkgDurationInfo(selectedPackage)
    : { unit: "HARI" as const, minVal: 1, label: "1 Hari" };
  const minReadyIso = getDefaultEstimatedReadyIso(
    selectedPkgDuration.unit === "JAM"
      ? selectedPkgDuration.minVal
      : selectedPkgDuration.minVal * 24
  );

  useEffect(() => {
    if (!isPickupDeliveryActive && deliveryType !== "AMBIL_SENDIRI") {
      setDeliveryType("AMBIL_SENDIRI");
      setDeliveryFeeInput(0);
    }
  }, [isPickupDeliveryActive, deliveryType]);

  const activeDiscountOptions = (storeSettings.discountOptions || []).filter(
    (d) => {
      if (!d.isActive) return false;
      if (d.validUntil) {
        const exp = new Date(`${d.validUntil}T23:59:59`).getTime();
        if (!Number.isNaN(exp) && Date.now() > exp) return false;
      }
      return true;
    }
  );
  const selectedDiscountOption = activeDiscountOptions.find(
    (d) => d.id === selectedDiscountId
  );

  const activeTransferChannels = (storeSettings.transferChannels || []).filter(
    (c) => c.isActive
  );

  const availableMethods: {
    id: PaymentMethod;
    label: string;
    icon: typeof Banknote;
  }[] = [];
  if (storeSettings.cashEnabled) {
    availableMethods.push({ id: "Tunai", label: "Tunai", icon: Banknote });
  }
  if (storeSettings.qrisEnabled) {
    availableMethods.push({ id: "QRIS", label: "QRIS", icon: QrCode });
  }
  if (activeTransferChannels.length > 0) {
    availableMethods.push({
      id: "M-Banking / E-Wallet",
      label: "M-Banking / E-Wallet",
      icon: Building2,
    });
  }

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Tunai");
  const [selectedChannelId, setSelectedChannelId] = useState<string>("");

  useEffect(() => {
    if (
      availableMethods.length > 0 &&
      !availableMethods.some((m) => m.id === paymentMethod)
    ) {
      setPaymentMethod(availableMethods[0].id);
    }
    if (
      activeTransferChannels.length > 0 &&
      !activeTransferChannels.some((c) => c.id === selectedChannelId)
    ) {
      setSelectedChannelId(activeTransferChannels[0].id);
    }
  }, [
    storeSettings.cashEnabled,
    storeSettings.qrisEnabled,
    activeTransferChannels.length,
    paymentMethod,
    selectedChannelId,
  ]);

  // Saat layanan di keranjang berubah, otomatis sesuaikan estimasi kapan diambil (kecuali sudah diubah manual)
  useEffect(() => {
    if (cart.length === 0 || manualReadyEdited) return;
    const hasExpress = cart.some(
      (i) =>
        i.product.isExpress ||
        i.product.name.toLowerCase().includes("express")
    );
    const hasKilat = cart.some((i) =>
      i.product.name.toLowerCase().includes("kilat")
    );
    if (hasExpress) {
      setPriority("EXPRESS");
    } else if (hasKilat) {
      setPriority("KILAT");
    } else {
      setPriority("REGULER");
    }

    const minHours = cart.reduce((maxH, item) => {
      const dur = getPkgDurationInfo(item.product);
      const h = dur.unit === "JAM" ? dur.minVal : dur.minVal * 24;
      return Math.max(maxH, h);
    }, 1);
    setEstimatedReadyAt(getDefaultEstimatedReadyIso(minHours));
  }, [cart, manualReadyEdited]);

  const handleSelectExistingCustomer = (custId: string) => {
    setSelectedCustomerId(custId);
    if (!custId) return;
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone || "");
      if (found.address) {
        setCustomerAddress(found.address);
      }
    }
  };

  const handleChangeDeliveryType = (nextType: DeliveryType) => {
    setDeliveryType(nextType);
    if (nextType === "AMBIL_SENDIRI") {
      setDeliveryFeeInput(0);
    } else if (deliveryFeeInput === 0) {
      setDeliveryFeeInput(storeSettings.defaultDeliveryFee || 10000);
    }
  };

  const handleSelectPackage = (pkgId: string) => {
    setSelectedPackageId(pkgId);
    if (!pkgId) return;
    const pkg = serviceProducts.find((p) => p.id === pkgId);
    if (!pkg) return;

    const dur = getPkgDurationInfo(pkg);
    setDurationUnit(dur.unit);
    setDurationValueInput(dur.minVal);
    const hoursFromNow = dur.unit === "JAM" ? dur.minVal : dur.minVal * 24;
    setEstimatedReadyAt(getDefaultEstimatedReadyIso(hoursFromNow));
    setManualReadyEdited(false);

    const minQty =
      pkg.itemType === "MATERIAL" ? 1 : Math.max(0.1, pkg.minOrderQty || 1);
    setWeightKgInput(minQty);

    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === pkg.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === pkg.id ? { ...item, quantity: minQty } : item
        );
      }
      return [{ product: pkg, quantity: minQty, discount: 0 }];
    });
  };

  const handleChangeDurationValue = (rawVal: string) => {
    const parsed = parseInt(rawVal, 10);
    const minReq = selectedPackage ? selectedPkgDuration.minVal : 1;
    const nextVal = Number.isNaN(parsed)
      ? minReq
      : Math.max(minReq, parsed);
    setDurationValueInput(nextVal);
    const hours = durationUnit === "JAM" ? nextVal : nextVal * 24;
    setEstimatedReadyAt(getDefaultEstimatedReadyIso(hours));
    setManualReadyEdited(false);
  };

  const handleChangeWeightKg = (rawVal: string, enforceMin = false) => {
    const num = parseFloat(rawVal);
    const minReq = selectedPackage ? selectedPkgMinQty : 0.1;
    let nextKg = Number.isNaN(num) || num < 0 ? 0 : Math.round(num * 100) / 100;
    if (enforceMin && nextKg < minReq) {
      nextKg = minReq;
    }
    setWeightKgInput(nextKg);

    const effectiveCartQty = Math.max(minReq, nextKg);
    if (selectedPackageId) {
      const pkg = serviceProducts.find((p) => p.id === selectedPackageId);
      if (pkg && nextKg > 0) {
        setCart((prev) => {
          const exists = prev.some((i) => i.product.id === pkg.id);
          if (exists) {
            return prev.map((i) =>
              i.product.id === pkg.id ? { ...i, quantity: effectiveCartQty } : i
            );
          }
          return [
            { product: pkg, quantity: effectiveCartQty, discount: 0 },
            ...prev,
          ];
        });
      }
    } else if (cart.length > 0 && nextKg > 0) {
      const firstId = cart[0].product.id;
      setCart((prev) =>
        prev.map((i) =>
          i.product.id === firstId ? { ...i, quantity: effectiveCartQty } : i
        )
      );
    }
  };

  const [heldTransactions, setHeldTransactions] = useState<HeldTransaction[]>(
    []
  );
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [showBarcodeModal, setShowBarcodeModal] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState("");

  // Checkout & Receipt Modal states
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [cashReceivedInput, setCashReceivedInput] = useState<number>(0);
  const [completedReceipt, setCompletedReceipt] =
    useState<SaleTransaction | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [formValidationMsg, setFormValidationMsg] = useState<string | null>(
    null
  );

  const categories: ("Semua" | ProductCategory)[] = [
    "Semua",
    ...Array.from(
      new Set(serviceProducts.map((p) => p.category?.trim()).filter(Boolean))
    ),
  ];

  const filteredProducts = serviceProducts.filter((p) => {
    const matchesCategory =
      selectedCategory === "Semua" || p.category === selectedCategory;
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.barcode.includes(q);
    return matchesCategory && matchesSearch && p.isActive;
  });

  const addToCart = (product: Product) => {
    setSelectedPackageId(product.id);
    const days =
      product.serviceDurationDays ||
      (product.serviceDurationHours
        ? Math.max(1, Math.round(product.serviceDurationHours / 24))
        : 2);
    setEstimatedReadyAt(getDefaultEstimatedReadyIso(days * 24));
    const initialQty =
      weightKgInput > 0
        ? weightKgInput
        : product.minOrderQty && product.minOrderQty > 0
        ? product.minOrderQty
        : 1;
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        const nextQ = Math.round((existing.quantity + 1) * 100) / 100;
        setWeightKgInput(nextQ);
        return prev.map((item) =>
          item.product.id === product.id
            ? {
                ...item,
                quantity: nextQ,
              }
            : item
        );
      }
      return [...prev, { product, quantity: initialQty, discount: 0 }];
    });
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const minQty =
            item.product.itemType === "MATERIAL"
              ? 1
              : Math.max(0.1, item.product.minOrderQty || 1);
          const nextQty = Math.max(
            minQty,
            Math.round((item.quantity + delta) * 100) / 100
          );
          if (item.product.id === selectedPackageId) {
            setWeightKgInput(nextQty);
          }
          return { ...item, quantity: nextQty };
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const setExactQuantity = (productId: string, rawVal: string, enforceMin = false) => {
    const num = parseFloat(rawVal);
    setCart((prev) =>
      prev.map((item) => {
        if (item.product.id !== productId) return item;
        const minQty =
          item.product.itemType === "MATERIAL"
            ? 1
            : Math.max(0.1, item.product.minOrderQty || 1);
        let nextQ = Number.isNaN(num) || num < 0 ? 0 : Math.round(num * 100) / 100;
        if (enforceMin && nextQ < minQty) nextQ = minQty;
        if (item.product.id === selectedPackageId) {
          setWeightKgInput(nextQ);
        }
        return { ...item, quantity: nextQ };
      })
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setSelectedPackageId("");
    setWeightKgInput(1);
    setDurationUnit("HARI");
    setDurationValueInput(2);
    setSelectedDiscountId("");
    setSelectedCustomerId("");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
    setDeliveryType("AMBIL_SENDIRI");
    setDeliveryFeeInput(0);
    setGarmentCount(0);
    setOrderNotes("");
    setPaymentStatus("LUNAS");
    setDpAmountInput(0);
    setManualReadyEdited(false);
    setEstimatedReadyAt(getDefaultEstimatedReadyIso(48));
    setFormValidationMsg(null);
  };

  const subtotal = Math.round(
    cart.reduce(
      (sum, item) => sum + item.product.sellingPrice * item.quantity,
      0
    )
  );
  const rawDiscount = selectedDiscountOption
    ? selectedDiscountOption.type === "PERCENT"
      ? Math.round((subtotal * selectedDiscountOption.value) / 100)
      : selectedDiscountOption.value
    : 0;
  const effectiveDiscount = Math.min(rawDiscount, subtotal);
  const afterDiscount = Math.max(0, subtotal - effectiveDiscount);
  const effectiveDeliveryFee =
    deliveryType !== "AMBIL_SENDIRI" ? clampNonNegative(deliveryFeeInput) : 0;
  const taxTotal = storeSettings.enableTax
    ? Math.round((afterDiscount * storeSettings.taxPercentage) / 100)
    : 0;
  const grandTotal = afterDiscount + taxTotal + effectiveDeliveryFee;

  const totalHpp = Math.round(
    cart.reduce(
      (sum, item) => sum + item.product.purchasePrice * item.quantity,
      0
    )
  );
  const netProfit = afterDiscount + effectiveDeliveryFee - totalHpp;

  const selectedTransferChannel =
    activeTransferChannels.find((c) => c.id === selectedChannelId) ||
    activeTransferChannels[0] ||
    null;

  const handleHoldTransaction = () => {
    if (cart.length === 0) return;
    const held: HeldTransaction = {
      id: generateId("hold"),
      createdAt: formatShortTime(),
      customerName: customerName.trim() || "Pelanggan Laundry",
      customerPhone: customerPhone.trim(),
      customerAddress: customerAddress.trim(),
      deliveryType,
      estimatedReadyAt,
      items: cart,
      discount: effectiveDiscount,
      discountId: selectedDiscountId,
      note: orderNotes,
    };
    setHeldTransactions((prev) => [held, ...prev]);
    clearCart();
  };

  const handleRecallTransaction = (held: HeldTransaction) => {
    setCart(held.items);
    setSelectedDiscountId(held.discountId || "");
    setCustomerName(held.customerName);
    setCustomerPhone(held.customerPhone || "");
    setCustomerAddress(held.customerAddress || "");
    setDeliveryType(held.deliveryType || "AMBIL_SENDIRI");
    if (held.estimatedReadyAt) {
      setEstimatedReadyAt(held.estimatedReadyAt);
      setManualReadyEdited(true);
    }
    setOrderNotes(held.note || "");
    setHeldTransactions((prev) => prev.filter((h) => h.id !== held.id));
    setShowHeldModal(false);
  };

  const handleBarcodeScan = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcodeInput.trim();
    if (!code) return;
    const found = serviceProducts.find(
      (p) => p.barcode === code || p.sku.toLowerCase() === code.toLowerCase()
    );
    if (found) {
      addToCart(found);
      setBarcodeInput("");
      setShowBarcodeModal(false);
    }
  };

  const openPaymentModal = () => {
    setFormValidationMsg(null);
    if (cart.length === 0 || availableMethods.length === 0) return;

    for (const item of cart) {
      const minQty =
        item.product.itemType === "MATERIAL"
          ? 1
          : Math.max(0.1, item.product.minOrderQty || 1);
      if (item.quantity <= 0 || item.quantity < minQty) {
        setFormValidationMsg(
          `Paket "${item.product.name}" memiliki minimal order ${minQty} ${
            item.product.unit || "kg"
          }. Tidak dapat diisi kurang dari ${minQty}.`
        );
        return;
      }
    }

    if (selectedPackage && weightKgInput < selectedPkgMinQty) {
      setFormValidationMsg(
        `Berat untuk paket "${selectedPackage.name}" minimal ${selectedPkgMinQty} ${
          selectedPackage.unit || "kg"
        }.`
      );
      return;
    }

    if (!customerName.trim()) {
      setFormValidationMsg(
        "Mohon isi Nama Pelanggan terlebih dahulu sebelum memproses pesanan laundry."
      );
      return;
    }

    if (!customerPhone.trim()) {
      setFormValidationMsg(
        "Mohon isi Nomor HP / WhatsApp Pelanggan agar informasi pesanan & jadwal ambil dapat dikirim ke WA."
      );
      return;
    }

    if (
      isPickupDeliveryActive &&
      deliveryType !== "AMBIL_SENDIRI" &&
      !customerAddress.trim()
    ) {
      setFormValidationMsg(
        "Untuk Layanan Antar / Layanan Jemput, mohon isi Alamat Lengkap pelanggan."
      );
      return;
    }

    if (!estimatedReadyAt) {
      setFormValidationMsg(
        "Mohon tentukan Tanggal & Jam Kapan Diambil / Estimasi Selesai."
      );
      return;
    }

    if (selectedPackage) {
      const minIsoMs = new Date(minReadyIso).getTime() - 60 * 1000;
      const chosenMs = new Date(estimatedReadyAt).getTime();
      if (!Number.isNaN(minIsoMs) && !Number.isNaN(chosenMs) && chosenMs < minIsoMs) {
        setFormValidationMsg(
          `Waktu selesai minimal untuk paket "${selectedPackage.name}" adalah ${selectedPkgDuration.label} (bisa lebih, tidak bisa kurang).`
        );
        return;
      }
    }

    setCheckoutError(null);
    if (paymentStatus === "LUNAS") {
      setCashReceivedInput(grandTotal);
    } else if (paymentStatus === "DP") {
      const defaultDp = Math.ceil(grandTotal / 2);
      setDpAmountInput(defaultDp);
      setCashReceivedInput(defaultDp);
    } else {
      setCashReceivedInput(0);
    }
    setShowCheckoutModal(true);
  };

  const finalizeCheckout = async () => {
    const requiredToPayNow =
      paymentStatus === "LUNAS"
        ? grandTotal
        : paymentStatus === "DP"
        ? dpAmountInput
        : 0;

    if (
      paymentStatus === "DP" &&
      (dpAmountInput <= 0 || dpAmountInput >= grandTotal)
    ) {
      setCheckoutError(
        "Nominal DP harus lebih dari Rp 0 dan lebih kecil dari Total Tagihan."
      );
      return;
    }

    if (
      paymentStatus !== "BELUM_BAYAR" &&
      paymentMethod === "Tunai" &&
      cashReceivedInput < requiredToPayNow
    ) {
      setCheckoutError(
        "Nominal uang tunai kurang dari jumlah yang harus dibayar sekarang."
      );
      return;
    }

    setIsProcessingPayment(true);
    setCheckoutError(null);

    const idempotencyKey = generateId("idem");
    const prefix = storeSettings.invoicePrefix || "WSH";
    const invoiceNumber = `${prefix}-${new Date().getFullYear()}-${String(
      Math.floor(1000 + Math.random() * 9000)
    )}`;

    const paymentDetail =
      paymentStatus === "BELUM_BAYAR"
        ? "Bayar Saat Ambil"
        : paymentMethod === "M-Banking / E-Wallet" && selectedTransferChannel
        ? `${selectedTransferChannel.bankOrProviderName} (${selectedTransferChannel.accountNumber})`
        : paymentMethod === "QRIS"
        ? `QRIS ${storeSettings.qrisMerchantName || storeSettings.storeName}`
        : "Tunai";

    const amountPaidNow =
      paymentStatus === "LUNAS"
        ? grandTotal
        : paymentStatus === "DP"
        ? dpAmountInput
        : 0;

    const remainingBalance = Math.max(0, grandTotal - amountPaidNow);

    const effectiveCashReceived =
      paymentStatus === "BELUM_BAYAR"
        ? 0
        : paymentMethod === "Tunai"
        ? cashReceivedInput
        : amountPaidNow;

    const effectiveChange =
      paymentStatus !== "BELUM_BAYAR" && paymentMethod === "Tunai"
        ? Math.max(0, cashReceivedInput - amountPaidNow)
        : 0;

    const nowIso = new Date().toISOString();
    const readyLabel = formatDateTimeLabel(estimatedReadyAt);

    let syncedWithBackend = false;

    if (isOnline) {
      try {
        const res = await fetch("/api/pos/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId,
            idempotencyKey,
            invoiceNumber,
            cashierName,
            customerName: customerName.trim(),
            paymentMethod,
            paymentDetail,
            discountTotal: effectiveDiscount,
            taxPercentage: storeSettings.enableTax
              ? storeSettings.taxPercentage
              : 0,
            cashReceived: effectiveCashReceived,
            items: cart.map((item) => ({
              productId: item.product.id,
              productName: item.product.name,
              sku: item.product.sku,
              quantity: Math.max(1, Math.round(item.quantity)),
              unitPrice: item.product.sellingPrice,
              unitCost: item.product.purchasePrice,
              discount: item.discount,
            })),
          }),
        });
        if (res.ok) {
          syncedWithBackend = true;
        }
      } catch {
        syncedWithBackend = false;
      }
    }

    // Auto-create or match customer
    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    const cleanAddress = customerAddress.trim();
    const existingCust = customers.find(
      (c) =>
        (selectedCustomerId && c.id === selectedCustomerId) ||
        (cleanPhone &&
          normalizeWhatsappNumber(c.phone) ===
            normalizeWhatsappNumber(cleanPhone))
    );

    const customerRecord: Customer = existingCust
      ? {
          ...existingCust,
          name: cleanName || existingCust.name,
          phone: cleanPhone || existingCust.phone,
          address: cleanAddress || existingCust.address,
          totalTransactions: existingCust.totalTransactions + 1,
          totalSpent: existingCust.totalSpent + grandTotal,
          lastVisit: "Baru saja",
          loyaltyPoints:
            existingCust.loyaltyPoints + Math.floor(grandTotal / 10000),
        }
      : {
          id: generateId("cust"),
          name: cleanName,
          phone: cleanPhone,
          email: "-",
          address: cleanAddress,
          status: "AKTIF",
          membershipTier: "REGULER",
          totalTransactions: 1,
          totalSpent: grandTotal,
          lastVisit: "Baru saja",
          loyaltyPoints: Math.floor(grandTotal / 10000),
        };

    const newSale: SaleTransaction = {
      id: generateId("sale"),
      tenantId,
      invoiceNumber,
      idempotencyKey,
      createdAt: nowIso,
      cashierName,
      customerName: cleanName,
      customerId: customerRecord.id,
      customerPhone: cleanPhone,
      customerAddress: cleanAddress,
      items: cart.map((item) => ({
        productId: item.product.id,
        productName: item.product.name,
        sku: item.product.sku,
        quantity: item.quantity,
        unit: item.product.unit || "kg",
        unitPrice: item.product.sellingPrice,
        unitCost: item.product.purchasePrice,
        discount: item.discount,
        subtotal: Math.round(item.product.sellingPrice * item.quantity),
      })),
      subtotal,
      discountTotal: effectiveDiscount,
      discountLabel: selectedDiscountOption?.name,
      taxTotal,
      deliveryFee: effectiveDeliveryFee,
      grandTotal,
      totalHpp,
      netProfit,
      paymentMethod,
      paymentDetail,
      cashReceived: effectiveCashReceived,
      changeAmount: effectiveChange,
      status: "COMPLETED",
      synced: isOnline && syncedWithBackend,
      // Laundry fields
      laundryStatus: "DITERIMA",
      statusHistory: [
        {
          status: "DITERIMA",
          timestamp: nowIso,
          actor: cashierName,
          note: "Pesanan laundry diterima di kasir",
        },
      ],
      paymentStatus,
      amountPaid: amountPaidNow,
      remainingBalance,
      deliveryType,
      deliveryStatus:
        deliveryType === "PICKUP_DELIVERY"
          ? "MENUNGGU_JEMPUT"
          : deliveryType === "DELIVERY"
          ? "DI_OUTLET"
          : undefined,
      estimatedReadyAt,
      estimatedReadyLabel: readyLabel,
      priority,
      perfumeVariant,
      garmentCount: garmentCount > 0 ? garmentCount : undefined,
      notes: orderNotes.trim() || undefined,
    };

    onCompleteSale(newSale, customerRecord);
    setIsProcessingPayment(false);
    setShowCheckoutModal(false);
    setCompletedReceipt(newSale);

    // Otomatis kirim ke WhatsApp Pemesan jika diaktifkan
    if (autoSendWa && cleanPhone) {
      const waMessage = buildLaundryWhatsappMessage(
        newSale,
        storeSettings,
        "ORDER_RECEIVED"
      );
      const waUrl = buildCustomerWaUrl(cleanPhone, waMessage);
      window.open(waUrl, "_blank", "noopener,noreferrer");
    }

    clearCart();
  };

  const handlePrintThermalReceipt = (tx: SaleTransaction) => {
    const is80mm = storeSettings.printerPaperSize === "80mm";
    const paperWidth = is80mm ? "76mm" : "54mm";

    const safeStoreName = escapeHtml(storeSettings.storeName);
    const safeAddress = escapeHtml(storeSettings.address);
    const safePhone = escapeHtml(storeSettings.phone);
    const safeInvoice = escapeHtml(tx.invoiceNumber);
    const safeCashier = escapeHtml(tx.cashierName);
    const safeCustomer = escapeHtml(tx.customerName);
    const safeCustPhone = escapeHtml(tx.customerPhone || "-");
    const safeCustAddress = escapeHtml(tx.customerAddress || "-");
    const safeReady = escapeHtml(
      tx.estimatedReadyLabel || formatDateTimeLabel(tx.estimatedReadyAt)
    );
    const safePayment = escapeHtml(tx.paymentDetail || tx.paymentMethod);
    const safePayStatus = escapeHtml(tx.paymentStatus || "LUNAS");
    const safeFooter = escapeHtml(storeSettings.receiptFooter);
    const safePerfume = escapeHtml(tx.perfumeVariant || "-");
    const safeNotes = escapeHtml(tx.notes || "-");
    const deliveryLabel =
      tx.deliveryType === "DELIVERY"
        ? "Layanan Antar"
        : tx.deliveryType === "PICKUP_DELIVERY"
        ? "Layanan Jemput"
        : "Ambil di Outlet";

    const itemsHtml = tx.items
      .map(
        (i) => `
        <tr>
          <td colspan="2" style="padding-top:4px;font-weight:600;">${escapeHtml(
            i.productName
          )}</td>
        </tr>
        <tr>
          <td style="color:#475569;">${i.quantity} ${escapeHtml(
          i.unit || "kg"
        )} x ${formatIDR(i.unitPrice)}</td>
          <td style="text-align:right;font-weight:600;">${formatIDR(
            i.subtotal
          )}</td>
        </tr>`
      )
      .join("");

    const printWindow = window.open("", "_blank", "width=420,height=720");
    if (!printWindow) return;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Nota Laundry ${safeInvoice}</title>
          <style>
            @page { margin: 3mm; }
            body {
              font-family: 'Courier New', Courier, monospace;
              width: ${paperWidth};
              margin: 0 auto;
              padding: 4px;
              font-size: ${is80mm ? "12px" : "11px"};
              color: #000;
            }
            .center { text-align: center; }
            .bold { font-weight: bold; }
            .divider { border-top: 1px dashed #000; margin: 6px 0; }
            .box { border: 1px solid #000; padding: 5px; margin: 6px 0; }
            table { width: 100%; border-collapse: collapse; }
            td { font-size: inherit; vertical-align: top; }
          </style>
        </head>
        <body onload="window.print(); window.close();">
          <div class="center bold" style="font-size:14px;">${safeStoreName}</div>
          <div class="center" style="font-size:10px;">KELOKRA WASH — Laundry System</div>
          <div class="center">${safeAddress}</div>
          <div class="center">Telp/WA: ${safePhone}</div>
          <div class="divider"></div>
          <div>No Nota : <b>${safeInvoice}</b></div>
          <div>Masuk   : ${new Date(tx.createdAt).toLocaleString("id-ID")}</div>
          <div>Kasir   : ${safeCashier}</div>
          <div class="divider"></div>
          <div><b>PEMESAN : ${safeCustomer}</b></div>
          <div>No. WA  : ${safeCustPhone}</div>
          <div>Layanan : ${deliveryLabel}</div>
          ${
            tx.customerAddress
              ? `<div>Alamat  : ${safeCustAddress}</div>`
              : ""
          }
          <div class="box">
            <div class="bold">KAPAN DIAMBIL / SELESAI:</div>
            <div class="bold" style="font-size:12px;">${safeReady}</div>
          </div>
          <table>${itemsHtml}</table>
          <div class="divider"></div>
          ${
            tx.garmentCount
              ? `<div>Jml Pakaian: <b>${tx.garmentCount} potong</b></div>`
              : ""
          }
          <div>Parfum : ${safePerfume}</div>
          ${tx.notes ? `<div>Catatan: ${safeNotes}</div>` : ""}
          <div class="divider"></div>
          <table>
            <tr><td>Subtotal</td><td style="text-align:right;">${formatIDR(
              tx.subtotal
            )}</td></tr>
            ${
              tx.discountTotal > 0
                ? `<tr><td>Diskon</td><td style="text-align:right;">-${formatIDR(
                    tx.discountTotal
                  )}</td></tr>`
                : ""
            }
            ${
              (tx.deliveryFee || 0) > 0
                ? `<tr><td>Biaya Antar</td><td style="text-align:right;">+${formatIDR(
                    tx.deliveryFee || 0
                  )}</td></tr>`
                : ""
            }
            ${
              tx.taxTotal > 0
                ? `<tr><td>PPN</td><td style="text-align:right;">${formatIDR(
                    tx.taxTotal
                  )}</td></tr>`
                : ""
            }
            <tr><td class="bold" style="padding-top:4px;">TOTAL</td><td class="bold" style="text-align:right;padding-top:4px;">${formatIDR(
              tx.grandTotal
            )}</td></tr>
            <tr><td>Status Bayar</td><td class="bold" style="text-align:right;">${safePayStatus} (${safePayment})</td></tr>
            <tr><td>Dibayar</td><td style="text-align:right;">${formatIDR(
              tx.amountPaid ?? tx.grandTotal
            )}</td></tr>
            ${
              (tx.remainingBalance || 0) > 0
                ? `<tr><td class="bold">SISA TAGIHAN</td><td class="bold" style="text-align:right;">${formatIDR(
                    tx.remainingBalance || 0
                  )}</td></tr>`
                : `<tr><td>Kembali</td><td style="text-align:right;">${formatIDR(
                    tx.changeAmount
                  )}</td></tr>`
            }
          </table>
          <div class="divider"></div>
          <div class="center" style="margin-top:6px;">${safeFooter}</div>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* LEFT PANEL: Form Data Pemesan Laundry & Katalog Layanan */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-4">
        {/* CARD 1: FORM DATA PEMESAN LAUNDRY, ALAMAT ANTAR, & JADWAL DIAMBIL */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-navy-800">
                  Data Pemesan Laundry &amp; Jadwal Pengambilan
                </h2>
                <p className="text-[11px] text-slate-500">
                  Isi Nama, Nomor WA, Alamat (jika antar-jemput), dan Kapan Diambil — otomatis terkirim ke WA Pemesan.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Pilih cepat dari pelanggan tersimpan */}
              {customers.length > 0 && (
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <select
                    value={selectedCustomerId}
                    onChange={(e) =>
                      handleSelectExistingCustomer(e.target.value)
                    }
                    className="bg-transparent text-xs font-bold text-navy-800 focus:outline-none"
                  >
                    <option value="">-- Pilih Pelanggan Lama --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {heldTransactions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHeldModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 text-xs font-bold flex items-center gap-1.5"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Ditunda ({heldTransactions.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={clearCart}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy-800 text-xs font-bold transition"
              >
                Bersihkan Form
              </button>
            </div>
          </div>

          {/* LANGKAH 1: Nama Pemesan & No. HP / WhatsApp */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-extrabold uppercase">
                Langkah 1
              </span>
              <span className="text-xs font-extrabold text-navy-800">
                Isi Nama &amp; Nomor WhatsApp Pelanggan
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-1">
                  Nama Pelanggan / Pemesan <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ketik nama pelanggan (Contoh: Ibu Rina)"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-bold text-navy-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-1">
                  Nomor HP / WhatsApp Pemesan <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Contoh: 081234567890 (Nota otomatis masuk WA)"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-bold text-navy-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* LANGKAH 2: Pilihan Layanan Ambil / Antar-Jemput & Alamat (Hanya tampil jika Pickup & Delivery ON oleh Owner) */}
          {isPickupDeliveryActive && (
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-extrabold uppercase">
                  Langkah 2
                </span>
                <span className="text-xs font-extrabold text-navy-800">
                  Pilih Cara Pengambilan Cucian (Ambil di Outlet, Layanan Antar, atau Layanan Jemput)
                </span>
              </div>
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-1.5">
                  Opsi Pengambilan / Layanan Antar-Jemput
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    {
                      id: "AMBIL_SENDIRI" as DeliveryType,
                      label: "Ambil Sendiri di Outlet",
                      desc: "Pelanggan ambil di toko",
                    },
                    {
                      id: "DELIVERY" as DeliveryType,
                      label: "Layanan Antar",
                      desc: "Diantar ke alamat pemesan",
                    },
                    {
                      id: "PICKUP_DELIVERY" as DeliveryType,
                      label: "Layanan Jemput",
                      desc: "Kurir jemput cucian pelanggan",
                    },
                  ].map((opt) => {
                    const active = deliveryType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleChangeDeliveryType(opt.id)}
                        className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2.5 ${
                          active
                            ? "bg-emerald-50 border-emerald-500 text-emerald-800 ring-1 ring-emerald-500"
                            : "bg-slate-50/70 border-slate-200 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        <Truck
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            active ? "text-emerald-600" : "text-slate-400"
                          }`}
                        />
                        <div>
                          <p className="text-xs font-extrabold leading-tight">
                            {opt.label}
                          </p>
                          <p className="text-[10px] opacity-80 mt-0.5">
                            {opt.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Input Alamat (HILANG otomatis jika pilih "Ambil Sendiri di Outlet") */}
              {deliveryType !== "AMBIL_SENDIRI" && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-1">
                      Alamat Pelanggan{" "}
                      <span className="text-rose-500">
                        * (Wajib untuk {deliveryType === "DELIVERY" ? "Layanan Antar" : "Layanan Jemput"})
                      </span>
                    </label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        type="text"
                        value={customerAddress}
                        onChange={(e) => setCustomerAddress(e.target.value)}
                        placeholder="Contoh: Jl. Merdeka No. 45, Blok B2 (Patokan depan minimarket)"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border bg-emerald-50/40 border-emerald-300 text-xs sm:text-sm font-medium text-navy-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-1">
                      Biaya {deliveryType === "DELIVERY" ? "Antar" : "Jemput"} (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={deliveryFeeInput}
                      onChange={(e) =>
                        setDeliveryFeeInput(
                          clampNonNegative(Number(e.target.value))
                        )
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-extrabold text-navy-800 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* LANGKAH 3 (atau 2 jika Antar/Jemput OFF): Pilihan Paket Layanan, Berapa Kg Baju, Kapan Diambil */}
          <div className="p-3.5 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-3">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold uppercase">
                Langkah {stepPackagesNum}
              </span>
              <span className="text-xs font-extrabold text-navy-800">
                Pilih Paket Layanan, Isi Berapa Kg Baju, &amp; Jadwal Selesai
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
              {/* 1. Pilihan Paket Layanan (Dari Layanan yang Diisi Owner) */}
              <div className="md:col-span-4">
                <label className="block text-[11px] font-extrabold text-navy-800 uppercase mb-1 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Pilihan Paket Layanan *</span>
                </label>
                <select
                  value={selectedPackageId}
                  onChange={(e) => handleSelectPackage(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-emerald-300 text-xs sm:text-sm font-extrabold text-navy-800 focus:outline-none focus:border-emerald-500"
                >
                  <option value="">
                    {serviceProducts.length === 0
                      ? "-- Belum ada paket (Diisi oleh Owner) --"
                      : "-- Pilih Paket Layanan / Bahan --"}
                  </option>
                  {serviceProducts.map((pkg) => {
                    const dur = getPkgDurationInfo(pkg);
                    const minQtyTxt =
                      pkg.itemType !== "MATERIAL" && (pkg.minOrderQty || 1) > 1
                        ? ` • Min ${pkg.minOrderQty} ${pkg.unit || "kg"}`
                        : "";
                    return (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.name} — {formatIDR(pkg.sellingPrice)}/
                        {pkg.unit || "kg"} (
                        {pkg.itemType === "MATERIAL" ? "Jual Bahan" : dur.label}
                        {minQtyTxt})
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* 2. Berapa Kg Baju (Tidak Bisa Diisi Kurang Dari Minimal Paket) */}
              <div className="md:col-span-2">
                <label className="block text-[11px] font-extrabold text-navy-800 uppercase mb-1">
                  Berapa {selectedPackage?.unit || "Kg"} *
                </label>
                <div className="flex items-center bg-white border border-emerald-300 rounded-xl px-3 py-2">
                  <input
                    type="number"
                    min={selectedPkgMinQty}
                    step={selectedPackage?.itemType === "MATERIAL" ? "1" : "0.5"}
                    value={weightKgInput || ""}
                    onChange={(e) => handleChangeWeightKg(e.target.value, false)}
                    onBlur={(e) => handleChangeWeightKg(e.target.value, true)}
                    placeholder={`Min ${selectedPkgMinQty}`}
                    className="w-full bg-transparent text-xs sm:text-sm font-extrabold text-navy-800 focus:outline-none"
                  />
                  <span className="text-xs font-extrabold text-emerald-700 ml-1">
                    {selectedPackage?.unit || "Kg"}
                  </span>
                </div>
                {selectedPackage && selectedPackage.itemType !== "MATERIAL" && (
                  <p className="text-[10px] font-bold text-emerald-700 mt-1">
                    Min. {selectedPkgMinQty} {selectedPackage.unit || "Kg"}
                  </p>
                )}
              </div>

              {/* 3. Lama Pengerjaan (Otomatis Hari / Jam Sesuai Paket, Minimal Sesuai Paket & Bisa Lebih) */}
              <div className="md:col-span-3">
                <label className="block text-[11px] font-extrabold text-navy-800 uppercase mb-1 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-emerald-600" />
                  <span>
                    Lama ({durationUnit === "JAM" ? "Jam" : "Hari"}) *
                  </span>
                </label>
                <div className="flex items-center bg-white border border-emerald-300 rounded-xl px-3 py-2">
                  <input
                    type="number"
                    min={selectedPkgDuration.minVal}
                    step={1}
                    value={durationValueInput}
                    onChange={(e) => handleChangeDurationValue(e.target.value)}
                    className="w-full bg-transparent text-xs sm:text-sm font-extrabold text-navy-800 focus:outline-none"
                  />
                  <span className="text-xs font-extrabold text-emerald-700 ml-1.5">
                    {durationUnit === "JAM" ? "Jam" : "Hari"}
                  </span>
                </div>
                {selectedPackage && (
                  <p className="text-[10px] font-bold text-emerald-700 mt-1">
                    Min. {selectedPkgDuration.label} (bisa lebih)
                  </p>
                )}
              </div>

              {/* 4. Kapan Diambil / Estimasi Selesai (Output Tanggal & Jam Otomatis) */}
              <div className="md:col-span-3">
                <label className="block text-[11px] font-extrabold text-navy-800 uppercase mb-1 flex items-center gap-1">
                  <CalendarClock className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Kapan Diambil *</span>
                </label>
                <input
                  type="datetime-local"
                  min={selectedPackage ? minReadyIso : undefined}
                  value={estimatedReadyAt}
                  onChange={(e) => {
                    setEstimatedReadyAt(e.target.value);
                    setManualReadyEdited(true);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl bg-white border border-emerald-300 text-xs font-extrabold text-navy-800 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Tombol Cepat Pilihan Paket Layanan yang sudah diisi Owner */}
            {serviceProducts.length > 0 && (
              <div className="pt-1">
                <p className="text-[10px] font-bold text-slate-500 uppercase mb-1.5">
                  Klik Cepat Paket Layanan / Bahan:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {serviceProducts.map((pkg) => {
                    const active = selectedPackageId === pkg.id;
                    const dur = getPkgDurationInfo(pkg);
                    return (
                      <button
                        key={pkg.id}
                        type="button"
                        onClick={() => handleSelectPackage(pkg.id)}
                        className={`py-1.5 px-3 rounded-xl border text-xs font-extrabold transition ${
                          active
                            ? "bg-emerald-500 border-emerald-500 text-white shadow-xs"
                            : "bg-white border-slate-200 text-navy-800 hover:border-emerald-400"
                        }`}
                      >
                        {pkg.name} (
                        {pkg.itemType === "MATERIAL"
                          ? "Bahan"
                          : `${dur.label}${
                              (pkg.minOrderQty || 1) > 1
                                ? ` • Min ${pkg.minOrderQty} ${
                                    pkg.unit || "kg"
                                  }`
                                : ""
                            }`}{" "}
                        • {formatIDR(pkg.sellingPrice)}/{pkg.unit || "kg"})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Pilihan Aroma Parfum
                </label>
                <select
                  value={perfumeVariant}
                  onChange={(e) => setPerfumeVariant(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-navy-800 focus:outline-none focus:border-emerald-500"
                >
                  {perfumes.map((pf) => (
                    <option key={pf} value={pf}>
                      🌸 {pf}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Jumlah Pakaian (Opsional)
                </label>
                <div className="relative">
                  <Shirt className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    min={0}
                    value={garmentCount || ""}
                    onChange={(e) =>
                      setGarmentCount(clampNonNegative(Number(e.target.value)))
                    }
                    placeholder="Opsional (Misal: 14 potong)"
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-navy-800 placeholder:font-normal focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Catatan Pakaian (Opsional)
                </label>
                <input
                  type="text"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Misal: Pisahkan kemeja putih"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-medium text-navy-800 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* TABEL PEMESANAN KHUSUS LAYANAN ANTAR / JEMPUT (Hanya muncul saat Pickup & Delivery ON oleh Owner) */}
        {isPickupDeliveryActive && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-extrabold text-navy-800">
                  Tabel Pemesanan Layanan Antar / Jemput
                </h3>
              </div>
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                Hanya Menampilkan Pesanan Antar &amp; Jemput
              </span>
            </div>

            {(() => {
              const pickupDeliveryOrders = sales.filter(
                (s) =>
                  s.status === "COMPLETED" &&
                  (s.deliveryType === "DELIVERY" ||
                    s.deliveryType === "PICKUP_DELIVERY")
              );
              if (pickupDeliveryOrders.length === 0) {
                return (
                  <p className="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-200 rounded-xl">
                    Belum ada pemesanan yang menggunakan Layanan Antar atau Layanan Jemput.
                  </p>
                );
              }
              return (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-400 uppercase">
                        <th className="py-2.5 px-3">No. Nota</th>
                        <th className="py-2.5 px-3">Pemesan &amp; WA</th>
                        <th className="py-2.5 px-3">Jenis Layanan</th>
                        <th className="py-2.5 px-3">Alamat</th>
                        <th className="py-2.5 px-3 text-right">Ongkir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pickupDeliveryOrders.slice(0, 10).map((ord) => (
                        <tr key={ord.id} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3 font-mono font-bold text-navy-800">
                            {ord.invoiceNumber}
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-bold text-navy-800">
                              {ord.customerName}
                            </p>
                            <p className="text-[11px] text-emerald-700">
                              {ord.customerPhone || "-"}
                            </p>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold text-[11px]">
                              {ord.deliveryType === "DELIVERY"
                                ? "Layanan Antar"
                                : "Layanan Jemput"}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 max-w-[200px] truncate">
                            {ord.customerAddress || "-"}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-navy-800">
                            {formatIDR(ord.deliveryFee || 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {/* RIGHT PANEL: Keranjang Cucian, Berat Kg/Satuan, Status Bayar (Lunas/DP/Bayar Nanti), & Checkout WA */}
      <div className="lg:col-span-5 xl:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-card sticky top-4 flex flex-col justify-between space-y-4">
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-extrabold uppercase">
                  Langkah {stepPaymentNum}
                </span>
                <span className="text-xs font-extrabold text-emerald-700">
                  Cek Tagihan &amp; Kirim WA
                </span>
              </div>
              <h2 className="text-base font-extrabold text-navy-800">
                Rincian Cucian ({cart.length} Paket)
              </h2>
            </div>
            {cart.length > 0 && (
              <button
                onClick={clearCart}
                className="text-xs font-semibold text-rose-500 hover:text-rose-600 transition"
              >
                Kosongkan
              </button>
            )}
          </div>

          {/* Ringkasan Pemesan Aktif */}
          <div className="my-3 p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-navy-800 truncate">
                👤 {customerName.trim() || "Belum isi nama pemesan"}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold">
                {priority}
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              📱 WA:{" "}
              <b className="text-emerald-700">
                {customerPhone.trim() || "Belum diisi"}
              </b>{" "}
              •{" "}
              {!isPickupDeliveryActive || deliveryType === "AMBIL_SENDIRI"
                ? "Ambil Sendiri di Outlet"
                : deliveryType === "DELIVERY"
                ? "Layanan Antar"
                : "Layanan Jemput"}
            </p>
            {customerAddress.trim() && (
              <p className="text-[11px] text-slate-600 truncate">
                📍 {customerAddress}
              </p>
            )}
            <p className="text-[11px] font-extrabold text-navy-800 pt-0.5">
              ⏰ Diambil: {formatDateTimeLabel(estimatedReadyAt)}
            </p>
          </div>

          {/* Daftar Layanan & Input Berat Kg / Pcs */}
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
            {cart.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-400">
                  Belum ada layanan laundry dipilih
                </p>
                <p className="text-xs text-slate-400">
                  Klik layanan di sebelah kiri (misal Cuci Komplit Reguler / Express) lalu masukkan berat kg pakaian.
                </p>
              </div>
            ) : (
              cart.map((item) => {
                const stepDelta = item.product.unit === "kg" ? 0.5 : 1;
                return (
                  <div key={item.product.id} className="py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-extrabold text-navy-800 leading-snug">
                          {item.product.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatIDR(item.product.sellingPrice)} /{" "}
                          {item.product.unit || "kg"}
                        </p>
                      </div>
                      <button
                        onClick={() => removeFromCart(item.product.id)}
                        aria-label="Hapus layanan"
                        className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateQuantity(item.product.id, -stepDelta)
                          }
                          className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <div className="flex items-center bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                          <input
                            type="number"
                            min={
                              item.product.itemType === "MATERIAL"
                                ? 1
                                : Math.max(0.1, item.product.minOrderQty || 1)
                            }
                            step={item.product.unit === "kg" ? "0.1" : "1"}
                            value={item.quantity}
                            onChange={(e) =>
                              setExactQuantity(
                                item.product.id,
                                e.target.value,
                                false
                              )
                            }
                            onBlur={(e) =>
                              setExactQuantity(
                                item.product.id,
                                e.target.value,
                                true
                              )
                            }
                            className="w-14 text-center bg-transparent text-xs font-extrabold text-navy-800 focus:outline-none"
                          />
                          <span className="text-[11px] font-bold text-slate-500">
                            {item.product.unit || "kg"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateQuantity(item.product.id, stepDelta)
                          }
                          className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <p className="text-xs sm:text-sm font-extrabold text-navy-800">
                        {formatIDR(
                          Math.round(item.product.sellingPrice * item.quantity)
                        )}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Opsi Diskon */}
          <div className="mt-3 space-y-1">
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
              <Tag className="w-4 h-4 text-emerald-600 shrink-0" />
              <select
                value={selectedDiscountId}
                onChange={(e) => setSelectedDiscountId(e.target.value)}
                aria-label="Pilih Diskon Laundry"
                className="bg-transparent text-xs font-semibold text-navy-800 w-full focus:outline-none"
              >
                <option value="">Tanpa Diskon / Promo</option>
                {activeDiscountOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name} (
                    {opt.type === "PERCENT"
                      ? `-${opt.value}%`
                      : `-${formatIDR(opt.value)}`}
                    )
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Totals, Status Pembayaran (Lunas/DP/Bayar Saat Ambil) & Tombol Proses */}
        <div className="pt-3 border-t border-slate-200/80 space-y-3.5">
          <div className="space-y-1 text-xs sm:text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal Cucian</span>
              <span className="font-semibold text-navy-800">
                {formatIDR(subtotal)}
              </span>
            </div>
            {effectiveDiscount > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Diskon</span>
                <span className="font-semibold text-rose-600">
                  - {formatIDR(effectiveDiscount)}
                </span>
              </div>
            )}
            {effectiveDeliveryFee > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Biaya Antar-Jemput</span>
                <span className="font-semibold text-navy-800">
                  + {formatIDR(effectiveDeliveryFee)}
                </span>
              </div>
            )}
            {storeSettings.enableTax && (
              <div className="flex justify-between text-slate-600">
                <span>PPN ({storeSettings.taxPercentage}%)</span>
                <span className="font-semibold text-navy-800">
                  {formatIDR(taxTotal)}
                </span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-slate-100">
              <span className="text-sm font-extrabold text-navy-800">
                Total Tagihan
              </span>
              <span className="text-2xl font-extrabold text-emerald-600">
                {formatIDR(grandTotal)}
              </span>
            </div>
          </div>

          {/* Pilihan Status Pembayaran Laundry: Lunas / DP / Bayar Saat Ambil */}
          <div>
            <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1.5">
              Status Pembayaran Laundry
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: "LUNAS" as LaundryPaymentStatus, label: "Lunas Sekarang" },
                { id: "DP" as LaundryPaymentStatus, label: "Bayar DP" },
                {
                  id: "BELUM_BAYAR" as LaundryPaymentStatus,
                  label: "Bayar Saat Ambil",
                },
              ].map((st) => {
                const active = paymentStatus === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setPaymentStatus(st.id)}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition ${
                      active
                        ? "bg-navy-800 border-navy-800 text-white shadow-xs"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Metode Pembayaran (Jika Lunas atau DP) */}
          {paymentStatus !== "BELUM_BAYAR" && (
            <div>
              <label className="block text-[10px] font-extrabold text-slate-500 uppercase mb-1.5">
                Metode Pembayaran
              </label>
              {availableMethods.length === 0 ? (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Belum ada metode pembayaran aktif di menu Metode Pembayaran.
                  </span>
                </div>
              ) : (
                <div
                  className={`grid gap-2 ${
                    availableMethods.length === 1
                      ? "grid-cols-1"
                      : availableMethods.length === 2
                      ? "grid-cols-2"
                      : "grid-cols-3"
                  }`}
                >
                  {availableMethods.map((pm) => {
                    const Icon = pm.icon;
                    const active = paymentMethod === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id)}
                        className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 transition text-center ${
                          active
                            ? "bg-emerald-50 border-emerald-500 text-emerald-700 ring-1 ring-emerald-500"
                            : "bg-slate-50/70 border-slate-200 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span className="leading-tight">{pm.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Checkbox Kirim Otomatis ke WA Pemesan */}
          <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoSendWa}
              onChange={(e) => setAutoSendWa(e.target.checked)}
              className="w-4 h-4 accent-emerald-600 rounded"
            />
            <div className="text-[11px] leading-tight">
              <span className="font-extrabold text-emerald-900 block">
                Kirim Info Pesanan &amp; Jadwal Ambil ke WA Pemesan
              </span>
              <span className="text-emerald-700">
                Otomatis buka chat WhatsApp pelanggan setelah transaksi selesai
              </span>
            </div>
          </label>

          {formValidationMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formValidationMsg}</span>
            </div>
          )}

          <div className="space-y-2">
            <button
              onClick={openPaymentModal}
              disabled={cart.length === 0 || availableMethods.length === 0}
              className="w-full py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:bg-slate-300 text-white font-extrabold text-sm shadow-md transition flex items-center justify-center gap-2"
            >
              <span>Proses Pesanan &amp; Kirim WA</span>
              <MessageCircle className="w-4 h-4" />
            </button>

            <button
              onClick={handleHoldTransaction}
              disabled={cart.length === 0}
              className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-50 text-navy-800 border border-slate-200 font-bold text-xs transition flex items-center justify-center gap-2"
            >
              <span>Hold Pesanan</span>
              <PauseCircle className="w-4 h-4 text-slate-500" />
            </button>
          </div>
        </div>
      </div>

      {/* BARCODE SCANNER MODAL */}
      {showBarcodeModal && (
        <div className="fixed inset-0 z-50 bg-navy-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-navy-800 flex items-center gap-2">
                <ScanBarcode className="w-5 h-5 text-emerald-600" />
                <span>Scanner Kode Layanan</span>
              </h3>
              <button
                onClick={() => setShowBarcodeModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleBarcodeScan} className="flex gap-2">
              <input
                type="text"
                autoFocus
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Ketik kode layanan (misal LND-CKR-01)..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-bold"
              >
                Tambah
              </button>
            </form>
          </div>
        </div>
      )}

      {/* HELD TRANSACTIONS MODAL */}
      {showHeldModal && (
        <div className="fixed inset-0 z-50 bg-navy-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-navy-800">
                Daftar Pesanan Laundry Ditahan (Hold)
              </h3>
              <button
                onClick={() => setShowHeldModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {heldTransactions.map((h) => (
                <div
                  key={h.id}
                  className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between"
                >
                  <div>
                    <p className="text-sm font-bold text-navy-800">
                      {h.customerName} ({h.items.length} layanan)
                    </p>
                    <p className="text-xs text-slate-500">
                      {h.customerPhone || "-"} • Pukul {h.createdAt}
                    </p>
                  </div>
                  <button
                    onClick={() => handleRecallTransaction(h)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-white text-xs font-bold"
                  >
                    Lanjutkan
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CHECKOUT PAYMENT CONFIRMATION MODAL */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-navy-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-navy-800">
                  Konfirmasi Pesanan Laundry
                </h3>
                <p className="text-xs text-slate-500">
                  Pemesan: <b>{customerName}</b> ({customerPhone})
                </p>
              </div>
              <button
                onClick={() => setShowCheckoutModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Ringkasan Jadwal Ambil & Layanan Antar */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Layanan Ambil:</span>
                <span className="font-extrabold text-navy-800">
                  {deliveryType === "AMBIL_SENDIRI"
                    ? "Ambil Sendiri di Outlet"
                    : deliveryType === "DELIVERY"
                    ? "Layanan Antar"
                    : "Layanan Jemput"}
                </span>
              </div>
              {customerAddress && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">Alamat:</span>
                  <span className="font-semibold text-navy-800 text-right">
                    {customerAddress}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-1 border-t border-slate-200/70">
                <span className="text-slate-500">Kapan Diambil:</span>
                <span className="font-extrabold text-emerald-700">
                  {formatDateTimeLabel(estimatedReadyAt)}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-600 block">
                  Total Tagihan Laundry
                </span>
                <span className="text-[11px] font-extrabold text-emerald-700">
                  Status:{" "}
                  {paymentStatus === "LUNAS"
                    ? "Lunas Sekarang"
                    : paymentStatus === "DP"
                    ? "DP (Uang Muka)"
                    : "Bayar Saat Ambil"}
                </span>
              </div>
              <span className="text-2xl font-extrabold text-emerald-600">
                {formatIDR(grandTotal)}
              </span>
            </div>

            {paymentStatus === "DP" && (
              <div className="space-y-2 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                <label className="block text-xs font-extrabold text-amber-900 uppercase">
                  Nominal DP / Uang Muka Dibayar Sekarang (Rp)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={grandTotal - 1000}
                  value={dpAmountInput}
                  onChange={(e) => {
                    const val = clampNonNegative(Number(e.target.value));
                    setDpAmountInput(val);
                    setCashReceivedInput(val);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-amber-300 text-base font-extrabold text-navy-800 focus:outline-none focus:border-emerald-500"
                />
                <div className="flex justify-between text-xs font-bold text-amber-900 pt-1">
                  <span>Sisa Tagihan (Dibayar Saat Ambil):</span>
                  <span>
                    {formatIDR(Math.max(0, grandTotal - dpAmountInput))}
                  </span>
                </div>
              </div>
            )}

            {paymentStatus === "BELUM_BAYAR" && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-extrabold">
                  💡 Pembayaran Dilakukan Saat Pakaian Diambil
                </p>
                <p>
                  Pesanan akan dicatat dengan sisa tagihan{" "}
                  <b>{formatIDR(grandTotal)}</b> dan informasi tagihan serta
                  jadwal pengambilan akan dikirim ke WhatsApp pemesan.
                </p>
              </div>
            )}

            {paymentStatus !== "BELUM_BAYAR" && paymentMethod === "Tunai" && (
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-600 uppercase">
                  Uang Tunai Diterima (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={cashReceivedInput}
                  onChange={(e) =>
                    setCashReceivedInput(
                      clampNonNegative(Number(e.target.value))
                    )
                  }
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 text-lg font-extrabold text-navy-800 focus:outline-none focus:border-emerald-500"
                />
                <div className="grid grid-cols-4 gap-2">
                  {[
                    paymentStatus === "DP" ? dpAmountInput : grandTotal,
                    20000,
                    50000,
                    100000,
                  ].map((nom, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setCashReceivedInput(nom)}
                      className="py-2 px-2 rounded-lg border border-slate-200 hover:border-emerald-500 text-xs font-bold text-navy-800 bg-slate-50"
                    >
                      {i === 0 ? "Uang Pas" : formatIDR(nom)}
                    </button>
                  ))}
                </div>
                <div className="flex justify-between items-center pt-1 text-sm">
                  <span className="font-semibold text-slate-600">
                    Kembalian:
                  </span>
                  <span className="text-lg font-extrabold text-navy-800">
                    {formatIDR(
                      Math.max(
                        0,
                        cashReceivedInput -
                          (paymentStatus === "DP" ? dpAmountInput : grandTotal)
                      )
                    )}
                  </span>
                </div>
              </div>
            )}

            {paymentStatus !== "BELUM_BAYAR" && paymentMethod === "QRIS" && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-3">
                {storeSettings.qrisImageDataUrl ? (
                  <>
                    <p className="text-xs font-extrabold text-navy-800">
                      {storeSettings.qrisMerchantName ||
                        storeSettings.storeName}
                    </p>
                    <div className="bg-white p-3 rounded-2xl border border-slate-200 inline-block max-w-[240px]">
                      <img
                        src={storeSettings.qrisImageDataUrl}
                        alt="QRIS Pembayaran Laundry"
                        className="w-52 h-auto max-h-64 object-contain mx-auto rounded-lg"
                      />
                    </div>
                    <p className="text-xs font-semibold text-emerald-700">
                      Scan QRIS di atas dengan nominal{" "}
                      <b>
                        {formatIDR(
                          paymentStatus === "DP" ? dpAmountInput : grandTotal
                        )}
                      </b>
                    </p>
                  </>
                ) : (
                  <div className="py-4 space-y-2">
                    <div className="w-24 h-24 mx-auto bg-white p-3 rounded-2xl border border-dashed border-slate-300 flex items-center justify-center">
                      <QrCode className="w-16 h-16 text-slate-300" />
                    </div>
                    <p className="text-xs font-bold text-amber-700">
                      Gambar QRIS belum diupload oleh Owner di menu Metode Pembayaran.
                    </p>
                  </div>
                )}
              </div>
            )}

            {paymentStatus !== "BELUM_BAYAR" &&
              paymentMethod === "M-Banking / E-Wallet" && (
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-600 uppercase">
                    Pilih Tujuan Transfer M-Banking / E-Wallet
                  </label>
                  <div className="space-y-2">
                    {activeTransferChannels.map((ch) => {
                      const isSelected = selectedTransferChannel?.id === ch.id;
                      return (
                        <div
                          key={ch.id}
                          onClick={() => setSelectedChannelId(ch.id)}
                          className={`p-3 rounded-xl border cursor-pointer transition flex items-center justify-between gap-2 ${
                            isSelected
                              ? "border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-500"
                              : "border-slate-200 hover:border-emerald-300 bg-white"
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-navy-800 text-white">
                                {ch.type}
                              </span>
                              <span className="text-sm font-extrabold text-navy-800">
                                {ch.bankOrProviderName}
                              </span>
                            </div>
                            <p className="text-sm font-mono font-bold text-emerald-700 mt-1">
                              {ch.accountNumber}
                            </p>
                            {ch.accountHolder && (
                              <p className="text-[11px] text-slate-500">
                                a.n. {ch.accountHolder}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyTextSafe(ch.accountNumber);
                            }}
                            className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-emerald-600"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

            {checkoutError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {checkoutError}
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="flex-1 py-3 rounded-xl border border-slate-200 font-bold text-sm text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isProcessingPayment}
                onClick={finalizeCheckout}
                className="flex-1 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-sm shadow-md transition"
              >
                {isProcessingPayment
                  ? "Memproses..."
                  : "Simpan & Kirim WA Pemesan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NOTA LAUNDRY & WHATSAPP PEMESAN MODAL */}
      {completedReceipt && (
        <div className="fixed inset-0 z-50 bg-navy-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] max-w-md w-full p-6 shadow-2xl border-4 border-navy-800 space-y-4 text-center relative overflow-hidden max-h-[94vh] overflow-y-auto">
            <div className="flex items-center justify-center pt-1">
              <img
                src="/kelokra-logo.png"
                alt="KELOKRA WASH Logo"
                className="h-8 w-auto object-contain"
              />
            </div>

            <div className="w-14 h-14 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto ring-8 ring-emerald-500/5">
              <CheckCircle2 className="w-9 h-9 stroke-[2.5]" />
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-extrabold text-navy-800">
                Pesanan Laundry Tercatat!
              </h3>
              <p className="text-xs text-slate-500">
                {completedReceipt.invoiceNumber} • Pemesan:{" "}
                <b>{completedReceipt.customerName}</b>
              </p>
            </div>

            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-2 text-left text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">No. WhatsApp:</span>
                <span className="font-extrabold text-emerald-700">
                  {completedReceipt.customerPhone || "-"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Pengambilan:</span>
                <span className="font-bold text-navy-800">
                  {completedReceipt.deliveryType === "DELIVERY"
                    ? "Layanan Antar"
                    : completedReceipt.deliveryType === "PICKUP_DELIVERY"
                    ? "Layanan Jemput"
                    : "Ambil di Outlet"}
                </span>
              </div>
              {completedReceipt.customerAddress && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">Alamat:</span>
                  <span className="font-semibold text-navy-800 text-right">
                    {completedReceipt.customerAddress}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-1.5 border-t border-slate-200">
                <span className="text-slate-500 font-bold">Kapan Diambil:</span>
                <span className="font-extrabold text-emerald-700">
                  {completedReceipt.estimatedReadyLabel}
                </span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-200">
                <span className="text-slate-500 font-bold">Total Tagihan:</span>
                <span className="text-base font-extrabold text-navy-800">
                  {formatIDR(completedReceipt.grandTotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status Bayar:</span>
                <span className="font-extrabold text-navy-800">
                  {completedReceipt.paymentStatus} (
                  {formatIDR(
                    completedReceipt.amountPaid ?? completedReceipt.grandTotal
                  )}
                  )
                </span>
              </div>
              {(completedReceipt.remainingBalance || 0) > 0 && (
                <div className="flex justify-between text-rose-600 font-extrabold">
                  <span>Sisa Tagihan Saat Ambil:</span>
                  <span>
                    {formatIDR(completedReceipt.remainingBalance || 0)}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                onClick={() => {
                  const msg = buildLaundryWhatsappMessage(
                    completedReceipt,
                    storeSettings,
                    "ORDER_RECEIVED"
                  );
                  const url = buildCustomerWaUrl(
                    completedReceipt.customerPhone,
                    msg
                  );
                  window.open(url, "_blank", "noopener,noreferrer");
                }}
                className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-md transition flex items-center justify-center gap-2"
              >
                <Share2 className="w-4 h-4" />
                <span>
                  Kirim Info Pesanan ke WA ({completedReceipt.customerPhone})
                </span>
              </button>

              <button
                onClick={() => handlePrintThermalReceipt(completedReceipt)}
                className="w-full py-2.5 px-4 rounded-xl bg-navy-800 hover:bg-navy-900 text-white font-bold text-xs shadow-sm transition flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>
                  Cetak Nota Laundry ({storeSettings.printerPaperSize})
                </span>
              </button>

              <button
                onClick={() => setCompletedReceipt(null)}
                className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 text-navy-800 border border-slate-200 font-bold text-xs transition"
              >
                Buat Transaksi Laundry Baru
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
