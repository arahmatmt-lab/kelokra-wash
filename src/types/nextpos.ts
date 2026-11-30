export type UserRole = "OWNER" | "CASHIER" | "SUPER_ADMIN";

export type PaymentMethod = "Tunai" | "QRIS" | "M-Banking / E-Wallet";

export type ProductCategory = string;

export type LaundryOrderStatus =
  | "DITERIMA"
  | "DIPROSES"
  | "PENGERINGAN"
  | "PENYETRIKAAN"
  | "SIAP_DIAMBIL"
  | "SUDAH_DIAMBIL";

export type DeliveryType = "AMBIL_SENDIRI" | "DELIVERY" | "PICKUP_DELIVERY";

export type DeliveryTrackingStatus =
  | "MENUNGGU_JEMPUT"
  | "SEDANG_DIJEMPUT"
  | "DI_OUTLET"
  | "SIAP_ANTAR"
  | "SEDANG_DIANTAR"
  | "TERKIRIM";

export type LaundryPaymentStatus = "LUNAS" | "DP" | "BELUM_BAYAR";

export type LaundryPriority = "REGULER" | "KILAT" | "EXPRESS";

export interface LaundryStatusHistoryItem {
  status: LaundryOrderStatus;
  timestamp: string;
  actor: string;
  note?: string;
}

export interface Product {
  id: string;
  tenantId: string;
  name: string;
  sku: string;
  barcode: string;
  category: ProductCategory;
  purchasePrice: number; // HPP / Biaya Pokok per Kg atau Pcs
  sellingPrice: number;
  stock: number;
  minStock: number;
  unit: string; // "kg" | "pcs" | "pasang" | "meter" | "paket" | "liter"
  image: string;
  soldCount: number;
  isActive: boolean;
  // Laundry-specific metadata
  itemType?: "SERVICE" | "SUPPLY" | "MATERIAL"; // SERVICE = Layanan Laundry, SUPPLY = Bahan Baku Inventaris, MATERIAL = Jual Bahan
  serviceDurationUnit?: "HARI" | "JAM"; // Satuan estimasi pengerjaan
  serviceDurationDays?: number; // Estimasi pengerjaan (berapa hari), misal 1, 2, 3 hari
  serviceDurationHours?: number; // Estimasi pengerjaan (jam), misal 6 jam atau 48 jam
  minOrderQty?: number; // Minimal kg / pcs, misal 3 kg
  isExpress?: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number; // Bisa desimal untuk kiloan (misal 2.5 kg)
  discount: number;
  notes?: string;
}

export interface HeldTransaction {
  id: string;
  createdAt: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  deliveryType?: DeliveryType;
  estimatedReadyAt?: string;
  items: CartItem[];
  discount: number;
  discountId?: string;
  note?: string;
}

export interface DiscountOption {
  id: string;
  name: string;
  type: "NOMINAL" | "PERCENT";
  value: number;
  validUntil?: string; // Batas Promo (YYYY-MM-DD)
  isActive: boolean;
}

export interface SaleItemSnapshot {
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  unitCost: number;
  discount: number;
  subtotal: number;
}

export interface SaleTransaction {
  id: string;
  tenantId: string;
  invoiceNumber: string;
  idempotencyKey: string;
  createdAt: string;
  cashierName: string;
  customerName: string;
  customerId?: string;
  customerPhone?: string;
  customerAddress?: string;
  items: SaleItemSnapshot[];
  subtotal: number;
  discountTotal: number;
  discountLabel?: string;
  taxTotal: number;
  deliveryFee?: number;
  grandTotal: number;
  totalHpp: number;
  netProfit: number;
  paymentMethod: PaymentMethod;
  paymentDetail?: string;
  cashReceived: number;
  changeAmount: number;
  status: "COMPLETED" | "VOIDED" | "RETURNED";
  synced: boolean;
  // Laundry Order & Tracking fields
  laundryStatus?: LaundryOrderStatus;
  statusHistory?: LaundryStatusHistoryItem[];
  paymentStatus?: LaundryPaymentStatus;
  amountPaid?: number;
  remainingBalance?: number;
  deliveryType?: DeliveryType;
  deliveryStatus?: DeliveryTrackingStatus;
  courierName?: string;
  estimatedReadyAt?: string; // ISO atau YYYY-MM-DDTHH:mm
  estimatedReadyLabel?: string; // Teks ramah: "30 Nov 2026, 17:00"
  pickedUpAt?: string;
  priority?: LaundryPriority;
  perfumeVariant?: string;
  garmentCount?: number; // Jumlah potong pakaian
  notes?: string;
}

