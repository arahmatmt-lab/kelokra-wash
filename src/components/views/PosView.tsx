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
  Store,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Check,
  WashingMachine,
  FileText,
  SlidersHorizontal,
  RotateCcw,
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
  const [showExtraNotes, setShowExtraNotes] = useState(false);
  const [showDeliveryHistory, setShowDeliveryHistory] = useState(false);

  const scrollToSection = (sectionId: string) => {
    if (typeof document === "undefined") return;
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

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
    if (cart.length === 0) {
      setFormValidationMsg(
        "Silakan pilih minimal 1 paket layanan laundry terlebih dahulu."
      );
      scrollToSection("pos-packages-section");
      return;
    }
    if (availableMethods.length === 0) {
      setFormValidationMsg(
        "Belum ada metode pembayaran aktif. Mohon aktifkan di menu Metode Pembayaran."
      );
      scrollToSection("pos-checkout-section");
      return;
    }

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
        scrollToSection("pos-packages-section");
        return;
      }
    }

    if (selectedPackage && weightKgInput < selectedPkgMinQty) {
      setFormValidationMsg(
        `Berat untuk paket "${selectedPackage.name}" minimal ${selectedPkgMinQty} ${
          selectedPackage.unit || "kg"
        }.`
      );
      scrollToSection("pos-packages-section");
      return;
    }

    if (!customerName.trim()) {
      setFormValidationMsg(
        "Mohon isi Nama Pelanggan terlebih dahulu sebelum memproses pesanan laundry."
      );
      scrollToSection("pos-customer-section");
      return;
    }

    if (!customerPhone.trim()) {
      setFormValidationMsg(
        "Mohon isi Nomor HP / WhatsApp Pelanggan agar informasi pesanan & jadwal ambil dapat dikirim ke WA."
      );
      scrollToSection("pos-customer-section");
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
      scrollToSection("pos-delivery-section");
      return;
    }

    if (!estimatedReadyAt) {
      setFormValidationMsg(
        "Mohon tentukan Tanggal & Jam Kapan Diambil / Estimasi Selesai."
      );
      scrollToSection("pos-schedule-section");
      return;
    }

    if (selectedPackage) {
      const minIsoMs = new Date(minReadyIso).getTime() - 60 * 1000;
      const chosenMs = new Date(estimatedReadyAt).getTime();
      if (!Number.isNaN(minIsoMs) && !Number.isNaN(chosenMs) && chosenMs < minIsoMs) {
        setFormValidationMsg(
          `Waktu selesai minimal untuk paket "${selectedPackage.name}" adalah ${selectedPkgDuration.label} (bisa lebih, tidak bisa kurang).`
        );
        scrollToSection("pos-schedule-section");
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

  const isCustomerReady = Boolean(customerName.trim() && customerPhone.trim());
  const isDeliveryReady =
    !isPickupDeliveryActive ||
    deliveryType === "AMBIL_SENDIRI" ||
    Boolean(customerAddress.trim());
  const isPackageReady = cart.length > 0;
  const weightStep =
    selectedPackage?.itemType === "MATERIAL" ||
    (selectedPackage?.unit && selectedPackage.unit.toLowerCase() !== "kg")
      ? 1
      : 0.5;
  const pickupDeliveryOrders = sales.filter(
    (s) =>
      s.status === "COMPLETED" &&
      (s.deliveryType === "DELIVERY" || s.deliveryType === "PICKUP_DELIVERY")
  );
  const deliveryLabelShort =
    !isPickupDeliveryActive || deliveryType === "AMBIL_SENDIRI"
      ? "Ambil Outlet"
      : deliveryType === "DELIVERY"
      ? "Layanan Antar"
      : "Layanan Jemput";

  const renderDeliveryHistoryCard = (mobileCollapsible: boolean) => {
    if (!isPickupDeliveryActive) return null;
    const isExpanded = !mobileCollapsible || showDeliveryHistory;
    return (
      <div className="bg-white rounded-[24px] border border-slate-200/80 shadow-soft overflow-hidden">
        <button
          type="button"
          onClick={() => {
            if (mobileCollapsible) {
              setShowDeliveryHistory((prev) => !prev);
            }
          }}
          className={`w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left touch-manipulation ${
            mobileCollapsible ? "cursor-pointer active:bg-slate-50" : "cursor-default"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-navy-800 truncate">
                Pesanan Antar &amp; Jemput
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {pickupDeliveryOrders.length} riwayat pesanan kurir aktif
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-extrabold tabular-nums">
              {pickupDeliveryOrders.length}
            </span>
            {mobileCollapsible && (
              <span className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center">
                {showDeliveryHistory ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            )}
          </div>
        </button>

        {isExpanded && (
          <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-1 border-t border-slate-100">
            {pickupDeliveryOrders.length === 0 ? (
              <p className="text-xs text-slate-400 py-5 text-center border border-dashed border-slate-200 rounded-2xl mt-2">
                Belum ada pemesanan yang menggunakan Layanan Antar atau Layanan Jemput.
              </p>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="sm:hidden space-y-2.5 mt-3">
                  {pickupDeliveryOrders.slice(0, 8).map((ord) => (
                    <div
                      key={ord.id}
                      className="p-3.5 rounded-2xl bg-slate-50/90 border border-slate-200/70 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-slate-500">
                          {ord.invoiceNumber}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 font-extrabold text-[10px]">
                          {ord.deliveryType === "DELIVERY"
                            ? "Layanan Antar"
                            : "Layanan Jemput"}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-extrabold text-navy-800 truncate">
                          {ord.customerName}
                        </p>
                        <p className="text-xs font-extrabold text-emerald-700 tabular-nums shrink-0">
                          {formatIDR(ord.deliveryFee || 0)}
                        </p>
                      </div>
                      <p className="text-[11px] font-semibold text-emerald-700">
                        {ord.customerPhone || "-"}
                      </p>
                      {ord.customerAddress && (
                        <p className="text-[11px] text-slate-500 line-clamp-2 flex items-start gap-1 pt-0.5">
                          <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                          <span>{ord.customerAddress}</span>
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden sm:block overflow-x-auto mt-2">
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
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[11px]">
                              {ord.deliveryType === "DELIVERY"
                                ? "Layanan Antar"
                                : "Layanan Jemput"}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 max-w-[200px] truncate">
                            {ord.customerAddress || "-"}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-navy-800 tabular-nums">
                            {formatIDR(ord.deliveryFee || 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="pb-28 lg:pb-6 space-y-4">
      {/* TOP BAR: Luxury Header & Interactive Mobile Step Pills */}
      <div className="bg-navy-800 text-white rounded-[24px] p-4 sm:p-5 shadow-soft relative overflow-hidden">
        <div className="absolute -right-10 -top-10 w-36 h-36 rounded-full bg-emerald-500/15 blur-2xl pointer-events-none" />
        <div className="relative flex flex-col gap-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-400 flex items-center justify-center shrink-0">
                <WashingMachine className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white truncate">
                    Transaksi Laundry
                  </h1>
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                    <Sparkles className="w-3 h-3" />
                    Auto WA
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-300 truncate mt-0.5">
                  Catat pesanan cepat — nota &amp; estimasi siap kirim ke WhatsApp
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {heldTransactions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHeldModal(true)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-400/20 border border-amber-300/30 text-amber-200 hover:bg-amber-400/30 active:scale-[0.97] text-xs font-extrabold flex items-center gap-1.5 transition touch-manipulation"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>{heldTransactions.length}</span>
                </button>
              )}
              <button
                type="button"
                onClick={clearCart}
                title="Bersihkan Form"
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-slate-200 active:scale-[0.97] text-xs font-bold flex items-center gap-1.5 transition touch-manipulation"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            </div>
          </div>

          {/* Interactive 3-Step Readiness Bar */}
          <div className="grid grid-cols-3 gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => scrollToSection("pos-customer-section")}
              className={`min-h-[38px] px-2.5 py-2 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98] touch-manipulation ${
                isCustomerReady && isDeliveryReady
                  ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
                  : "bg-white/10 border-white/15 text-white"
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center shrink-0 ${
                  isCustomerReady && isDeliveryReady
                    ? "bg-emerald-500 text-white"
                    : "bg-white/20 text-white"
                }`}
              >
                {isCustomerReady && isDeliveryReady ? (
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                ) : (
                  "1"
                )}
              </span>
              <span className="truncate">Pelanggan</span>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection("pos-packages-section")}
              className={`min-h-[38px] px-2.5 py-2 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98] touch-manipulation ${
                isPackageReady
                  ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
                  : "bg-white/10 border-white/15 text-white"
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center shrink-0 ${
                  isPackageReady
                    ? "bg-emerald-500 text-white"
                    : "bg-white/20 text-white"
                }`}
              >
                {isPackageReady ? (
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                ) : (
                  "2"
                )}
              </span>
              <span className="truncate">Paket</span>
            </button>

            <button
              type="button"
              onClick={() => scrollToSection("pos-checkout-section")}
              className={`min-h-[38px] px-2.5 py-2 rounded-xl border text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition active:scale-[0.98] touch-manipulation ${
                isCustomerReady && isDeliveryReady && isPackageReady
                  ? "bg-emerald-500 border-emerald-400 text-white shadow-sm"
                  : "bg-white/10 border-white/15 text-slate-200"
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-white/20 text-white text-[10px] flex items-center justify-center shrink-0">
                3
              </span>
              <span className="truncate">Bayar</span>
            </button>
          </div>
        </div>
      </div>

      {/* GLOBAL VALIDATION BANNER (Visible immediately on mobile when jumping to missing fields) */}
      {formValidationMsg && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 flex items-start justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span className="leading-relaxed">{formValidationMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setFormValidationMsg(null)}
            aria-label="Tutup peringatan"
            className="p-1 rounded-lg text-rose-500 hover:bg-rose-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        {/* LEFT PANEL: Form Data Pemesan Laundry & Katalog Layanan */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          {/* SECTION 1: DATA PELANGGAN */}
          <section
            id="pos-customer-section"
            className="bg-white rounded-[24px] border border-slate-200/80 p-4 sm:p-5 shadow-soft space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center shrink-0 shadow-sm">
                  01
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold text-navy-800 tracking-tight">
                    Data Pelanggan
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Nama &amp; nomor WhatsApp untuk pengiriman nota digital
                  </p>
                </div>
              </div>
              {isCustomerReady && (
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-extrabold flex items-center gap-1 shrink-0">
                  <Check className="w-3 h-3 stroke-[3]" />
                  Siap
                </span>
              )}
            </div>

            {/* Quick Select Existing Customer */}
            {customers.length > 0 && (
              <div className="relative">
                <UserCheck className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={selectedCustomerId}
                  onChange={(e) => handleSelectExistingCustomer(e.target.value)}
                  aria-label="Pilih cepat dari pelanggan lama"
                  className="w-full appearance-none min-h-[46px] pl-10 pr-10 py-2.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/90 text-base sm:text-sm font-bold text-navy-800 focus:outline-none focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
                >
                  <option value="">Isi cepat dari pelanggan lama...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.phone}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-emerald-700 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide mb-1.5">
                  Nama Pelanggan <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoComplete="name"
                    enterKeyHint="next"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (formValidationMsg) setFormValidationMsg(null);
                    }}
                    placeholder="Contoh: Ibu Rina"
                    className="w-full min-h-[48px] pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50/90 border border-slate-200 text-base sm:text-sm font-bold text-navy-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide mb-1.5">
                  No. HP / WhatsApp <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    enterKeyHint="next"
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      if (formValidationMsg) setFormValidationMsg(null);
                    }}
                    placeholder="0812xxxxxxxx"
                    className="w-full min-h-[48px] pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50/90 border border-slate-200 text-base sm:text-sm font-bold text-navy-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 2: METODE PENGAMBILAN / ANTAR-JEMPUT */}
          {isPickupDeliveryActive && (
            <section
              id="pos-delivery-section"
              className="bg-white rounded-[24px] border border-slate-200/80 p-4 sm:p-5 shadow-soft space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center shrink-0 shadow-sm">
                  02
                </span>
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-navy-800 tracking-tight">
                    Cara Pengambilan
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Pilih ambil sendiri di outlet atau layanan kurir
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {[
                  {
                    id: "AMBIL_SENDIRI" as DeliveryType,
                    shortLabel: "Ambil Outlet",
                    desc: "Ambil sendiri",
                    Icon: Store,
                  },
                  {
                    id: "DELIVERY" as DeliveryType,
                    shortLabel: "Antar",
                    desc: "Kirim ke alamat",
                    Icon: Truck,
                  },
                  {
                    id: "PICKUP_DELIVERY" as DeliveryType,
                    shortLabel: "Jemput",
                    desc: "Kurir jemput",
                    Icon: PackagePlus,
                  },
                ].map((opt) => {
                  const active = deliveryType === opt.id;
                  const OptIcon = opt.Icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleChangeDeliveryType(opt.id)}
                      className={`min-h-[86px] sm:min-h-[76px] p-3 rounded-2xl border flex flex-col items-center justify-center text-center gap-1.5 transition active:scale-[0.97] touch-manipulation ${
                        active
                          ? "bg-emerald-500 border-emerald-500 text-white shadow-md shadow-emerald-500/25"
                          : "bg-slate-50/90 border-slate-200/90 text-navy-800 hover:bg-white hover:border-emerald-300"
                      }`}
                    >
                      <OptIcon
                        className={`w-5 h-5 ${
                          active ? "text-white" : "text-slate-500"
                        }`}
                      />
                      <span className="text-xs font-extrabold leading-tight">
                        {opt.shortLabel}
                      </span>
                      <span
                        className={`text-[10px] leading-tight hidden sm:block ${
                          active ? "text-emerald-50" : "text-slate-400"
                        }`}
                      >
                        {opt.desc}
                      </span>
                    </button>
                  );
                })}
              </div>

              {deliveryType !== "AMBIL_SENDIRI" && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide mb-1.5">
                      Alamat{" "}
                      {deliveryType === "DELIVERY" ? "Pengantaran" : "Penjemputan"}{" "}
                      <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={customerAddress}
                        onChange={(e) => {
                          setCustomerAddress(e.target.value);
                          if (formValidationMsg) setFormValidationMsg(null);
                        }}
                        placeholder="Jl. Merdeka No. 45, patokan depan minimarket"
                        className="w-full min-h-[48px] pl-10 pr-4 py-2.5 rounded-2xl border bg-emerald-50/50 border-emerald-300 text-base sm:text-sm font-semibold text-navy-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide mb-1.5">
                      Ongkir {deliveryType === "DELIVERY" ? "Antar" : "Jemput"} (Rp)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1000}
                      value={deliveryFeeInput}
                      onChange={(e) =>
                        setDeliveryFeeInput(
                          clampNonNegative(Number(e.target.value))
                        )
                      }
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-slate-50/90 border border-slate-200 text-base sm:text-sm font-extrabold text-navy-800 tabular-nums focus:outline-none focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition"
                    />
                  </div>
                </div>
              )}
            </section>
          )}

          {/* SECTION 3: PAKET LAYANAN, BERAT, DURASI, JADWAL & PARFUM */}
          <section
            id="pos-packages-section"
            className="bg-white rounded-[24px] border border-slate-200/80 p-4 sm:p-5 shadow-soft space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center shrink-0 shadow-sm">
                  0{stepPackagesNum}
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold text-navy-800 tracking-tight">
                    Paket Layanan &amp; Jadwal
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Tap kartu paket, atur berat, lalu pilih parfum
                  </p>
                </div>
              </div>
              {serviceProducts.length > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[10px] font-extrabold shrink-0">
                  {serviceProducts.length} Paket
                </span>
              )}
            </div>

            {/* Swipeable Luxury Package Cards (Mobile Horizontal Carousel / Tablet+ Grid) */}
            {serviceProducts.length === 0 ? (
              <div className="p-5 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-2.5">
                <p className="text-sm font-extrabold text-navy-800">
                  Belum ada paket layanan tersedia
                </p>
                <p className="text-xs text-slate-500">
                  Tambahkan daftar layanan &amp; harga laundry terlebih dahulu agar bisa dipilih di kasir.
                </p>
                {onNavigate && userRole === "OWNER" && (
                  <button
                    type="button"
                    onClick={() => onNavigate("services")}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500 text-white text-xs font-extrabold shadow-sm"
                  >
                    <span>Kelola Layanan &amp; Harga</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-1 px-1 pb-1 sm:grid sm:grid-cols-2 xl:grid-cols-3 sm:overflow-visible sm:mx-0 sm:px-0">
                  {serviceProducts.map((pkg) => {
                    const active = selectedPackageId === pkg.id;
                    const dur = getPkgDurationInfo(pkg);
                    const hasMinQty =
                      pkg.itemType !== "MATERIAL" && (pkg.minOrderQty || 1) > 1;
                    return (
                      <button
                        key={pkg.id}
                        type="button"
                        onClick={() => {
                          handleSelectPackage(pkg.id);
                          if (formValidationMsg) setFormValidationMsg(null);
                        }}
                        className={`min-w-[200px] sm:min-w-0 snap-start p-3.5 rounded-2xl border text-left transition active:scale-[0.98] touch-manipulation flex flex-col justify-between gap-2.5 ${
                          active
                            ? "bg-navy-800 border-navy-800 text-white shadow-md shadow-navy-900/15 ring-2 ring-emerald-500/40"
                            : "bg-slate-50/90 border-slate-200/90 text-navy-800 hover:bg-white hover:border-emerald-400"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold leading-snug line-clamp-2">
                              {pkg.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-1 mt-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  active
                                    ? "bg-white/15 text-emerald-200"
                                    : "bg-white border border-slate-200 text-slate-600"
                                }`}
                              >
                                {pkg.itemType === "MATERIAL" ? "Bahan" : dur.label}
                              </span>
                              {hasMinQty && (
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                    active
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : "bg-emerald-50 text-emerald-700"
                                  }`}
                                >
                                  Min {pkg.minOrderQty} {pkg.unit || "kg"}
                                </span>
                              )}
                            </div>
                          </div>
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition ${
                              active
                                ? "bg-emerald-500 border-emerald-400 text-white"
                                : "bg-white border-slate-200 text-transparent"
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        </div>

                        <div
                          className={`flex items-baseline justify-between pt-2 border-t ${
                            active ? "border-white/15" : "border-slate-200/80"
                          }`}
                        >
                          <span
                            className={`text-base font-extrabold tabular-nums ${
                              active ? "text-emerald-400" : "text-emerald-600"
                            }`}
                          >
                            {formatIDR(pkg.sellingPrice)}
                          </span>
                          <span
                            className={`text-[11px] font-bold ${
                              active ? "text-slate-300" : "text-slate-400"
                            }`}
                          >
                            / {pkg.unit || "kg"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Compact full-list dropdown selector for rapid switching */}
                {serviceProducts.length > 3 && (
                  <div className="relative">
                    <Sparkles className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      value={selectedPackageId}
                      onChange={(e) => handleSelectPackage(e.target.value)}
                      aria-label="Pilih Paket Layanan dari Daftar"
                      className="w-full appearance-none min-h-[44px] pl-10 pr-10 py-2 rounded-2xl bg-slate-50/90 border border-slate-200 text-base sm:text-xs font-bold text-navy-800 focus:outline-none focus:bg-white focus:border-emerald-500 transition"
                    >
                      <option value="">-- Pilih dari daftar paket lengkap --</option>
                      {serviceProducts.map((pkg) => {
                        const dur = getPkgDurationInfo(pkg);
                        return (
                          <option key={pkg.id} value={pkg.id}>
                            {pkg.name} — {formatIDR(pkg.sellingPrice)}/
                            {pkg.unit || "kg"} (
                            {pkg.itemType === "MATERIAL" ? "Bahan" : dur.label})
                          </option>
                        );
                      })}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                )}
              </div>
            )}

            {/* Tactile 2-Column Stepper Controls: Berat & Durasi */}
            <div
              id="pos-schedule-section"
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1"
            >
              {/* Stepper 1: Berat / Qty */}
              <div className="p-3.5 rounded-2xl bg-slate-50/90 border border-slate-200/90 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wide">
                    Berat / Qty ({selectedPackage?.unit || "Kg"})
                  </label>
                  {selectedPackage && selectedPackage.itemType !== "MATERIAL" && (
                    <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                      Min {selectedPkgMinQty} {selectedPackage.unit || "kg"}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Kurangi berat"
                    disabled={weightKgInput <= selectedPkgMinQty}
                    onClick={() => {
                      const nextVal = Math.max(
                        selectedPkgMinQty,
                        Math.round((weightKgInput - weightStep) * 100) / 100
                      );
                      handleChangeWeightKg(String(nextVal), true);
                    }}
                    className="w-11 h-11 rounded-xl bg-white border border-slate-200 hover:border-emerald-400 disabled:opacity-40 text-navy-800 flex items-center justify-center shrink-0 active:scale-95 transition shadow-sm touch-manipulation"
                  >
                    <Minus className="w-4 h-4" />
                  </button>

                  <div className="flex-1 flex items-center justify-center bg-white border border-slate-200 rounded-xl px-2.5 min-h-[44px] focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={selectedPkgMinQty}
                      step={
                        selectedPackage?.itemType === "MATERIAL" ? "1" : "0.5"
                      }
                      value={weightKgInput || ""}
                      onChange={(e) =>
                        handleChangeWeightKg(e.target.value, false)
                      }
                      onBlur={(e) => handleChangeWeightKg(e.target.value, true)}
                      placeholder={`${selectedPkgMinQty}`}
                      className="w-full text-center bg-transparent text-base font-extrabold text-navy-800 tabular-nums focus:outline-none"
                    />
                    <span className="text-xs font-extrabold text-emerald-600 shrink-0">
                      {selectedPackage?.unit || "kg"}
                    </span>
                  </div>

                  <button
                    type="button"
                    aria-label="Tambah berat"
                    onClick={() => {
                      const nextVal =
                        Math.round(((weightKgInput || 0) + weightStep) * 100) /
                        100;
                      handleChangeWeightKg(String(nextVal), true);
                    }}
                    className="w-11 h-11 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shrink-0 active:scale-95 transition shadow-sm shadow-emerald-500/25 touch-manipulation"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Stepper 2: Lama Pengerjaan */}
              <div className="p-3.5 rounded-2xl bg-slate-50/90 border border-slate-200/90 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wide flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      Durasi ({durationUnit === "JAM" ? "Jam" : "Hari"})
                    </span>
                  </label>
                  {selectedPackage && (
                    <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                      Min {selectedPkgDuration.label}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Kurangi durasi"
                    disabled={durationValueInput <= selectedPkgDuration.minVal}
                    onClick={() =>
                      handleChangeDurationValue(
                        String(
                          Math.max(
                            selectedPkgDuration.minVal,
                            durationValueInput - 1
                          )
                        )
                      )
                    }
                    className="w-11 h-11 rounded-xl bg-white border border-slate-200 hover:border-emerald-400 disabled:opacity-40 text-navy-800 flex items-center justify-center shrink-0 active:scale-95 transition shadow-sm touch-manipulation"
                  >
                    <Minus className="w-4 h-4" />
                  </button>

                  <div className="flex-1 flex items-center justify-center bg-white border border-slate-200 rounded-xl px-2.5 min-h-[44px] focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={selectedPkgDuration.minVal}
                      step={1}
                      value={durationValueInput}
                      onChange={(e) =>
                        handleChangeDurationValue(e.target.value)
                      }
                      className="w-full text-center bg-transparent text-base font-extrabold text-navy-800 tabular-nums focus:outline-none"
                    />
                    <span className="text-xs font-extrabold text-emerald-600 shrink-0">
                      {durationUnit === "JAM" ? "Jam" : "Hari"}
                    </span>
                  </div>

                  <button
                    type="button"
                    aria-label="Tambah durasi"
                    onClick={() =>
                      handleChangeDurationValue(String(durationValueInput + 1))
                    }
                    className="w-11 h-11 rounded-xl bg-navy-800 hover:bg-navy-900 text-white flex items-center justify-center shrink-0 active:scale-95 transition shadow-sm touch-manipulation"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Estimasi Kapan Diambil Card */}
            <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-extrabold text-navy-800 uppercase tracking-wide flex items-center gap-1.5">
                  <CalendarClock className="w-4 h-4 text-emerald-600" />
                  <span>Estimasi Selesai / Kapan Diambil *</span>
                </label>
                {estimatedReadyAt && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-700 text-[11px] font-extrabold">
                    {formatDateTimeLabel(estimatedReadyAt)}
                  </span>
                )}
              </div>
              <input
                type="datetime-local"
                min={selectedPackage ? minReadyIso : undefined}
                value={estimatedReadyAt}
                onChange={(e) => {
                  setEstimatedReadyAt(e.target.value);
                  setManualReadyEdited(true);
                }}
                className="block w-full max-w-full min-w-0 min-h-[46px] px-3.5 py-2.5 rounded-xl bg-white border border-emerald-200 text-base sm:text-sm font-bold text-navy-800 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            {/* Aroma Parfum Interactive Pills */}
            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wide flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Aroma Parfum</span>
                </label>
                <span className="text-[11px] font-extrabold text-emerald-700">
                  {perfumeVariant}
                </span>
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 pb-0.5 sm:flex-wrap sm:mx-0 sm:px-0">
                {perfumes.map((pf) => {
                  const active = perfumeVariant === pf;
                  return (
                    <button
                      key={pf}
                      type="button"
                      onClick={() => setPerfumeVariant(pf)}
                      className={`shrink-0 min-h-[38px] px-3.5 py-2 rounded-full border text-xs font-extrabold transition active:scale-[0.97] touch-manipulation ${
                        active
                          ? "bg-emerald-500 border-emerald-500 text-white shadow-sm shadow-emerald-500/25"
                          : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-white hover:border-emerald-300"
                      }`}
                    >
                      {pf}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Extra Details (Collapsible on Mobile, Always Open on Desktop) */}
            <div className="pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowExtraNotes((prev) => !prev)}
                className="sm:hidden w-full py-2 flex items-center justify-between text-xs font-extrabold text-slate-600 touch-manipulation"
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Jumlah Pakaian &amp; Catatan (Opsional)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  {(garmentCount > 0 || orderNotes.trim()) && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-extrabold">
                      Terisi
                    </span>
                  )}
                  {showExtraNotes ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </span>
              </button>

              <div
                className={`${
                  showExtraNotes || garmentCount > 0 || orderNotes.trim()
                    ? "grid"
                    : "hidden sm:grid"
                } grid-cols-1 sm:grid-cols-2 gap-3 pt-2`}
              >
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide mb-1.5">
                    Jumlah Pakaian (Opsional)
                  </label>
                  <div className="relative">
                    <Shirt className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={garmentCount || ""}
                      onChange={(e) =>
                        setGarmentCount(
                          clampNonNegative(Number(e.target.value))
                        )
                      }
                      placeholder="Misal: 14 potong"
                      className="w-full min-h-[46px] pl-10 pr-4 py-2 rounded-2xl bg-slate-50/90 border border-slate-200 text-base sm:text-sm font-bold text-navy-800 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-500 transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide mb-1.5">
                    Catatan Khusus (Opsional)
                  </label>
                  <div className="relative">
                    <FileText className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="Misal: Pisahkan kemeja putih"
                      className="w-full min-h-[46px] pl-10 pr-4 py-2 rounded-2xl bg-slate-50/90 border border-slate-200 text-base sm:text-sm font-medium text-navy-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-500 transition"
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Desktop Placement of Pickup & Delivery History Table */}
          <div className="hidden lg:block">{renderDeliveryHistoryCard(false)}</div>
        </div>

        {/* RIGHT PANEL: Rincian Cucian, Status Bayar & Checkout WA */}
        <section
          id="pos-checkout-section"
          className="lg:col-span-5 xl:col-span-4 bg-white rounded-[24px] border border-slate-200/80 p-4 sm:p-5 shadow-soft lg:sticky lg:top-4 flex flex-col justify-between space-y-4"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-navy-800 text-emerald-400 text-xs font-extrabold flex items-center justify-center shrink-0">
                  0{stepPaymentNum}
                </span>
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-navy-800 tracking-tight">
                    Rincian &amp; Bayar
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {cart.length} paket di keranjang cucian
                  </p>
                </div>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-bold text-rose-500 hover:bg-rose-50 transition touch-manipulation"
                >
                  Kosongkan
                </button>
              )}
            </div>

            {/* Luxury Digital Ticket Customer Preview */}
            <div className="p-3.5 rounded-2xl bg-navy-800 text-white space-y-2 relative overflow-hidden">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-sm font-extrabold truncate">
                    {customerName.trim() || "Nama belum diisi"}
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-extrabold shrink-0">
                  {priority}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1 font-bold text-emerald-300">
                  <Phone className="w-3 h-3" />
                  {customerPhone.trim() || "No. WA belum diisi"}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Store className="w-3 h-3 text-slate-400" />
                  {deliveryLabelShort}
                </span>
              </div>

              {customerAddress.trim() && (
                <p className="text-[11px] text-slate-300 truncate flex items-center gap-1.5">
                  <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span className="truncate">{customerAddress}</span>
                </p>
              )}

              <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px]">
                <span className="text-slate-300 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Estimasi Selesai</span>
                </span>
                <span className="font-extrabold text-white">
                  {formatDateTimeLabel(estimatedReadyAt)}
                </span>
              </div>
            </div>

            {/* Cart Items List */}
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-0.5">
              {cart.length === 0 ? (
                <div className="py-8 px-4 text-center rounded-2xl bg-slate-50/80 border border-dashed border-slate-200 space-y-1.5">
                  <WashingMachine className="w-7 h-7 text-slate-300 mx-auto" />
                  <p className="text-sm font-extrabold text-slate-500">
                    Keranjang masih kosong
                  </p>
                  <p className="text-xs text-slate-400">
                    Pilih salah satu paket layanan di atas untuk menghitung tagihan otomatis.
                  </p>
                </div>
              ) : (
                cart.map((item) => {
                  const stepDelta = item.product.unit === "kg" ? 0.5 : 1;
                  return (
                    <div key={item.product.id} className="py-3 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-navy-800 leading-snug">
                            {item.product.name}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {formatIDR(item.product.sellingPrice)} /{" "}
                            {item.product.unit || "kg"}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.product.id)}
                          aria-label="Hapus layanan"
                          className="w-8 h-8 rounded-xl text-rose-500 hover:bg-rose-50 flex items-center justify-center shrink-0 transition touch-manipulation"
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
                            className="w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-navy-800 active:scale-95 transition touch-manipulation"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl px-2.5 h-9">
                            <input
                              type="number"
                              inputMode="decimal"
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
                              className="w-12 text-center bg-transparent text-base sm:text-xs font-extrabold text-navy-800 tabular-nums focus:outline-none"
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
                            className="w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-navy-800 active:scale-95 transition touch-manipulation"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <p className="text-sm font-extrabold text-navy-800 tabular-nums">
                          {formatIDR(
                            Math.round(
                              item.product.sellingPrice * item.quantity
                            )
                          )}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Diskon Selector */}
            <div className="relative">
              <Tag className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={selectedDiscountId}
                onChange={(e) => setSelectedDiscountId(e.target.value)}
                aria-label="Pilih Diskon Laundry"
                className="w-full appearance-none min-h-[44px] pl-10 pr-10 py-2 rounded-2xl bg-slate-50/90 border border-slate-200 text-base sm:text-xs font-bold text-navy-800 focus:outline-none focus:bg-white focus:border-emerald-500 transition"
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
              <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Totals, Status Bayar & Metode Pembayaran */}
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <div className="space-y-1.5 text-xs sm:text-sm">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal Cucian</span>
                <span className="font-bold text-navy-800 tabular-nums">
                  {formatIDR(subtotal)}
                </span>
              </div>
              {effectiveDiscount > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Diskon</span>
                  <span className="font-bold text-rose-600 tabular-nums">
                    - {formatIDR(effectiveDiscount)}
                  </span>
                </div>
              )}
              {effectiveDeliveryFee > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Biaya Antar-Jemput</span>
                  <span className="font-bold text-navy-800 tabular-nums">
                    + {formatIDR(effectiveDeliveryFee)}
                  </span>
                </div>
              )}
              {storeSettings.enableTax && (
                <div className="flex justify-between text-slate-500">
                  <span>PPN ({storeSettings.taxPercentage}%)</span>
                  <span className="font-bold text-navy-800 tabular-nums">
                    {formatIDR(taxTotal)}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-2.5 border-t border-slate-100">
                <span className="text-sm font-extrabold text-navy-800">
                  Total Tagihan
                </span>
                <span className="text-2xl font-extrabold text-emerald-600 tabular-nums tracking-tight">
                  {formatIDR(grandTotal)}
                </span>
              </div>
            </div>

            {/* iOS-Style Segmented Control for Payment Status */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide">
                Status Pembayaran
              </label>
              <div className="p-1 rounded-2xl bg-slate-100 grid grid-cols-3 gap-1">
                {[
                  { id: "LUNAS" as LaundryPaymentStatus, label: "Lunas" },
                  { id: "DP" as LaundryPaymentStatus, label: "Bayar DP" },
                  {
                    id: "BELUM_BAYAR" as LaundryPaymentStatus,
                    label: "Saat Ambil",
                  },
                ].map((st) => {
                  const active = paymentStatus === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setPaymentStatus(st.id)}
                      className={`min-h-[40px] py-2 px-2 rounded-xl text-xs font-extrabold transition active:scale-[0.98] touch-manipulation ${
                        active
                          ? "bg-navy-800 text-white shadow-sm"
                          : "text-slate-600 hover:text-navy-800"
                      }`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Metode Pembayaran Cards */}
            {paymentStatus !== "BELUM_BAYAR" && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide">
                  Metode Pembayaran
                </label>
                {availableMethods.length === 0 ? (
                  <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold flex items-center gap-2">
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
                          className={`min-h-[68px] py-2.5 px-2 rounded-2xl border text-[11px] font-extrabold flex flex-col items-center justify-center gap-1.5 transition text-center active:scale-[0.97] touch-manipulation ${
                            active
                              ? "bg-emerald-50 border-emerald-500 text-emerald-700 ring-1 ring-emerald-500 shadow-sm"
                              : "bg-slate-50/90 border-slate-200 text-slate-600 hover:bg-white"
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 ${
                              active ? "text-emerald-600" : "text-slate-400"
                            }`}
                          />
                          <span className="leading-tight">{pm.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* iOS-Style Switch for Auto WhatsApp */}
            <div
              role="switch"
              aria-checked={autoSendWa}
              tabIndex={0}
              onClick={() => setAutoSendWa((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setAutoSendWa((prev) => !prev);
                }
              }}
              className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200/90 cursor-pointer select-none touch-manipulation"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-700 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-extrabold text-emerald-950 block leading-tight">
                    Kirim Nota ke WhatsApp
                  </span>
                  <span className="text-[10px] text-emerald-700 block truncate mt-0.5">
                    Buka chat WA otomatis saat pesanan disimpan
                  </span>
                </div>
              </div>
              <div
                className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                  autoSendWa ? "bg-emerald-500" : "bg-slate-300"
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform ${
                    autoSendWa ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </div>
            </div>

            {formValidationMsg && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formValidationMsg}</span>
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={openPaymentModal}
                disabled={cart.length === 0 || availableMethods.length === 0}
                className="w-full min-h-[50px] py-3.5 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.98] disabled:bg-slate-300 text-white font-extrabold text-sm shadow-md shadow-emerald-500/25 transition flex items-center justify-center gap-2 touch-manipulation"
              >
                <span>Proses Pesanan &amp; Kirim WA</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleHoldTransaction}
                disabled={cart.length === 0}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-slate-50 hover:bg-slate-100 active:scale-[0.98] disabled:opacity-50 text-navy-800 border border-slate-200 font-bold text-xs transition flex items-center justify-center gap-2 touch-manipulation"
              >
                <PauseCircle className="w-4 h-4 text-slate-500" />
                <span>Tahan Pesanan (Hold)</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Mobile Collapsible Placement of Pickup & Delivery History (Below Checkout so it never blocks flow) */}
      <div className="lg:hidden">{renderDeliveryHistoryCard(true)}</div>

      {/* STICKY FLOATING MOBILE CHECKOUT DOCK (iOS Safe-Area Ready) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-xl border-t border-slate-200/90 shadow-[0_-8px_30px_rgba(15,41,51,0.10)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => scrollToSection("pos-checkout-section")}
            className="text-left min-w-0 flex-1 touch-manipulation"
          >
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide truncate">
                {cart.length > 0
                  ? `${cart.length} Paket • ${
                      paymentStatus === "LUNAS"
                        ? "Lunas"
                        : paymentStatus === "DP"
                        ? "DP"
                        : "Saat Ambil"
                    }`
                  : "Belum ada paket"}
              </span>
            </div>
            <p className="text-lg font-extrabold text-navy-800 tabular-nums leading-tight truncate">
              {formatIDR(grandTotal)}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              if (cart.length === 0) {
                scrollToSection("pos-packages-section");
              } else {
                openPaymentModal();
              }
            }}
            className="min-h-[48px] px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.97] text-white font-extrabold text-sm shadow-lg shadow-emerald-500/30 transition flex items-center gap-2 shrink-0 touch-manipulation"
          >
            <span>{cart.length === 0 ? "Pilih Paket" : "Proses & WA"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BARCODE SCANNER MODAL (Bottom Sheet on Mobile) */}
      {showBarcodeModal && (
        <div className="fixed inset-0 z-50 bg-navy-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-[28px] sm:rounded-[28px] max-w-md w-full p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-6 shadow-2xl border-t sm:border border-slate-200 space-y-4">
            <div className="w-10 h-1.5 rounded-full bg-slate-200 mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-navy-800 flex items-center gap-2">
                <ScanBarcode className="w-5 h-5 text-emerald-600" />
                <span>Scanner Kode Layanan</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowBarcodeModal(false)}
                className="w-9 h-9 rounded-xl bg-slate-100 text-slate-500 hover:text-slate-700 flex items-center justify-center"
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
                className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-2xl border border-slate-200 text-base sm:text-sm focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                className="px-4 py-2.5 rounded-2xl bg-emerald-500 text-white text-sm font-extrabold"
              >
                Tambah
              </button>
            </form>
          </div>
        </div>
      )}

      {/* HELD TRANSACTIONS MODAL (Bottom Sheet on Mobile) */}
      {showHeldModal && (
        <div className="fixed inset-0 z-50 bg-navy-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-[28px] sm:rounded-[28px] max-w-md w-full p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-6 shadow-2xl border-t sm:border border-slate-200 space-y-4 max-h-[85vh] flex flex-col">
            <div className="w-10 h-1.5 rounded-full bg-slate-200 mx-auto sm:hidden shrink-0" />
            <div className="flex items-center justify-between shrink-0">
              <h3 className="text-base sm:text-lg font-extrabold text-navy-800">
                Pesanan Ditahan (Hold)
              </h3>
              <button
                type="button"
                onClick={() => setShowHeldModal(false)}
                className="w-9 h-9 rounded-xl bg-slate-100 text-slate-500 hover:text-slate-700 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 overflow-y-auto flex-1">
              {heldTransactions.map((h) => (
                <div
                  key={h.id}
                  className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-navy-800 truncate">
                      {h.customerName} ({h.items.length} paket)
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {h.customerPhone || "-"} • Pukul {h.createdAt}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRecallTransaction(h)}
                    className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-500 text-white text-xs font-extrabold shrink-0 active:scale-95 transition"
                  >
                    Lanjutkan
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CHECKOUT PAYMENT CONFIRMATION MODAL (iOS / Android Bottom Sheet) */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-navy-900/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-[28px] sm:rounded-[28px] max-w-md w-full p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-6 shadow-2xl border-t sm:border border-slate-200 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1.5 rounded-full bg-slate-200 mx-auto sm:hidden" />

            <div className="flex items-start justify-between border-b border-slate-100 pb-3.5 gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-extrabold text-navy-800 tracking-tight">
                  Konfirmasi Pembayaran
                </h3>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  Pemesan: <b className="text-navy-800">{customerName}</b> (
                  {customerPhone})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="w-9 h-9 rounded-xl bg-slate-100 text-slate-500 hover:text-slate-700 flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Ringkasan Jadwal Ambil & Layanan Antar */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Pengambilan</span>
                <span className="font-extrabold text-navy-800">
                  {deliveryType === "AMBIL_SENDIRI"
                    ? "Ambil Sendiri di Outlet"
                    : deliveryType === "DELIVERY"
                    ? "Layanan Antar"
                    : "Layanan Jemput"}
                </span>
              </div>
              {customerAddress && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 shrink-0">Alamat</span>
                  <span className="font-semibold text-navy-800 text-right">
                    {customerAddress}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                <span className="text-slate-500">Kapan Diambil</span>
                <span className="font-extrabold text-emerald-700 text-right">
                  {formatDateTimeLabel(estimatedReadyAt)}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-navy-800 text-white flex items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold text-slate-300 block">
                  Total Tagihan Laundry
                </span>
                <span className="text-xs font-extrabold text-emerald-400">
                  {paymentStatus === "LUNAS"
                    ? "Lunas Sekarang"
                    : paymentStatus === "DP"
                    ? "DP (Uang Muka)"
                    : "Bayar Saat Ambil"}
                </span>
              </div>
              <span className="text-2xl font-extrabold text-white tabular-nums">
                {formatIDR(grandTotal)}
              </span>
            </div>

            {paymentStatus === "DP" && (
              <div className="space-y-2 p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200">
                <label className="block text-[11px] font-extrabold text-amber-900 uppercase tracking-wide">
                  Nominal DP Dibayar Sekarang (Rp)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1000}
                  max={grandTotal - 1000}
                  value={dpAmountInput}
                  onChange={(e) => {
                    const val = clampNonNegative(Number(e.target.value));
                    setDpAmountInput(val);
                    setCashReceivedInput(val);
                  }}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-white border border-amber-300 text-base font-extrabold text-navy-800 tabular-nums focus:outline-none focus:border-emerald-500"
                />
                <div className="flex justify-between text-xs font-bold text-amber-900 pt-1">
                  <span>Sisa Tagihan Saat Ambil</span>
                  <span className="tabular-nums">
                    {formatIDR(Math.max(0, grandTotal - dpAmountInput))}
                  </span>
                </div>
              </div>
            )}

            {paymentStatus === "BELUM_BAYAR" && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1 flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-extrabold">
                    Pembayaran Saat Pakaian Diambil
                  </p>
                  <p className="leading-relaxed">
                    Pesanan dicatat dengan sisa tagihan{" "}
                    <b>{formatIDR(grandTotal)}</b> dan info jadwal ambil dikirim ke WhatsApp pemesan.
                  </p>
                </div>
              </div>
            )}

            {paymentStatus !== "BELUM_BAYAR" && paymentMethod === "Tunai" && (
              <div className="space-y-3">
                <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide">
                  Uang Tunai Diterima (Rp)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={cashReceivedInput}
                  onChange={(e) =>
                    setCashReceivedInput(
                      clampNonNegative(Number(e.target.value))
                    )
                  }
                  className="w-full min-h-[50px] px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/70 text-lg font-extrabold text-navy-800 tabular-nums focus:outline-none focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                      className="min-h-[42px] py-2 px-2.5 rounded-xl border border-slate-200 hover:border-emerald-500 active:scale-95 text-xs font-extrabold text-navy-800 bg-slate-50 transition tabular-nums touch-manipulation"
                    >
                      {i === 0 ? "Uang Pas" : formatIDR(nom)}
                    </button>
                  ))}
                </div>
                <div className="flex justify-between items-center p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 text-sm">
                  <span className="font-bold text-emerald-900">Kembalian</span>
                  <span className="text-lg font-extrabold text-emerald-700 tabular-nums">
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
                  <label className="block text-[11px] font-extrabold text-slate-500 uppercase tracking-wide">
                    Tujuan Transfer M-Banking / E-Wallet
                  </label>
                  <div className="space-y-2">
                    {activeTransferChannels.map((ch) => {
                      const isSelected = selectedTransferChannel?.id === ch.id;
                      return (
                        <div
                          key={ch.id}
                          onClick={() => setSelectedChannelId(ch.id)}
                          className={`p-3.5 rounded-2xl border cursor-pointer transition flex items-center justify-between gap-2 ${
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
                            className="w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-emerald-600 flex items-center justify-center shrink-0"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

            {checkoutError && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {checkoutError}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="col-span-1 min-h-[48px] py-3 rounded-2xl border border-slate-200 font-bold text-sm text-slate-600 hover:bg-slate-50 active:scale-[0.98] transition touch-manipulation"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isProcessingPayment}
                onClick={finalizeCheckout}
                className="col-span-2 min-h-[48px] py-3 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-600 active:scale-[0.98] text-white font-extrabold text-sm shadow-md shadow-emerald-500/25 transition touch-manipulation"
              >
                {isProcessingPayment ? "Memproses..." : "Simpan & Kirim WA"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NOTA LAUNDRY & WHATSAPP PEMESAN MODAL (Bottom Sheet on Mobile) */}
      {completedReceipt && (
        <div className="fixed inset-0 z-50 bg-navy-900/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-[28px] sm:rounded-[28px] max-w-md w-full p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-6 shadow-2xl border-t-4 border-emerald-500 sm:border sm:border-slate-200 space-y-4 text-center relative overflow-hidden max-h-[94vh] overflow-y-auto">
            <div className="w-10 h-1.5 rounded-full bg-slate-200 mx-auto sm:hidden" />

            <div className="flex items-center justify-center pt-0.5">
              <img
                src="/kelokra-logo.png"
                alt="KELOKRA WASH Logo"
                className="h-7 w-auto object-contain"
              />
            </div>

            <div className="w-14 h-14 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto ring-8 ring-emerald-500/5">
              <CheckCircle2 className="w-8 h-8 stroke-[2.5]" />
            </div>

            <div className="space-y-1">
              <h3 className="text-xl font-extrabold text-navy-800 tracking-tight">
                Pesanan Tercatat!
              </h3>
              <p className="text-xs text-slate-500">
                <span className="font-mono font-bold text-navy-800">
                  {completedReceipt.invoiceNumber}
                </span>{" "}
                • <b>{completedReceipt.customerName}</b>
              </p>
            </div>

            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-2 text-left text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">No. WhatsApp</span>
                <span className="font-extrabold text-emerald-700">
                  {completedReceipt.customerPhone || "-"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Pengambilan</span>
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
                  <span className="text-slate-500 shrink-0">Alamat</span>
                  <span className="font-semibold text-navy-800 text-right">
                    {completedReceipt.customerAddress}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2 pt-2 border-t border-slate-200">
                <span className="text-slate-500 font-bold">Kapan Diambil</span>
                <span className="font-extrabold text-emerald-700 text-right">
                  {completedReceipt.estimatedReadyLabel}
                </span>
              </div>
              <div className="flex justify-between items-baseline pt-2 border-t border-slate-200">
                <span className="text-slate-500 font-bold">Total Tagihan</span>
                <span className="text-base font-extrabold text-navy-800 tabular-nums">
                  {formatIDR(completedReceipt.grandTotal)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Status Bayar</span>
                <span className="font-extrabold text-navy-800 tabular-nums">
                  {completedReceipt.paymentStatus} (
                  {formatIDR(
                    completedReceipt.amountPaid ?? completedReceipt.grandTotal
                  )}
                  )
                </span>
              </div>
              {(completedReceipt.remainingBalance || 0) > 0 && (
                <div className="flex justify-between text-rose-600 font-extrabold">
                  <span>Sisa Tagihan</span>
                  <span className="tabular-nums">
                    {formatIDR(completedReceipt.remainingBalance || 0)}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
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
                className="w-full min-h-[50px] py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-extrabold text-sm shadow-md shadow-emerald-600/25 transition flex items-center justify-center gap-2 touch-manipulation"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Kirim Info ke WA ({completedReceipt.customerPhone})
                </span>
              </button>

              <button
                type="button"
                onClick={() => handlePrintThermalReceipt(completedReceipt)}
                className="w-full min-h-[46px] py-3 px-4 rounded-2xl bg-navy-800 hover:bg-navy-900 active:scale-[0.98] text-white font-bold text-xs shadow-sm transition flex items-center justify-center gap-2 touch-manipulation"
              >
                <Printer className="w-4 h-4" />
                <span>
                  Cetak Nota Laundry ({storeSettings.printerPaperSize})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCompletedReceipt(null)}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-slate-50 hover:bg-slate-100 text-navy-800 border border-slate-200 font-bold text-xs transition touch-manipulation"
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
