import React, { createContext, useContext, useState, useEffect } from 'react';
import { Product, Category, Sale, PurchaseOrder, Supplier, CashRegister, CashMovement, AppState, Terminal, User, Company, CartTab, PaymentMethod, MultiPaymentDetail, Customer, DebtPayment, SaleItem, Branch, InvoiceDetails } from '../types';
import { db } from '../firebase';
import { useAuth } from './AuthContext';
import { collection, onSnapshot, doc, addDoc, updateDoc, deleteDoc, writeBatch, query, where, getDoc, setDoc, getDocs, limit } from 'firebase/firestore';
import { auth } from '../firebase';
import { format } from 'date-fns';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  // This will be replaced by the one inside AppProvider
  console.error('Firestore Error: ', error);
}

interface AppContextType extends AppState {
  addCategory: (category: Omit<Category, 'id'>) => Promise<void>;
  updateCategory: (id: string, category: Partial<Category>) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  addProduct: (product: Omit<Product, 'id'>) => Promise<void>;
  updateProduct: (id: string, product: Partial<Product>) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  addSale: (sale: Omit<Sale, 'id' | 'date'>) => Promise<void>;
  addPurchaseOrder: (order: Omit<PurchaseOrder, 'id' | 'date'>) => Promise<void>;
  updatePurchaseOrder: (id: string, updates: Partial<PurchaseOrder>) => Promise<void>;
  receivePurchaseOrderItems: (id: string, itemsToReceive: { productId: string, quantity: number }[], invoiceDetails?: InvoiceDetails, forceClose?: boolean) => Promise<void>;
  addSupplier: (supplier: Omit<Supplier, 'id'>) => Promise<void>;
  updateSupplier: (id: string, supplier: Partial<Supplier>) => Promise<void>;
  deleteSupplier: (id: string) => Promise<void>;
  addCustomer: (customer: Omit<Customer, 'id' | 'createdAt'>) => Promise<void>;
  updateCustomer: (id: string, customer: Partial<Customer>) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  addDebtPayment: (payment: Omit<DebtPayment, 'id' | 'date' | 'cashierId'>) => Promise<void>;
  updateDebtPayment: (id: string, payment: Partial<DebtPayment>) => Promise<void>;
  deleteDebtPayment: (id: string) => Promise<void>;
  openCashRegister: (terminalId: string, initialAmount: number, previousRegisterId?: string, openingObservation?: string) => Promise<void>;
  closeCashRegister: (registerId: string, actualAmount: number, reason?: CashRegister['differenceReason'], observation?: string) => Promise<void>;
  getOrCreateTerminal: (deviceId: string, name: string) => Promise<Terminal>;
  addCashMovement: (movement: Omit<CashMovement, 'id' | 'date' | 'userId'>) => Promise<void>;
  showNotification: (message: string, type?: 'success' | 'error') => void;
  handleFirestoreError: (error: unknown, operationType: OperationType, path: string | null) => void;
  notification: { message: string, type: 'success' | 'error' } | null;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  users: User[];
  currentCompany: Company | null;
  loadingCompany: boolean;
  companyError: string | null;
  simulatedDate: string | null;
  setSimulatedDate: (date: string | null) => void;
  simulatedSubscription: 'active' | 'inactive' | 'trial' | 'overdue' | null;
  setSimulatedSubscription: (status: 'active' | 'inactive' | 'trial' | 'overdue' | null) => void;
  getSystemDate: () => Date;
  resetDemoData: () => Promise<void>;
  injectDemoData: () => Promise<void>;
  isOnline: boolean;
  // POS Tabs
  posTabs: CartTab[];
  activePosTabId: string;
  setPosTabs: React.Dispatch<React.SetStateAction<CartTab[]>>;
  setActivePosTabId: React.Dispatch<React.SetStateAction<string>>;
  addPosTab: () => void;
  closePosTab: (id: string) => void;
  updateActivePosTab: (updates: Partial<CartTab>) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

import { adjustProductBatches, calculateSaleFIFO } from '../lib/fifo-utils';
import { getDocFromServer } from 'firebase/firestore';

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [debtPayments, setDebtPayments] = useState<DebtPayment[]>([]);
  const [cashRegisters, setCashRegisters] = useState<CashRegister[]>([]);
  const [cashMovements, setCashMovements] = useState<CashMovement[]>([]);
  const [terminals, setTerminals] = useState<Terminal[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [currentCompany, setCurrentCompany] = useState<Company | null>(null);
  const [loadingCompany, setLoadingCompany] = useState(true);
  const [companyError, setCompanyError] = useState<string | null>(null);
  const [simulatedDate, setSimulatedDate] = useState<string | null>(null);
  const [simulatedSubscription, setSimulatedSubscription] = useState<'active' | 'inactive' | 'trial' | 'overdue' | null>(null);
  const [notification, setNotification] = useState<{ message: string, type: 'success' | 'error' } | null>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  
  // POS Tabs State
  const [posTabs, setPosTabs] = useState<CartTab[]>(() => {
    const saved = localStorage.getItem('pos_tabs');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Error parsing saved POS tabs:", e);
      }
    }
    return [{
      id: 'tab-1',
      name: 'Venta 1',
      cart: [],
      paymentMethod: 'card',
      cashReceived: '',
      customerName: '',
      customerId: '',
      multiPayments: [
        { method: 'cash', amount: 0 },
        { method: 'card', amount: 0 }
      ]
    }];
  });
  const [activePosTabId, setActivePosTabId] = useState<string>(() => {
    const saved = localStorage.getItem('active_pos_tab_id');
    return saved || 'tab-1';
  });

  useEffect(() => {
    localStorage.setItem('pos_tabs', JSON.stringify(posTabs));
  }, [posTabs]);

  useEffect(() => {
    localStorage.setItem('active_pos_tab_id', activePosTabId);
  }, [activePosTabId]);

  const addPosTab = () => {
    const newId = `tab-${Date.now()}`;
    const nextNum = posTabs.length + 1;
    setPosTabs(prev => [...prev, {
      id: newId,
      name: `Venta ${nextNum}`,
      cart: [],
      paymentMethod: 'card',
      cashReceived: '',
      customerName: '',
      customerId: '',
      multiPayments: [
        { method: 'cash', amount: 0 },
        { method: 'card', amount: 0 }
      ]
    }]);
    setActivePosTabId(newId);
  };

  const closePosTab = (id: string) => {
    if (posTabs.length === 1) {
      // Reset only tab if it's the last one
      setPosTabs([{
        id: 'tab-1',
        name: 'Venta 1',
        cart: [],
        paymentMethod: 'card',
        cashReceived: '',
        customerName: '',
        multiPayments: [
          { method: 'cash', amount: 0 },
          { method: 'card', amount: 0 }
        ]
      }]);
      setActivePosTabId('tab-1');
      return;
    }

    const newTabs = posTabs.filter(t => t.id !== id);
    setPosTabs(newTabs);
    if (activePosTabId === id) {
      setActivePosTabId(newTabs[newTabs.length - 1].id);
    }
  };

  const updateActivePosTab = (updates: Partial<CartTab>) => {
    setPosTabs(prev => prev.map(t => t.id === activePosTabId ? { ...t, ...updates } : t));
  };

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });
  const { user } = useAuth();

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => prev === 'light' ? 'dark' : 'light');
  };

  const getSystemDate = () => {
    if (simulatedDate) {
      const [year, month, day] = simulatedDate.split('-').map(Number);
      const date = new Date(year, month - 1, day);
      const now = new Date();
      // Mantener la hora, minutos y segundos actuales pero cambiar el día
      date.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
      return date;
    }
    return new Date();
  };

  const resetDemoData = async () => {
    if (!user?.companyId || !currentCompany?.isDemoCompany) {
      showNotification('Esta acción solo está permitida en empresas de prueba.', 'error');
      return;
    }
    
    setLoadingCompany(true);
    try {
      const collectionsToDelete = [
        'products', 'sales', 'suppliers', 'cashRegisters', 
        'cashMovements', 'purchaseOrders', 'terminals'
      ];
      
      let totalDeleted = 0;
      for (const collName of collectionsToDelete) {
        // Use a simple query first to see if there are docs
        const q = query(collection(db, collName), where('companyId', '==', user.companyId));
        const snapshot = await getDocs(q);
        
        const docs = snapshot.docs;
        if (docs.length === 0) continue;

        // Delete in chunks of 400 to stay safe under 500 limit
        for (let i = 0; i < docs.length; i += 400) {
          const batch = writeBatch(db);
          const chunk = docs.slice(i, i + 400);
          chunk.forEach(d => batch.delete(d.ref));
          await batch.commit();
          totalDeleted += chunk.length;
        }
      }

      // Borrar usuarios (excepto el actual)
      const usersQ = query(collection(db, 'users'), where('companyId', '==', user.companyId));
      const usersSnap = await getDocs(usersQ);
      const userDocs = usersSnap.docs.filter(d => d.id !== user.id);
      
      if (userDocs.length > 0) {
        for (let i = 0; i < userDocs.length; i += 400) {
          const batch = writeBatch(db);
          const chunk = userDocs.slice(i, i + 400);
          chunk.forEach(d => batch.delete(d.ref));
          await batch.commit();
          totalDeleted += chunk.length;
        }
      }
      
      showNotification(`Limpieza completada: ${totalDeleted} registros eliminados`, 'success');
    } catch (error) {
      console.error('Error in resetDemoData:', error);
      showNotification('Error al limpiar datos. Asegúrese de tener permisos de administrador.', 'error');
    } finally {
      setLoadingCompany(false);
    }
  };

  const injectDemoData = async (type: 'all' | 'products' | 'sales' | 'suppliers' | 'orders' = 'all') => {
    if (!user?.companyId || !currentCompany?.isDemoCompany) return;
    
    setLoadingCompany(true);
    try {
      const batch = writeBatch(db);
      const sysDate = getSystemDate();
      
      // Obtener sucursales para relacionarlas con los datos
      const branchesSnap = await getDocs(query(collection(db, 'branches'), where('companyId', '==', user.companyId)));
      const branches = branchesSnap.docs.map(d => ({ id: d.id, ...d.data() }));

      const currentBranchId = user.branchId || (branches.length > 0 ? branches[0].id : '');
      const getRandomBranch = () => branches.length > 0 ? branches[Math.floor(Math.random() * branches.length)].id : currentBranchId;
      
      // 1. Inyectar Proveedores
      let supRefs: any[] = [];
      if (type === 'all' || type === 'suppliers') {
        const suppliersData = [
          { name: 'Distribuidora Central S.A.', phone: '+56912345678', email: 'contacto@central.cl', address: 'Av. Principal 123, Santiago' },
          { name: 'Importadora Global SpA', phone: '+56987654321', email: 'ventas@global.com', address: 'Calle Comercio 456, Valparaíso' },
          { name: 'Suministros Express', phone: '+56955566677', email: 'hola@express.cl', address: 'Pasaje Industrial 789' }
        ];
        
        suppliersData.forEach(s => {
          const exists = suppliers.find(sup => sup.name === s.name);
          if (!exists) {
            const ref = doc(collection(db, 'suppliers'));
            const supplierData = { 
              ...s, 
              companyId: user.companyId,
              createdAt: sysDate.toISOString() 
            };
            batch.set(ref, supplierData);
            supRefs.push({ id: ref.id, ...supplierData });
          } else {
            supRefs.push(exists);
          }
        });
      } else {
        supRefs = [...suppliers];
      }

      // 2. Inyectar Productos vinculados a Proveedores y Sucursales
      let prodRefs: any[] = [];
      if (type === 'all' || type === 'products') {
        const productsData = [
          { name: 'Coca Cola 1.5L', sku: '780123456', price: 1500, cost: 900, stock: 24, category: 'Bebidas' },
          { name: 'Pan de Molde Integral', sku: '780987654', price: 2800, cost: 1800, stock: 12, category: 'Abarrotes' },
          { name: 'Leche Entera 1L', sku: '780555444', price: 1100, cost: 750, stock: 30, category: 'Lácteos' },
          { name: 'Aceite Vegetal 900ml', sku: '780111222', price: 1950, cost: 1200, stock: 15, category: 'Abarrotes' },
          { name: 'Arroz Grado 1 (1kg)', sku: '780222333', price: 1350, cost: 800, stock: 40, category: 'Abarrotes' },
          { name: 'Detergente Líquido 3L', sku: '780444555', price: 8500, cost: 5200, stock: 8, category: 'Limpieza' }
        ];

        productsData.forEach((p, index) => {
          const exists = products.find(prod => prod.sku === p.sku);
          // Distribuir proveedores cíclicamente
          const linkedSupplier = supRefs.length > 0 ? supRefs[index % supRefs.length] : null;

          if (!exists) {
            const ref = doc(collection(db, 'products'));
            const productData = { 
              ...p, 
              companyId: user.companyId, 
              branchId: getRandomBranch(),
              createdAt: sysDate.toISOString(),
              supplierIds: linkedSupplier ? [linkedSupplier.id] : []
            };
            batch.set(ref, productData);
            prodRefs.push({ id: ref.id, ...productData });
          } else {
            const ref = doc(db, 'products', exists.id);
            batch.update(ref, { 
              stock: (Number(exists.stock) || 0) + p.stock,
              supplierIds: linkedSupplier && (!exists.supplierIds || !exists.supplierIds.includes(linkedSupplier.id)) 
                ? [...(exists.supplierIds || []), linkedSupplier.id] 
                : exists.supplierIds
            });
            prodRefs.push({ id: exists.id, ...exists });
          }
        });
      } else {
        prodRefs = [...products];
      }

      // 3. Inyectar Gestión de Caja (Turno Abierto y Movimientos)
      // Primero verificar si ya hay una caja abierta
      const registerQuery = query(
        collection(db, 'cashRegisters'), 
        where('companyId', '==', user.companyId),
        where('status', '==', 'open'),
        limit(1)
      );
      const registerSnap = await getDocs(registerQuery);
      let activeRegId = registerSnap.docs.length > 0 ? registerSnap.docs[0].id : null;

      if (type === 'all') {
        if (!activeRegId) {
          const regRef = doc(collection(db, 'cashRegisters'));
          const regDate = new Date(sysDate);
          regDate.setHours(regDate.getHours() - 8); // Abrir caja hace 8 horas
          batch.set(regRef, {
            companyId: user.companyId,
            branchId: currentBranchId,
            cashierId: user.id,
            openedAt: regDate.toISOString(),
            initialAmount: 50000,
            status: 'open'
          });
          activeRegId = regRef.id;
        }

        // Movimientos de prueba vinculados a la caja activa
        if (activeRegId) {
          const inRef = doc(collection(db, 'cashMovements'));
          batch.set(inRef, {
            companyId: user.companyId,
            branchId: currentBranchId,
            registerId: activeRegId,
            type: 'in',
            amount: 15000,
            reason: 'Sencillo para vuelto (Inyección)',
            date: new Date(sysDate.getTime() - 1000 * 60 * 60 * 2).toISOString()
          });

          const outRef = doc(collection(db, 'cashMovements'));
          batch.set(outRef, {
            companyId: user.companyId,
            branchId: currentBranchId,
            registerId: activeRegId,
            type: 'out',
            amount: 3500,
            reason: 'Compra de confort e insumos de aseo',
            date: new Date(sysDate.getTime() - 1000 * 60 * 60).toISOString()
          });
        }
      }

      // 4. Inyectar Ventas vinculadas a Caja y Sucursales
      if ((type === 'all' || type === 'sales') && prodRefs.length > 0) {
        for (let i = 0; i < 15; i++) {
          const saleRef = doc(collection(db, 'sales'));
          const randomProd = prodRefs[Math.floor(Math.random() * prodRefs.length)];
          const saleDate = new Date(sysDate);
          saleDate.setMinutes(saleDate.getMinutes() - (i * 45)); 

          batch.set(saleRef, {
            companyId: user.companyId,
            branchId: randomProd.branchId || currentBranchId, // Asignar la venta a la sucursal del producto vendido
            cashierId: user.id,
            date: saleDate.toISOString(),
            total: randomProd.price,
            items: [{
              productId: randomProd.id,
              name: randomProd.name,
              price: randomProd.price,
              quantity: 1,
              subtotal: randomProd.price
            }],
            paymentMethod: i % 3 === 0 ? 'card' : (i % 3 === 1 ? 'transfer' : 'cash')
          });
        }
      }

      // 5. Inyectar Órdenes de Compra vinculadas al Proveedor con su nombre
      if ((type === 'all' || type === 'orders') && supRefs.length > 0 && prodRefs.length > 0) {
        const poRef = doc(collection(db, 'purchaseOrders'));
        const targetSupplier = supRefs[0]; // Usar el primer proveedor
        const targetProduct = prodRefs.find(p => p.supplierIds?.includes(targetSupplier.id)) || prodRefs[0];

        batch.set(poRef, {
          companyId: user.companyId,
          supplierId: targetSupplier.id,
          supplier: targetSupplier.name, // Importantísimo para que la interfaz lo muestre de inmediato
          date: sysDate.toISOString(),
          status: 'pending',
          total: targetProduct.cost * 50,
          items: [{
            productId: targetProduct.id,
            name: targetProduct.name,
            quantity: 50,
            price: targetProduct.cost || 0,
            subtotal: 50 * (targetProduct.cost || 0)
          }]
        });
      }

      await batch.commit();
      showNotification(`Datos de tipo "${type}" inyectados con coherencia relacional`, 'success');
    } catch (error) {
      console.error(error);
      showNotification('Error al inyectar datos', 'error');
    } finally {
      setLoadingCompany(false);
    }
  };

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3000);
  };

  const handleFirestoreError = (error: unknown, operationType: OperationType, path: string | null) => {
    // Don't report permission errors if we're not authenticated (likely during logout/init)
    if (error instanceof Error && error.message.includes('permission') && !auth.currentUser) {
      return;
    }

    const errInfo: FirestoreErrorInfo = {
      error: error instanceof Error ? error.message : String(error),
      authInfo: {
        userId: auth.currentUser?.uid || null,
        email: auth.currentUser?.email || null,
        emailVerified: auth.currentUser?.emailVerified || false,
        isAnonymous: auth.currentUser?.isAnonymous || false,
        tenantId: auth.currentUser?.tenantId || null,
        providerInfo: auth.currentUser?.providerData.map(provider => ({
          providerId: provider.providerId,
          displayName: provider.displayName || '',
          email: provider.email || '',
          photoUrl: provider.photoURL || ''
        })) || []
      },
      operationType,
      path
    }
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    
    // Only show notification for real errors when authenticated
    if (auth.currentUser) {
      let userMessage = 'Error al acceder a los datos. ';
      if (errInfo.error.includes('permission-denied')) {
        userMessage = 'No tienes permisos suficientes para esta operación.';
      } else if (errInfo.error.includes('unavailable')) {
        userMessage = 'El servicio no está disponible temporalmente.';
      }
      showNotification(userMessage, 'error');
    }
    
    // We don't throw here to avoid crashing the app, but we log it
  };

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      showNotification('Conexión restaurada. Sincronizando datos...', 'success');
      // Force a poke to Firestore
      try {
        await getDocFromServer(doc(db, '_connection_test_', 'reconnect'));
      } catch (e) {
        console.debug("Reconnection poke status:", e);
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      showNotification('Sin conexión a internet. Los cambios se guardarán localmente.', 'error');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setProducts([]);
      setSales([]);
      setPurchaseOrders([]);
      setSuppliers([]);
      setCashRegisters([]);
      setCashMovements([]);
      setTerminals([]);
      setUsers([]);
      setCurrentCompany(null);
      setCompanyError(null);
      setLoadingCompany(false);
      return;
    }

    let productsQuery;
    let categoriesQuery;
    let salesQuery;
    let poQuery;
    let suppliersQuery;
    let branchesQuery;
    let customersQuery;
    let debtPaymentsQuery;
    let cashRegistersQuery;
    let cashMovementsQuery;
    let terminalsQuery;
    let usersQuery;
    let companyUnsubscribe: (() => void) | null = null;

    if (user.role === 'master') {
      productsQuery = collection(db, 'products');
      categoriesQuery = collection(db, 'categories');
      salesQuery = collection(db, 'sales');
      poQuery = collection(db, 'purchaseOrders');
      suppliersQuery = collection(db, 'suppliers');
      customersQuery = collection(db, 'customers');
      branchesQuery = collection(db, 'branches');
      debtPaymentsQuery = collection(db, 'debtPayments');
      cashRegistersQuery = collection(db, 'cashRegisters');
      cashMovementsQuery = collection(db, 'cashMovements');
      terminalsQuery = collection(db, 'terminals');
      usersQuery = collection(db, 'users');
      
      if (user.companyId) {
        setLoadingCompany(true);
        companyUnsubscribe = onSnapshot(doc(db, 'companies', user.companyId), (docSnap) => {
          if (docSnap.exists()) {
            setCurrentCompany({ id: docSnap.id, ...docSnap.data() } as Company);
            setCompanyError(null);
          } else {
            setCurrentCompany(null);
            setCompanyError('not-found');
          }
          setLoadingCompany(false);
        }, (error) => {
          handleFirestoreError(error, OperationType.GET, `companies/${user.companyId}`);
          setLoadingCompany(false);
        });
      } else {
        setCompanyError(null);
        setLoadingCompany(false);
      }
    } else if (user.companyId) {
      setLoadingCompany(true);
      setCompanyError(null);
      
      // Base queries for company
      const baseProducts = collection(db, 'products');
      const baseCategories = collection(db, 'categories');
      const baseSales = collection(db, 'sales');
      const basePO = collection(db, 'purchaseOrders');
      const baseSuppliers = collection(db, 'suppliers');
      const baseBranches = collection(db, 'branches');
      const baseCustomers = collection(db, 'customers');
      const baseDebtPayments = collection(db, 'debtPayments');
      const baseCashRegisters = collection(db, 'cashRegisters');
      const baseCashMovements = collection(db, 'cashMovements');
      const baseTerminals = collection(db, 'terminals');
      const baseUsers = collection(db, 'users');

      // If user has a branchId and is not owner, filter by branch
      // Owners see everything by default for now
      const useBranchFilter = user.branchId && user.role !== 'owner';

      productsQuery = query(baseProducts, where('companyId', '==', user.companyId));
      if (useBranchFilter) productsQuery = query(productsQuery, where('branchId', '==', user.branchId));

      categoriesQuery = query(baseCategories, where('companyId', '==', user.companyId));
      
      salesQuery = query(baseSales, where('companyId', '==', user.companyId));
      if (useBranchFilter) salesQuery = query(salesQuery, where('branchId', '==', user.branchId));

      poQuery = query(basePO, where('companyId', '==', user.companyId));
      if (useBranchFilter) poQuery = query(poQuery, where('branchId', '==', user.branchId));

      suppliersQuery = query(baseSuppliers, where('companyId', '==', user.companyId));
      
      customersQuery = query(baseCustomers, where('companyId', '==', user.companyId));
      
      branchesQuery = query(baseBranches, where('companyId', '==', user.companyId));

      debtPaymentsQuery = query(baseDebtPayments, where('companyId', '==', user.companyId));
      
      cashRegistersQuery = query(baseCashRegisters, where('companyId', '==', user.companyId));
      if (useBranchFilter) cashRegistersQuery = query(cashRegistersQuery, where('branchId', '==', user.branchId));

      cashMovementsQuery = query(baseCashMovements, where('companyId', '==', user.companyId));
      // Cash movements are linked to registers, which are already filtered by branch if needed

      terminalsQuery = query(baseTerminals, where('companyId', '==', user.companyId));
      if (useBranchFilter) terminalsQuery = query(terminalsQuery, where('branchId', '==', user.branchId));

      usersQuery = query(baseUsers, where('companyId', '==', user.companyId));
      
      // Fetch current company data
      companyUnsubscribe = onSnapshot(doc(db, 'companies', user.companyId), (docSnap) => {
        if (docSnap.exists()) {
          setCurrentCompany({ id: docSnap.id, ...docSnap.data() } as Company);
          setCompanyError(null);
        } else {
          setCurrentCompany(null);
          setCompanyError('not-found');
        }
        setLoadingCompany(false);
      }, (error: any) => {
        console.error("Error fetching company data:", error);
        const errorMessage = error?.message || (typeof error === 'string' ? error : JSON.stringify(error)) || 'Error desconocido al conectar con Firebase';
        setCompanyError(errorMessage);
        setLoadingCompany(false);
      });
    } else {
      setCompanyError('no-company-id');
      setLoadingCompany(false);
      return;
    }

    const unsubscribeProducts = onSnapshot(productsQuery, (snapshot) => {
      const productsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product));
      setProducts(productsData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'products');
    });

    const unsubscribeCategories = onSnapshot(categoriesQuery, (snapshot) => {
      const categoriesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Category));
      setCategories(categoriesData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'categories');
    });

    const unsubscribeSales = onSnapshot(salesQuery, (snapshot) => {
      const salesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Sale));
      setSales(salesData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'sales');
    });

    const unsubscribePO = onSnapshot(poQuery, (snapshot) => {
      const poData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PurchaseOrder));
      setPurchaseOrders(poData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'purchaseOrders');
    });

    const unsubscribeSuppliers = onSnapshot(suppliersQuery, (snapshot) => {
      const suppliersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Supplier));
      setSuppliers(suppliersData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'suppliers');
    });

    const unsubscribeCustomers = onSnapshot(customersQuery, (snapshot) => {
      const customersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Customer));
      setCustomers(customersData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'customers');
    });

    const unsubscribeBranches = onSnapshot(branchesQuery, (snapshot) => {
      const branchesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Branch));
      setBranches(branchesData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'branches');
    });

    const unsubscribeDebtPayments = onSnapshot(debtPaymentsQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as DebtPayment));
      setDebtPayments(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'debtPayments');
    });

    const unsubscribeCashRegisters = onSnapshot(cashRegistersQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as CashRegister));
      setCashRegisters(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'cashRegisters');
    });

    const unsubscribeCashMovements = onSnapshot(cashMovementsQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as CashMovement));
      setCashMovements(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'cashMovements');
    });

    const unsubscribeTerminals = onSnapshot(terminalsQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Terminal));
      setTerminals(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'terminals');
    });

    const unsubscribeUsers = onSnapshot(usersQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as User));
      setUsers(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'users');
    });

    return () => {
      unsubscribeProducts();
      unsubscribeCategories();
      unsubscribeSales();
      unsubscribePO();
      unsubscribeSuppliers();
      unsubscribeCustomers();
      unsubscribeBranches();
      unsubscribeDebtPayments();
      unsubscribeCashRegisters();
      unsubscribeCashMovements();
      unsubscribeTerminals();
      unsubscribeUsers();
      if (companyUnsubscribe) companyUnsubscribe();
    };
  }, [user]);

  const addCategory = async (category: Omit<Category, 'id'>) => {
    try {
      await addDoc(collection(db, 'categories'), { companyId: user?.companyId || '', ...category });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'categories');
    }
  };

  const updateCategory = async (id: string, updates: Partial<Category>) => {
    try {
      const categoryRef = doc(db, 'categories', id);
      await updateDoc(categoryRef, updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `categories/${id}`);
    }
  };

  const deleteCategory = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'categories', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `categories/${id}`);
    }
  };

  const addProduct = async (product: Omit<Product, 'id'>) => {
    try {
      await addDoc(collection(db, 'products'), { 
        companyId: user?.companyId || '',
        branchId: user?.branchId || '',
        ...product
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'products');
    }
  };

  const updateProduct = async (id: string, updates: Partial<Product>) => {
    try {
      const productRef = doc(db, 'products', id);
      await updateDoc(productRef, updates);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${id}`);
    }
  };

  const deleteProduct = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'products', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `products/${id}`);
    }
  };

  const addSale = async (sale: Omit<Sale, 'id' | 'date'>) => {
    if (!user?.companyId && user?.role !== 'master') {
      showNotification('Usuario no tiene empresa asignada. Contacta al administrador.', 'error');
      return;
    }

    // Check stock before proceeding
    for (const item of sale.items) {
      const product = products.find(p => p.id === item.productId);
      if (product && Number(product.stock) < item.quantity) {
        showNotification(`Stock insuficiente para el producto: ${product.name || item.name}`, 'error');
        return;
      }
    }
    
    try {
      const batch = writeBatch(db);
      
      // 1. Process items with FIFO and prepare sale document
      const processedItems: SaleItem[] = [];
      const productBatchUpdates: Record<string, { stock: number; batches: any[] }> = {};

      for (const item of sale.items) {
        const product = products.find(p => p.id === item.productId);
        if (product) {
          // Use currently accumulated state if we already processed this product in this sale
          const currentBatches = productBatchUpdates[item.productId]?.batches || product.batches || [];
          
          const { totalCost, remainingBatches } = calculateSaleFIFO(
            currentBatches,
            item.quantity,
            product.cost || 0
          );

          processedItems.push({
            ...item,
            cost: totalCost // This is the total cost for the line quantity
          });

          productBatchUpdates[item.productId] = {
            stock: (productBatchUpdates[item.productId]?.stock !== undefined ? productBatchUpdates[item.productId].stock : Number(product.stock)) - item.quantity,
            batches: remainingBatches
          };
        } else {
          processedItems.push({ ...item, cost: 0 });
        }
      }

      const saleRef = doc(collection(db, 'sales'));
      const newSale = {
        ...sale,
        items: processedItems,
        date: getSystemDate().toISOString(),
        cashierId: user?.id || 'unknown',
        companyId: user?.companyId || '',
        branchId: sale.branchId || user?.branchId || ''
      };
      batch.set(saleRef, newSale);

      // 2. Update products in Firestore
      Object.entries(productBatchUpdates).forEach(([productId, update]) => {
        const productRef = doc(db, 'products', productId);
        batch.update(productRef, {
          stock: update.stock,
          batches: update.batches
        });
      });

      // 3. If it's a 'fiado' sale, update customer balance
      if (sale.paymentMethod === 'fiado' && sale.customerId) {
        const customerRef = doc(db, 'customers', sale.customerId);
        const customer = customers.find(c => c.id === sale.customerId);
        if (customer) {
          batch.update(customerRef, {
            currentBalance: (customer.currentBalance || 0) + sale.total
          });
        }
      }

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'sales/products');
    }
  };

  const addPurchaseOrder = async (order: Omit<PurchaseOrder, 'id' | 'date'> & { id?: string }) => {
    try {
      const sysDate = getSystemDate();
      const customId = order.id || `OC-${format(sysDate, 'yyyyMMddHHmmss')}`;
      
      const newOrder = {
        ...order,
        id: customId,
        date: sysDate.toISOString(),
        companyId: user?.companyId || '',
        branchId: order.branchId || user?.branchId || ''
      };
      await setDoc(doc(db, 'purchaseOrders', customId), newOrder);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'purchaseOrders');
    }
  };

  const updateSupplierMetrics = async (supplierId: string) => {
    try {
      const supplier = suppliers.find(s => s.id === supplierId);
      if (!supplier) return;

      const supplierRef = doc(db, 'suppliers', supplierId);
      
      const allSupplierOrders = purchaseOrders.filter(po => po.supplier === supplierId);
      const supplierOrders = allSupplierOrders.filter(po => po.status === 'completed');
      const cancelledOrders = allSupplierOrders.filter(po => po.status === 'cancelled');
      
      const totalOrders = allSupplierOrders.length;
      const cancellationRate = totalOrders > 0 ? (cancelledOrders.length / totalOrders) * 100 : 0;
      
      let totalDays = 0;
      let totalFulfillment = 0;
      let validDeliveryCount = 0;

      supplierOrders.forEach(po => {
        if (po.date && po.receivedDate) {
          const days = Math.max(0, (new Date(po.receivedDate).getTime() - new Date(po.date).getTime()) / (1000 * 3600 * 24));
          totalDays += days;
          validDeliveryCount++;
        }
        const expectedQty = po.items.reduce((s, i) => s + i.quantity, 0);
        const receivedQty = po.items.reduce((s, i) => s + (i.receivedQuantity || 0), 0);
        if (expectedQty > 0) {
          totalFulfillment += (receivedQty / expectedQty);
        }
      });

      if (totalOrders > 0) {
        const avgDeliveryDays = validDeliveryCount > 0 ? totalDays / validDeliveryCount : 0;
        const avgFulfillment = supplierOrders.length > 0 ? totalFulfillment / supplierOrders.length : 0;
        let rating: 'excellent' | 'good' | 'poor' = 'good';
        
        if (avgFulfillment >= 0.95 && avgDeliveryDays <= 3 && cancellationRate < 10) rating = 'excellent';
        else if (avgFulfillment < 0.7 || avgDeliveryDays > 7 || cancellationRate > 30) rating = 'poor';

        await updateDoc(supplierRef, {
          metrics: {
            avgDeliveryDays: Number(avgDeliveryDays.toFixed(1)),
            fulfillmentRate: Number((avgFulfillment * 100).toFixed(0)),
            cancellationRate: Number(cancellationRate.toFixed(0)),
            totalOrders,
            rating
          }
        });
      }
    } catch (error) {
      console.error('Failed to update supplier metrics', error);
    }
  };

  const updatePurchaseOrder = async (id: string, updates: Partial<PurchaseOrder>) => {
    try {
      const poRef = doc(db, 'purchaseOrders', id);
      const poObj = purchaseOrders.find(p => p.id === id);
      
      if (updates.status === 'completed' && poObj && !poObj.receivedDate) {
         updates.receivedDate = getSystemDate().toISOString();
      }

      await updateDoc(poRef, updates);

      if (updates.status === 'completed' && poObj) {
         updateSupplierMetrics(poObj.supplier);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `purchaseOrders/${id}`);
    }
  };

  const receivePurchaseOrderItems = async (
    id: string,
    itemsToReceive: { productId: string, quantity: number }[],
    invoiceDetails?: InvoiceDetails,
    forceClose?: boolean
  ) => {
    try {
      const order = purchaseOrders.find(po => po.id === id);
      if (!order) return;

      const batch = writeBatch(db);
      const poRef = doc(db, 'purchaseOrders', id);
      const sysDate = getSystemDate().toISOString();

      let allFullyReceived = true;
      const updatedItems = order.items.map(item => {
        const received = itemsToReceive.find(i => i.productId === item.productId);
        const newlyReceivedQty = received?.quantity || 0;
        const currentTotalReceived = (item.receivedQuantity || 0) + newlyReceivedQty;
        
        if (currentTotalReceived < item.quantity) {
          allFullyReceived = false;
        }

        let newStatus = item.status || 'pending';
        if (currentTotalReceived >= item.quantity) newStatus = 'received';
        else if (currentTotalReceived > 0) newStatus = 'partial';

        return {
          ...item,
          receivedQuantity: currentTotalReceived,
          status: newStatus
        };
      });

      // Adjust inventory for received items
      itemsToReceive.forEach(receivedItem => {
        if (receivedItem.quantity <= 0) return;
        
        const itemInOrder = order.items.find(i => i.productId === receivedItem.productId);
        const productRef = doc(db, 'products', receivedItem.productId);
        const product = products.find(p => p.id === receivedItem.productId);
        
        if (product && itemInOrder) {
          const newBatches = adjustProductBatches(
            product.batches || [],
            product.stock,
            product.stock + receivedItem.quantity,
            itemInOrder.price, // Cost from the PO
            `po_${id}`
          );

          batch.update(productRef, {
            stock: product.stock + receivedItem.quantity,
            batches: newBatches,
            cost: itemInOrder.price
          });
        }
      });

      const newStatus = forceClose ? 'completed' : (allFullyReceived ? 'completed' : 'partial');
      
      const newHistoryEntry = {
        id: `hist_${Date.now()}`,
        date: sysDate,
        type: 'received' as const,
        note: forceClose ? 'Recepción parcial y cierre forzado' : 'Recepción de artículos',
        items: itemsToReceive.filter(i => i.quantity > 0)
      };

      const updates: Partial<PurchaseOrder> = {
        items: updatedItems,
        status: newStatus,
        history: [...(order.history || []), newHistoryEntry],
        ...(invoiceDetails && { invoiceDetails }),
        ...(newStatus === 'completed' && { receivedDate: sysDate })
      };

      if (newStatus === 'completed') {
         updates.total = updatedItems.reduce((sum, item) => sum + (item.receivedQuantity || 0) * item.price, 0);
      }

      batch.update(poRef, updates);
      await batch.commit();
      
      if (newStatus === 'completed') {
        const poObj = purchaseOrders.find(p => p.id === id);
        if (poObj) updateSupplierMetrics(poObj.supplier);
      }

    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `purchaseOrders/${id}`);
      throw error;
    }
  };

  const addSupplier = async (supplier: Omit<Supplier, 'id'>) => {
    try {
      const newSupplier = {
        companyId: user?.companyId || '',
        branchId: user?.branchId || '',
        ...supplier
      };
      await addDoc(collection(db, 'suppliers'), newSupplier);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'suppliers');
    }
  };

  const updateSupplier = async (id: string, supplier: Partial<Supplier>) => {
    try {
      await updateDoc(doc(db, 'suppliers', id), supplier);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'suppliers');
    }
  };

  const deleteSupplier = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'suppliers', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'suppliers');
    }
  };

  const addCustomer = async (customer: Omit<Customer, 'id' | 'createdAt'>) => {
    try {
      const newCustomer = {
        createdAt: getSystemDate().toISOString(),
        companyId: user?.companyId || '',
        branchId: user?.branchId || '',
        ...customer
      };
      await addDoc(collection(db, 'customers'), newCustomer);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'customers');
    }
  };

  const updateCustomer = async (id: string, customer: Partial<Customer>) => {
    try {
      await updateDoc(doc(db, 'customers', id), customer);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'customers');
    }
  };

  const deleteCustomer = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'customers', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'customers');
    }
  };

  const addDebtPayment = async (payment: Omit<DebtPayment, 'id' | 'date' | 'cashierId'>) => {
    try {
      const batch = writeBatch(db);
      const paymentRef = doc(collection(db, 'debtPayments'));
      const sysDate = getSystemDate().toISOString();
      
      const newPayment = {
        ...payment,
        date: sysDate,
        cashierId: user?.id || 'unknown',
        companyId: user?.companyId || '',
        branchId: user?.branchId || ''
      };
      
      batch.set(paymentRef, newPayment);
      
      // Update customer balance
      const customerRef = doc(db, 'customers', payment.customerId);
      const customer = customers.find(c => c.id === payment.customerId);
      if (customer) {
        batch.update(customerRef, {
          currentBalance: (customer.currentBalance || 0) - payment.amount
        });
      }
      
      await batch.commit();
      showNotification('Abono registrado con éxito');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'debtPayments');
    }
  };

  const updateDebtPayment = async (id: string, updates: Partial<DebtPayment>) => {
    try {
      const paymentRef = doc(db, 'debtPayments', id);
      const oldPayment = debtPayments.find(p => p.id === id);
      if (!oldPayment) return;

      const batch = writeBatch(db);
      batch.update(paymentRef, updates);

      // If amount changed, update customer balance
      if (updates.amount !== undefined && updates.amount !== oldPayment.amount) {
        const customerRef = doc(db, 'customers', oldPayment.customerId);
        const customer = customers.find(c => c.id === oldPayment.customerId);
        if (customer) {
          const diff = updates.amount - oldPayment.amount;
          batch.update(customerRef, {
            currentBalance: (customer.currentBalance || 0) - diff
          });
        }
      }

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `debtPayments/${id}`);
    }
  };

  const deleteDebtPayment = async (id: string) => {
    try {
      const payment = debtPayments.find(p => p.id === id);
      if (!payment) return;

      const batch = writeBatch(db);
      batch.delete(doc(db, 'debtPayments', id));

      // Revert customer balance
      const customerRef = doc(db, 'customers', payment.customerId);
      const customer = customers.find(c => c.id === payment.customerId);
      if (customer) {
        batch.update(customerRef, {
          currentBalance: (customer.currentBalance || 0) + payment.amount
        });
      }

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `debtPayments/${id}`);
    }
  };

  const openCashRegister = async (terminalId: string, initialAmount: number, previousRegisterId?: string, openingObservation?: string) => {
    try {
      if (!user) return;
      const sysDate = getSystemDate().toISOString();
      const terminal = terminals.find(t => t.id === terminalId);
      const branchId = terminal?.branchId || user.branchId || '';
      
      const newRegister: any = {
        terminalId,
        cashierId: user.id,
        companyId: user.companyId || '',
        openedAt: sysDate,
        initialAmount,
        status: 'open' as const,
        ...(branchId && { branchId }),
        ...(previousRegisterId && { previousRegisterId }),
        ...(openingObservation && { openingObservation })
      };
      await addDoc(collection(db, 'cashRegisters'), newRegister);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'cashRegisters');
      throw error;
    }
  };

  const closeCashRegister = async (registerId: string, actualAmount: number, reason?: CashRegister['differenceReason'], observation?: string) => {
    try {
      const register = cashRegisters.find(r => r.id === registerId);
      if (!register) return;

      const registerSales = sales.filter(s => 
        s.registerId === registerId || 
        (!s.registerId && s.cashierId === register.cashierId && new Date(s.date) >= new Date(register.openedAt))
      );

      const cashFromSales = registerSales.filter(s => s.paymentMethod === 'cash').reduce((sum, sale) => sum + sale.total, 0);
      const cardFromSales = registerSales.filter(s => s.paymentMethod === 'card').reduce((sum, sale) => sum + sale.total, 0);
      const transferFromSales = registerSales.filter(s => s.paymentMethod === 'transfer').reduce((sum, sale) => sum + sale.total, 0);
      
      const cashFromMultiSales = registerSales.filter(s => s.paymentMethod === 'multipago' && s.multiPayments).reduce((sum, sale) => {
        const cashPayment = sale.multiPayments?.find(p => p.method === 'cash');
        return sum + (cashPayment ? Number(cashPayment.amount) : 0);
      }, 0);

      const cardFromMultiSales = registerSales.filter(s => s.paymentMethod === 'multipago' && s.multiPayments).reduce((sum, sale) => {
        const cardPayment = sale.multiPayments?.find(p => p.method === 'card');
        return sum + (cardPayment ? Number(cardPayment.amount) : 0);
      }, 0);

      const transferFromMultiSales = registerSales.filter(s => s.paymentMethod === 'multipago' && s.multiPayments).reduce((sum, sale) => {
        const transferPayment = sale.multiPayments?.find(p => p.method === 'transfer');
        return sum + (transferPayment ? Number(transferPayment.amount) : 0);
      }, 0);

      const registerMovements = cashMovements.filter(m => m.registerId === registerId);
      const cashIn = registerMovements.filter(m => m.type === 'in').reduce((sum, m) => sum + Number(m.amount), 0);
      const cashOut = registerMovements.filter(m => m.type === 'out').reduce((sum, m) => sum + Number(m.amount), 0);

      const totalCash = cashFromSales + cashFromMultiSales;
      const totalCard = cardFromSales + cardFromMultiSales;
      const totalTransfer = transferFromSales + transferFromMultiSales;

      const expectedAmount = register.initialAmount + totalCash + cashIn - cashOut;
      const difference = actualAmount - expectedAmount;

      const batch = writeBatch(db);
      
      // 1. Update the register
      const sysDate = getSystemDate().toISOString();
      const updateData: any = {
        closedAt: sysDate,
        expectedAmount,
        actualAmount,
        difference,
        status: 'closed',
        totals: {
          cash: totalCash,
          card: totalCard,
          transfer: totalTransfer,
          in: cashIn,
          out: cashOut
        },
        ...(reason && { differenceReason: reason }),
        ...(observation && { differenceObservation: observation })
      };

      batch.update(doc(db, 'cashRegisters', registerId), updateData);

      // 2. Update the terminal with the last register ID
      if (register.terminalId) {
        batch.update(doc(db, 'terminals', register.terminalId), {
          lastRegisterId: registerId
        });
      }

      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'cashRegisters');
      throw error;
    }
  };

  const getOrCreateTerminal = async (deviceId: string, name: string): Promise<Terminal> => {
    try {
      const terminalRef = doc(db, 'terminals', deviceId);
      const terminalSnap = await getDoc(terminalRef);
      
      if (terminalSnap.exists()) {
        return { id: terminalSnap.id, ...terminalSnap.data() } as Terminal;
      } else {
        if (!user?.companyId) throw new Error('Usuario no tiene empresa asignada');

        // Check limits
        const companyRef = doc(db, 'companies', user.companyId);
        const companySnap = await getDoc(companyRef);
        const maxTerminals = companySnap.data()?.maxTerminals || 1; // Default to 1 terminal for basic plan

        const terminalsQuery = query(collection(db, 'terminals'), where('companyId', '==', user.companyId));
        const terminalsSnap = await getDocs(terminalsQuery);
        const currentTerminalsCount = terminalsSnap.size;

        if (currentTerminalsCount >= maxTerminals) {
          throw new Error('TERMINAL_LIMIT_REACHED');
        }

        const newTerminal: Terminal = {
          id: deviceId,
          name,
          companyId: user.companyId,
          branchId: user.branchId || '',
          isActive: true
        };
        await setDoc(terminalRef, newTerminal);
        return newTerminal;
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'TERMINAL_LIMIT_REACHED') {
        throw error; // Pass it through to be handled by the UI
      }
      handleFirestoreError(error, OperationType.GET, `terminals/${deviceId}`);
      throw error;
    }
  };

  const addCashMovement = async (movement: Omit<CashMovement, 'id' | 'date' | 'userId'>) => {
    try {
      if (!user) return;
      const register = cashRegisters.find(r => r.id === movement.registerId);
      const branchId = register?.branchId || user.branchId || '';
      
      const newMovement = {
        ...movement,
        date: getSystemDate().toISOString(),
        userId: user.id,
        companyId: user.companyId || '',
        branchId
      };
      await addDoc(collection(db, 'cashMovements'), newMovement);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'cashMovements');
      throw error;
    }
  };

  const effectiveCompany = currentCompany ? {
    ...currentCompany,
    subscriptionStatus: (simulatedSubscription === 'overdue' ? 'active' : (simulatedSubscription || currentCompany.subscriptionStatus)) as any,
    paymentStatus: simulatedSubscription === 'overdue' ? 'overdue' : currentCompany.paymentStatus
  } : null;

  return (
    <AppContext.Provider value={{ 
      products, categories, sales, purchaseOrders, suppliers, customers, branches, debtPayments, cashRegisters, cashMovements, terminals, users,
      currentCompany: effectiveCompany, loadingCompany, companyError,
      addCategory, updateCategory, deleteCategory,
      addProduct, updateProduct, deleteProduct, addSale,
      addPurchaseOrder, updatePurchaseOrder, receivePurchaseOrderItems,
      addSupplier, updateSupplier, deleteSupplier,
      addCustomer, updateCustomer, deleteCustomer,
      addDebtPayment, updateDebtPayment, deleteDebtPayment,
      openCashRegister, closeCashRegister, getOrCreateTerminal, addCashMovement,
      showNotification, handleFirestoreError, notification,
      theme, toggleTheme,
      simulatedDate, setSimulatedDate,
      simulatedSubscription, setSimulatedSubscription,
      getSystemDate, resetDemoData, injectDemoData: injectDemoData as any,
      isOnline,
      posTabs, activePosTabId, setPosTabs, setActivePosTabId, addPosTab, closePosTab, updateActivePosTab
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return context;
};