export interface StockMovement {
  id: string;
  tenantId: string;
  productId: string;
  productName: string;
  sku: string;
  type: "IN" | "OUT" | "OPNAME" | "RETURN_IN" | "RETURN_OUT";
  quantity: number;
  balanceAfter: number;
  reference: string;
  reason: string;
  actor: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  category: string;
}

export interface PurchaseOrder {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  items: {
    productId: string;
    productName: string;
    quantity: number;
    unitCost: number;
    subtotal: number;
  }[];
  totalAmount: number;
  status: "DRAFT" | "RECEIVED";
  createdAt: string;
  receivedAt?: string;
}

export interface ReturnRecord {
  id: string;
  returnNumber: string;
  type: "CUSTOMER_RETURN" | "SUPPLIER_RETURN";
  referenceNumber: string;
  productId: string;
  productName: string;
  quantity: number;
  refundAmount: number;
  reason: string;
  restockEligible: boolean;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  address?: string;
  status?: "AKTIF" | "NONAKTIF";
  membershipTier?: "REGULER" | "SILVER" | "GOLD" | "VIP";
  totalTransactions: number;
  totalSpent: number;
  lastVisit: string;
  loyaltyPoints: number;
}

export interface ExpenseRecord {
  id: string;
  category:
    | "Operasional"
    | "Bahan Baku"
    | "Gaji & Komisi"
    | "Sewa & Utilitas"
    | "Pemasaran"
    | "Lainnya";
  description: string;
  amount: number;
  date: string;
  recordedBy: string;
}

export interface CashShiftRecord {
  id: string;
  shiftName?: string;
  cashierName: string;
  openedAt: string;
  closedAt?: string;
  openingCash: number;
  cashSales: number;
  expectedCash: number;
  closingCash?: number;
  difference?: number;
  status: "OPEN" | "CLOSED";
  notes?: string;
}

export type OwnerAccountMode = "OWNER_PLUS_KASIR" | "OWNER_INCLUDE_KASIR";

export interface ManagedAccount {
  id: string;
  name: string;
  username: string;
  passwordHash: string;
  passwordSalt: string;
  password?: string;
  email: string;
  role: "OWNER" | "CASHIER";
  ownerMode?: OwnerAccountMode;
  parentOwnerId?: string;
  storeName: string;
  durationMonths: number;
  createdAt: string;
  expiresAt: string;
  status: "AKTIF" | "NONAKTIF";
  avatarColor: string;
  lastLogin: string;
}

export interface TransferPaymentChannel {
  id: string;
  type: "M-Banking" | "E-Wallet";
  bankOrProviderName: string;
  accountNumber: string;
  accountHolder: string;
  isActive: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  action: string;
  module: string;
  details: string;
}

export interface AuthSession {
  userId: string;
  username: string;
  name: string;
  role: UserRole;
  ownerMode?: OwnerAccountMode;
  accountId: string | null;
  storeName: string;
  loggedInAt: string;
}

export interface StoreSettings {
  storeName: string;
  businessType: string;
  address: string;
  phone: string;
  email: string;
  receiptFooter: string;
  taxPercentage: number;
  enableTax: boolean;
  offlineModeEnabled: boolean;
  emailNotificationEnabled: boolean;
  whatsappReceiptEnabled: boolean;
  autoOpenWhatsappOnCheckout?: boolean;
  printerPaperSize: "58mm" | "80mm";
  autoPrintReceipt: boolean;
  // Payment Methods managed by Owner
  cashEnabled: boolean;
  qrisEnabled: boolean;
  qrisMerchantName: string;
  qrisImageDataUrl: string;
  transferChannels: TransferPaymentChannel[];
  discountOptions?: DiscountOption[];
  // Laundry-specific settings & WhatsApp templates
  pickupDeliveryEnabled?: boolean; // Saklar ON/OFF layanan Pickup & Delivery oleh Owner
  defaultPerfumes?: string[];
  defaultDeliveryFee?: number;
  invoicePrefix?: string;
  waTemplateOrderReceived?: string;
  waTemplateOrderReady?: string;
  waTemplateStatusUpdate?: string;
  waTemplatePaymentReminder?: string;
}

export interface DeveloperFeedback {
  id: string;
  ownerId: string;
  ownerName: string;
  storeName: string;
  category: "Fitur Baru" | "Perbaikan Bug" | "Tampilan / UI" | "Lainnya";
  title: string;
  message: string;
  createdAt: string;
  isRead: boolean;
}
