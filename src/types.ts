export type Role = 'master' | 'owner' | 'admin' | 'cashier';

export interface Company {
  id: string;
  name: string;
  subscriptionStatus: 'active' | 'inactive' | 'trial';
  createdAt: string;
  adminPin?: string;
  maxTerminals?: number;
  rut?: string;
  businessName?: string;
  commercialBusiness?: string;
  address?: string;
  ownerName?: string;
  phone?: string;
  billingEmail?: string;
  plan?: 'trial' | 'emprendedor' | 'negocio' | 'ilimitado';
  expirationDate?: string;
  paymentStatus?: 'up_to_date' | 'pending' | 'overdue';
  notes?: string;
  isDemoCompany?: boolean;
  maxBranches?: number;
  logoUrl?: string;
  ticketFooter?: string;
}

export interface Branch {
  id: string;
  name: string;
  address?: string;
  phone?: string;
  companyId: string;
  isActive: boolean;
  createdAt: string;
}

export interface User {
  id: string;
  username: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  requiresPasswordChange: boolean;
  companyId?: string;
  branchId?: string;
}

export interface Supplier {
  id: string;
  name: string;
  contact?: string;
  phone?: string;
  email?: string;
  companyId?: string;
  branchId?: string;
  metrics?: {
    avgDeliveryDays: number;
    fulfillmentRate: number;
    cancellationRate?: number;
    totalOrders?: number;
    rating: 'excellent' | 'good' | 'poor';
  };
}

export interface Category {
  id: string;
  name: string;
  color: string;
  companyId?: string;
}

export interface InventoryBatch {
  id: string; // usually timestamp based or uuid
  quantity: number;
  cost: number;
  dateAdded: string; // ISO string
  source?: string; // e.g., 'manual', 'import', 'po_12345'
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  price: number;
  cost: number; // Will function as "Rescue Cost" / "Average Cost" moving forward
  stock: number;
  minStock?: number;
  category: string;
  supplierIds?: string[];
  companyId?: string;
  branchId?: string;
  isVariablePrice?: boolean;
  batches?: InventoryBatch[];
}

export interface SaleItem {
  productId: string;
  name?: string;
  quantity: number;
  price: number;
  cost?: number; // Optional in UI, will be calculated and stored on checkout
  discount?: number; // The discount amount applied to THIS item
  discountType?: 'percentage' | 'fixed';
}

export type PaymentMethod = 'cash' | 'card' | 'transfer' | 'fiado' | 'multipago';

export interface MultiPaymentDetail {
  method: 'cash' | 'card' | 'transfer';
  amount: number;
}

export interface Sale {
  id: string;
  date: string;
  items: SaleItem[];
  subtotal?: number; // Total before global discount
  totalDiscount?: number; // Global discount amount
  globalDiscountType?: 'percentage' | 'fixed'; // Type of global discount
  total: number;
  paymentMethod: PaymentMethod;
  multiPayments?: MultiPaymentDetail[];
  customerName?: string; // For 'fiado'
  customerId?: string; // Link to Customer for 'fiado'
  cashierId: string;
  companyId?: string;
  branchId?: string;
  registerId?: string;
  cashierName?: string;
  receivedAmount?: number;
  changeAmount?: number;
}

export interface PurchaseOrderItem extends SaleItem {
  receivedQuantity?: number;
  status?: 'pending' | 'received' | 'partial' | 'cancelled';
}

export interface PurchaseOrderHistory {
  id: string;
  date: string;
  type: 'received' | 'status_change' | 'note';
  note?: string;
  items?: { productId: string; quantity: number; name?: string }[];
}

export interface InvoiceDetails {
  invoiceNumber: string;
  date: string;
  total?: number;
  documentUrl?: string;
}

export interface PurchaseOrder {
  id: string;
  date: string;
  receivedDate?: string;
  supplier: string;
  items: PurchaseOrderItem[];
  total: number;
  status: 'pending' | 'partial' | 'completed' | 'cancelled';
  companyId?: string;
  branchId?: string;
  history?: PurchaseOrderHistory[];
  invoiceDetails?: InvoiceDetails;
}

export interface CashMovement {
  id: string;
  registerId: string;
  type: 'in' | 'out';
  amount: number;
  reason: string;
  date: string;
  userId: string;
}

export interface Terminal {
  id: string;
  name: string;
  companyId: string;
  branchId?: string;
  isActive: boolean;
  lastRegisterId?: string; // Reference to the last closed register on this terminal
}

export interface CashRegister {
  id: string;
  terminalId: string; // Link to the physical terminal
  cashierId: string;
  companyId: string;
  branchId?: string;
  openedAt: string;
  closedAt?: string;
  initialAmount: number;
  expectedAmount?: number;
  actualAmount?: number;
  difference?: number;
  differenceReason?: 'change_error' | 'unregistered_sale' | 'theft_loss' | 'other';
  differenceObservation?: string;
  openingObservation?: string; // If initialAmount != suggestedAmount
  previousRegisterId?: string;
  status: 'open' | 'closed';
  
  // Totals for closing summary
  totals?: {
    cash: number;
    card: number;
    transfer: number;
    in: number;
    out: number;
  };
}

export interface CartTab {
  id: string;
  name: string;
  cart: (SaleItem & { product: Product, cartItemId: string })[];
  paymentMethod: PaymentMethod;
  cashReceived: string;
  customerName: string;
  customerId?: string;
  multiPayments: MultiPaymentDetail[];
  globalDiscount?: number;
  globalDiscountType?: 'percentage' | 'fixed';
}

export interface Customer {
  id: string;
  name: string;
  rut?: string;
  email?: string;
  phone?: string;
  address?: string;
  notes?: string;
  companyId: string;
  createdAt: string;
  creditLimit?: number;
  currentBalance?: number;
}

export interface DebtPayment {
  id: string;
  customerId: string;
  amount: number;
  date: string;
  paymentMethod: 'cash' | 'card' | 'transfer';
  notes?: string;
  companyId: string;
  cashierId: string;
  registerId?: string;
}

export interface AppState {
  products: Product[];
  categories: Category[];
  sales: Sale[];
  purchaseOrders: PurchaseOrder[];
  suppliers: Supplier[];
  customers: Customer[];
  debtPayments: DebtPayment[];
  cashRegisters: CashRegister[];
  cashMovements: CashMovement[];
  terminals: Terminal[];
  branches: Branch[];
}
