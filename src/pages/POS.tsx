import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useAppContext, OperationType } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { Product, SaleItem, PaymentMethod, MultiPaymentDetail, CashRegister, Terminal, CartTab, Branch } from '../types';
import { Search, Plus, Minus, Trash2, CreditCard, Banknote, ArrowRight, ShoppingCart, User, ListPlus, X, AlertCircle, Info, MapPin, MoreVertical, Tag, Camera } from 'lucide-react';
import { db, auth } from '../firebase';
import { doc, getDoc, collection, getDocs, query, where, updateDoc } from 'firebase/firestore';
import { Modal } from '../components/Modal';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { generateReceiptPDF } from '../lib/receipt-utils';
import { getDeviceId, getDeviceName } from '../lib/device-utils';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Sale } from '../types';
import { CheckCircle2, FileText, Printer, Share2 } from 'lucide-react';

export const POS: React.FC = () => {
  const { 
    products, categories, sales, addSale, showNotification, handleFirestoreError, 
    cashRegisters, openCashRegister, closeCashRegister, addCashMovement, 
    terminals, getOrCreateTerminal, cashMovements, customers, users, currentCompany,
    posTabs: tabs, activePosTabId: activeTabId, setPosTabs: setTabs, 
    setActivePosTabId: setActiveTabId, addPosTab: addNewTab, 
    closePosTab, updateActivePosTab: updateActiveTab
  } = useAppContext();
  const { user } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [branches, setBranches] = useState<Branch[]>([]);
  
  const activeTab = useMemo(() => tabs.find(t => t.id === activeTabId) || tabs[0], [tabs, activeTabId]);

  const getCashierName = (id: string) => {
    const cashier = users.find(u => u.id === id);
    return cashier ? cashier.name : id;
  };

  const cart = activeTab.cart;
  const paymentMethod = activeTab.paymentMethod;
  const cashReceived = activeTab.cashReceived;
  const customerName = activeTab.customerName;
  const customerId = activeTab.customerId;
  const multiPayments = activeTab.multiPayments;

  const setCart = (updater: (prev: (SaleItem & { product: Product, cartItemId: string })[]) => (SaleItem & { product: Product, cartItemId: string })[]) => {
    setTabs(prev => prev.map(t => t.id === activeTabId ? { ...t, cart: updater(t.cart) } : t));
  };

  const setPaymentMethod = (method: PaymentMethod) => updateActiveTab({ paymentMethod: method });
  const setCashReceived = (val: string) => updateActiveTab({ cashReceived: val });
  const setCustomerName = (val: string) => updateActiveTab({ customerName: val });
  const setCustomerId = (val: string) => updateActiveTab({ customerId: val });
  const setMultiPayments = (val: MultiPaymentDetail[] | ((prev: MultiPaymentDetail[]) => MultiPaymentDetail[])) => {
    if (typeof val === 'function') {
      setTabs(prev => prev.map(t => t.id === activeTabId ? { ...t, multiPayments: val(t.multiPayments) } : t));
    } else {
      updateActiveTab({ multiPayments: val });
    }
  };

  const handleCloseTab = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    closePosTab(id);
  };
  
  // Terminal State
  const deviceId = useMemo(() => getDeviceId(), []);
  const terminal = useMemo(() => terminals.find(t => t.id === deviceId) || null, [terminals, deviceId]);
  const [isTerminalLoading, setIsTerminalLoading] = useState(true);
  const [terminalError, setTerminalError] = useState<string | null>(null);

  useEffect(() => {
    const fetchBranches = async () => {
      if (user?.companyId) {
        const q = query(collection(db, 'branches'), where('companyId', '==', user.companyId));
        const snap = await getDocs(q);
        const data = snap.docs.map(d => ({ id: d.id, ...d.data() } as Branch));
        setBranches(data);
      }
    };
    fetchBranches();
  }, [user?.companyId]);

  useEffect(() => {
    const initTerminal = async () => {
      if (user?.companyId && auth.currentUser) {
        try {
          await getOrCreateTerminal(deviceId, getDeviceName());
        } catch (error: any) {
          if (error.message === 'TERMINAL_LIMIT_REACHED') {
            setTerminalError('Límite de equipos alcanzado. Este dispositivo no está autorizado. Para usar más equipos, actualice su plan o contacte a soporte.');
          } else {
            console.error("Error initializing terminal:", error);
          }
        } finally {
          setIsTerminalLoading(false);
        }
      }
    };
    initTerminal();
  }, [user, deviceId, getOrCreateTerminal]);

  // Cash Register State
  const activeRegister = useMemo(() => {
    if (!terminal) return null;
    return cashRegisters.find(r => 
      r.terminalId === terminal.id && 
      r.status === 'open' &&
      (!user?.branchId || r.branchId === user.branchId)
    );
  }, [cashRegisters, terminal, user?.branchId]);

  const lastRegister = useMemo(() => {
    if (!terminal) return null;
    // Find the last closed register for this terminal
    const closedRegisters = cashRegisters
      .filter(r => 
        r.terminalId === terminal.id && 
        r.status === 'closed' &&
        (!user?.branchId || r.branchId === user.branchId)
      )
      .sort((a, b) => new Date(b.closedAt!).getTime() - new Date(a.closedAt!).getTime());
    return closedRegisters[0] || null;
  }, [cashRegisters, terminal, user?.branchId]);

  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showBranchAssignModal, setShowBranchAssignModal] = useState(false);
  const [selectedAssignBranchId, setSelectedAssignBranchId] = useState('');
  const [bills, setBills] = useState({
    '20000': 0,
    '10000': 0,
    '5000': 0,
    '2000': 0,
    '1000': 0
  });
  const [finalAmount, setFinalAmount] = useState('');
  const [registerAction, setRegisterAction] = useState<'open' | 'close'>('open');
  
  // Opening/Closing details
  const [openingObservation, setOpeningObservation] = useState('');
  const [differenceReason, setDifferenceReason] = useState<CashRegister['differenceReason']>('other');
  const [differenceObservation, setDifferenceObservation] = useState('');

  // Petty Cash State
  const [showPettyCashModal, setShowPettyCashModal] = useState(false);
  const [pettyCashAmount, setPettyCashAmount] = useState('');
  const [pettyCashReason, setPettyCashReason] = useState('');
  const [pettyCashType, setPettyCashType] = useState<'in' | 'out'>('out');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const calculatedInitialAmount = useMemo(() => {
    return Object.entries(bills).reduce((sum, [bill, count]) => sum + (Number(bill) * Number(count)), 0);
  }, [bills]);

  const suggestedInitialAmount = lastRegister?.actualAmount || 0;
  const isAmountDifferent = calculatedInitialAmount !== suggestedInitialAmount;

  // Closing summary calculations
  const closingSummary = useMemo(() => {
    if (!activeRegister) return null;

    const registerSales = sales.filter(s => 
      s.cashierId === activeRegister.cashierId && 
      new Date(s.date) >= new Date(activeRegister.openedAt)
    );

    const cashFromSales = registerSales.filter(s => s.paymentMethod === 'cash').reduce((sum, sale) => sum + sale.total, 0);
    const cardFromSales = registerSales.filter(s => s.paymentMethod === 'card').reduce((sum, sale) => sum + sale.total, 0);
    const transferFromSales = registerSales.filter(s => s.paymentMethod === 'transfer').reduce((sum, sale) => sum + sale.total, 0);
    
    const cashFromMultiSales = registerSales.filter(s => s.paymentMethod === 'multipago' && s.multiPayments).reduce((sum, sale) => {
      const cashPayment = sale.multiPayments?.find(p => p.method === 'cash');
      return sum + (cashPayment ? cashPayment.amount : 0);
    }, 0);

    const cardFromMultiSales = registerSales.filter(s => s.paymentMethod === 'multipago' && s.multiPayments).reduce((sum, sale) => {
      const cardPayment = sale.multiPayments?.find(p => p.method === 'card');
      return sum + (cardPayment ? cardPayment.amount : 0);
    }, 0);

    const transferFromMultiSales = registerSales.filter(s => s.paymentMethod === 'multipago' && s.multiPayments).reduce((sum, sale) => {
      const transferPayment = sale.multiPayments?.find(p => p.method === 'transfer');
      return sum + (transferPayment ? transferPayment.amount : 0);
    }, 0);

    const registerMovements = cashMovements.filter(m => m.registerId === activeRegister.id);
    const cashIn = registerMovements.filter(m => m.type === 'in').reduce((sum, m) => sum + m.amount, 0);
    const cashOut = registerMovements.filter(m => m.type === 'out').reduce((sum, m) => sum + m.amount, 0);

    const totalCash = cashFromSales + cashFromMultiSales;
    const totalCard = cardFromSales + cardFromMultiSales;
    const totalTransfer = transferFromSales + transferFromMultiSales;

    const expectedCash = activeRegister.initialAmount + totalCash + cashIn - cashOut;

    return {
      cash: totalCash,
      card: totalCard,
      transfer: totalTransfer,
      in: cashIn,
      out: cashOut,
      total: totalCash + totalCard + totalTransfer,
      expectedCash
    };
  }, [activeRegister, sales, cashMovements]);

  const closingDifference = Number(finalAmount) - (closingSummary?.expectedCash || 0);

  // Admin PIN state
  const [adminPin, setAdminPin] = useState<string | null>(null);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [pendingAction, setPendingAction] = useState<{ type: 'remove' | 'decrease', cartItemId: string } | null>(null);

  const [hasPromptedForOpen, setHasPromptedForOpen] = useState(false);
  const [justClosed, setJustClosed] = useState(false);

  // Cart navigation state
  const [selectedCartIndex, setSelectedCartIndex] = useState(0);
  const cartRef = useRef(cart);
  const selectedCartIndexRef = useRef(selectedCartIndex);

  const barcodeBuffer = useRef('');
  const manualKeysBuffer = useRef('');
  const lastKeyTime = useRef(0);

  const [activeMultiplier, setActiveMultiplier] = useState<number | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [showGenericProductModal, setShowGenericProductModal] = useState(false);
  const [genericProductPrice, setGenericProductPrice] = useState('');
  const [genericProductName, setGenericProductName] = useState('Producto Múltiple');
  
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [lastSaleForReceipt, setLastSaleForReceipt] = useState<Sale | null>(null);

  const updateQuantityRef = useRef<any>(null);
  const removeFromCartRef = useRef<any>(null);

  useEffect(() => {
    cartRef.current = cart;
    if (selectedCartIndex >= cart.length) {
      setSelectedCartIndex(Math.max(0, cart.length - 1));
    }
  }, [cart, selectedCartIndex]);

  useEffect(() => {
    selectedCartIndexRef.current = selectedCartIndex;
  }, [selectedCartIndex]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if modals are open
      if (showRegisterModal || showPinModal) return;

      const activeTag = document.activeElement?.tagName;
      const isTyping = activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA';

      // --- MILITARY SHORTCUTS ---
      if (e.key === 'F8') {
        e.preventDefault();
        setPaymentMethod('cash');
        setTimeout(() => document.getElementById('cashReceivedInput')?.focus(), 50);
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        setShowGenericProductModal(true);
        setTimeout(() => document.getElementById('genericProductPriceInput')?.focus(), 50);
        return;
      }
      if (e.key === 'd' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (cartRef.current.length > 0) {
          setShowGlobalDiscountModal(true);
        }
        return;
      }
      if (e.key === 'F4' || e.key === 'Escape') {
        if (!isTyping || e.key === 'F4') {
          e.preventDefault();
          setCart(() => []);
          // Also blur any active input
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          return;
        }
      }
      if (e.key === 'F2') {
        e.preventDefault();
        setPaymentMethod('fiado');
        setTimeout(() => document.getElementById('customerSelector')?.focus(), 50);
        return;
      }
      if (e.key === 'F10') {
        e.preventDefault();
        document.getElementById('posSearchInput')?.focus();
        return;
      }

      // Cart navigation (only if not typing in an input)
      if (!isTyping && cartRef.current.length > 0) {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedCartIndex(prev => Math.max(0, prev - 1));
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedCartIndex(prev => Math.min(cartRef.current.length - 1, prev + 1));
          return;
        }
        if (e.key === '+') {
          e.preventDefault();
          const item = cartRef.current[selectedCartIndexRef.current];
          if (item) updateQuantityRef.current(item.cartItemId, 1);
          return;
        }
        if (e.key === '-') {
          e.preventDefault();
          const item = cartRef.current[selectedCartIndexRef.current];
          if (item) updateQuantityRef.current(item.cartItemId, -1);
          return;
        }
        if (e.key === 'Delete') {
          e.preventDefault();
          const item = cartRef.current[selectedCartIndexRef.current];
          if (item) removeFromCartRef.current(item.cartItemId);
          return;
        }
      }

      // --- BARCODE SCANNER AND MULTIPLIER INTERCEPTION ---
      const currentTime = new Date().getTime();
      const timeDiff = currentTime - lastKeyTime.current;

      // Reset barcode buffer if typing is too slow (manual typing, >50ms between keystrokes)
      if (timeDiff > 50) {
        barcodeBuffer.current = '';
        
        if (!isTyping) {
            if (/^[0-9]$/.test(e.key)) {
                manualKeysBuffer.current += e.key;
            } else if (e.key === '*' || e.key === 'x') {
                e.preventDefault();
                if (manualKeysBuffer.current.length > 0) {
                    const multi = Number(manualKeysBuffer.current);
                    if (multi > 0) setActiveMultiplier(multi);
                    manualKeysBuffer.current = '';
                }
            } else if (e.key !== 'Shift') {
                manualKeysBuffer.current = '';
            }
        }
      } else {
        manualKeysBuffer.current = ''; // reset if scanning suddenly
      }

      if (e.key === 'Enter' && barcodeBuffer.current.length > 2) {
        const scannedSku = barcodeBuffer.current;
        barcodeBuffer.current = ''; // Reset buffer
        
        processScannedCode(scannedSku);
        
        // Clear search input if it was focused and captured the barcode
        if (document.activeElement instanceof HTMLInputElement) {
          if (document.activeElement.placeholder.includes('Buscar')) {
            setSearchQuery('');
          } else {
            document.activeElement.blur();
          }
        }
        
        e.preventDefault();
        return;
      }

      // Only add single characters to buffer
      if (e.key.length === 1) {
        barcodeBuffer.current += e.key;
      }

      lastKeyTime.current = currentTime;
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [products, showRegisterModal, showPinModal, showNotification, selectedBranch, user?.branchId, showScanner]);

  useEffect(() => {
    const fetchCompanyData = async () => {
      if (user?.companyId && auth.currentUser) {
        try {
          const companyDoc = await getDoc(doc(db, 'companies', user.companyId));
          if (companyDoc.exists()) {
            setAdminPin(companyDoc.data().adminPin || null);
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, `companies/${user.companyId}`);
        }
      }
    };
    fetchCompanyData();
  }, [user, handleFirestoreError]);

  useEffect(() => {
    if (user && !activeRegister && !hasPromptedForOpen && !justClosed) {
      // No longer force opening automatically, just set the flag so we don't bother them
      setHasPromptedForOpen(true);
    }
  }, [user, activeRegister, hasPromptedForOpen, justClosed]);

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminal) {
      showNotification('Error: Este equipo no está asignado a su sucursal. Pida al dueño que lo asigne correctamente.', 'error');
      return;
    }

    if (registerAction === 'open') {
      if (isAmountDifferent && !openingObservation.trim()) {
        showNotification('Debe ingresar un motivo si el monto inicial difiere del sugerido.', 'error');
        return;
      }
      try {
        await openCashRegister(terminal.id, calculatedInitialAmount, lastRegister?.id, openingObservation);
        showNotification('Caja abierta exitosamente');
        setJustClosed(false);
        setShowRegisterModal(false);
        setBills({ '20000': 0, '10000': 0, '5000': 0, '2000': 0, '1000': 0 });
        setFinalAmount('');
        setOpeningObservation('');
        setDifferenceObservation('');
      } catch (error) {
        // Error notification handled by AppContext
      }
    } else if (activeRegister) {
      if (Math.abs(closingDifference) > 0.01 && !differenceObservation.trim()) {
        showNotification('Debe ingresar una observación obligatoria si hay diferencia.', 'error');
        return;
      }
      try {
        await closeCashRegister(activeRegister.id, Number(finalAmount), differenceReason, differenceObservation);
        showNotification('Caja cerrada exitosamente');
        setJustClosed(true);
        setShowRegisterModal(false);
        setBills({ '20000': 0, '10000': 0, '5000': 0, '2000': 0, '1000': 0 });
        setFinalAmount('');
        setOpeningObservation('');
        setDifferenceObservation('');
      } catch (error) {
        // Error notification handled by AppContext
      }
    }
  };

  const handlePettyCashWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRegister) return;
    
    const amount = Number(pettyCashAmount);
    if (isNaN(amount) || amount <= 0) {
      showNotification('Ingrese un monto válido', 'error');
      return;
    }
    
    if (!pettyCashReason.trim()) {
      showNotification('Debe ingresar un motivo para el movimiento', 'error');
      return;
    }

    try {
      await addCashMovement({
        registerId: activeRegister.id,
        type: pettyCashType,
        amount,
        reason: `${pettyCashType === 'in' ? 'Aporte' : 'Retiro'} Caja Chica: ${pettyCashReason.trim()}`
      });

      showNotification(pettyCashType === 'in' ? 'Aporte de caja registrado' : 'Retiro de caja chica registrado');
      setShowPettyCashModal(false);
      setPettyCashAmount('');
      setPettyCashReason('');
      setPettyCashType('out');
    } catch (error) {
      // Error notification handled by AppContext
    }
  };

  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const matchesSearch = (p.name || '').toLowerCase().includes((searchQuery || '').toLowerCase()) || 
                            (p.sku || '').toLowerCase().includes((searchQuery || '').toLowerCase()) ||
                            (p.barcode || '').toLowerCase().includes((searchQuery || '').toLowerCase());
      const matchesCategory = !selectedCategory || p.category === selectedCategory;
      
      // Branch filtering logic:
      // 1. If a specific branch is selected in the filter, use that.
      // 2. Otherwise, if the user has a fixed branchId (cashier/admin), use that.
      // 3. If owner/master and 'all' is selected, show everything.
      
      let matchesBranch = true;
      if (selectedBranch !== 'all') {
        matchesBranch = p.branchId === selectedBranch;
      } else if (user?.branchId) {
        matchesBranch = p.branchId === user.branchId;
      }
      
      return matchesSearch && matchesCategory && matchesBranch;
    });
  }, [products, searchQuery, selectedCategory, user?.branchId, selectedBranch]);

  // Variable Price State
  const [variablePriceItem, setVariablePriceItem] = useState<Product | null>(null);
  const [customPrice, setCustomPrice] = useState('');

  const processScannedCode = (scannedSku: string) => {
    const product = products.find(p => {
      if (p.sku !== scannedSku && p.barcode !== scannedSku) return false;
      // Apply branch filtering logic
      let matchesBranch = true;
      if (selectedBranch !== 'all') {
        matchesBranch = p.branchId === selectedBranch;
      } else if (user?.branchId) {
        matchesBranch = p.branchId === user.branchId;
      }
      return matchesBranch;
    });

    if (product) {
      const stock = Number(product.stock);
      if (stock <= 0) {
        showNotification(`Sin stock: ${product.name}`, 'error');
      } else {
        addToCart(product);
        showNotification(`Producto agregado: ${product.name}`, 'success');
      }
    } else {
      showNotification(`Producto no encontrado (Código: ${scannedSku})`, 'error');
    }
  };
  const addToCart = (product: Product, quantityOrMultiplier?: number) => {
    const stock = Number(product.stock);
    if (stock <= 0) {
      showNotification(`Sin stock: ${product.name}`, 'error');
      return;
    }
    
    const qtyToAdd = quantityOrMultiplier || activeMultiplier || 1;
    
    if (product.isVariablePrice) {
      setVariablePriceItem(product);
      setCustomPrice('');
      // Multiplier applies after price confirmation
      return;
    }

    setCart(prev => {
      const existing = prev.find(item => item.productId === product.id);
      if (existing) {
        if (existing.quantity >= stock) return prev;
        const newQty = Math.min(stock, existing.quantity + qtyToAdd);
        return prev.map(item => 
          item.productId === product.id 
            ? { ...item, quantity: newQty }
            : item
        );
      }
      const newQty = Math.min(stock, qtyToAdd);
      return [...prev, { cartItemId: `${product.id}-${Date.now()}`, productId: product.id, quantity: newQty, price: Number(product.price), product }];
    });
    
    setActiveMultiplier(null);
  };

  const confirmGenericProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(genericProductPrice);
    if (isNaN(price) || price <= 0) {
      showNotification('Ingrese un precio válido', 'error');
      return;
    }

    const qtyToAdd = activeMultiplier || 1;
    const genericId = `generic-${Date.now()}`;

    // Create a dummy product representation
    const dummyProduct: Product = {
      id: genericId,
      name: genericProductName || 'Producto Múltiple',
      sku: 'GENERIC',
      price: price,
      cost: 0,
      stock: 9999, // Infinite virtual stock
      category: 'General',
    };

    setCart(prev => [
      ...prev, 
      { 
        cartItemId: `${genericId}-${Date.now()}`, 
        productId: genericId, 
        quantity: qtyToAdd, 
        price: price, 
        product: dummyProduct 
      }
    ]);

    setShowGenericProductModal(false);
    setGenericProductPrice('');
    setGenericProductName('Producto Múltiple');
    setActiveMultiplier(null);
  };

  const confirmCustomPrice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!variablePriceItem) return;

    const price = Number(customPrice);
    if (isNaN(price) || price <= 0) {
      showNotification('Ingrese un precio válido', 'error');
      return;
    }
    
    const qtyToAdd = activeMultiplier || 1;

    setCart(prev => [
      ...prev, 
      { 
        cartItemId: `${variablePriceItem.id}-${Date.now()}`, 
        productId: variablePriceItem.id, 
        quantity: Math.min(Number(variablePriceItem.stock), qtyToAdd), 
        price: price, 
        product: variablePriceItem 
      }
    ]);

    setVariablePriceItem(null);
    setCustomPrice('');
    setActiveMultiplier(null);
  };

  const requestAdminPin = (action: { type: 'remove' | 'decrease' | 'itemDiscount' | 'globalDiscount', cartItemId?: string, payload?: any }) => {
    if (user?.role === 'cashier' && adminPin) {
      setPendingAction(action as any);
      setShowPinModal(true);
      setPinInput('');
      setPinError('');
    } else {
      executeAction(action as any);
    }
  };

  const verifyPinAndExecute = () => {
    if (pinInput === adminPin) {
      if (pendingAction) {
        executeAction(pendingAction);
      }
      setShowPinModal(false);
      setPendingAction(null);
    } else {
      setPinError('PIN incorrecto');
    }
  };

  const executeAction = (action: { type: 'remove' | 'decrease' | 'itemDiscount' | 'globalDiscount', cartItemId?: string, payload?: any }) => {
    if (action.type === 'remove') {
      setCart(prev => prev.filter(item => item.cartItemId !== action.cartItemId));
    } else if (action.type === 'decrease') {
      setCart(prev => {
        const newCart = prev.map(item => {
          if (item.cartItemId === action.cartItemId) {
            return { ...item, quantity: item.quantity - 1 };
          }
          return item;
        });
        return newCart.filter(item => item.quantity > 0);
      });
    } else if (action.type === 'itemDiscount') {
      setCart(prev => prev.map(item => {
        if (item.cartItemId === action.cartItemId) {
          return { ...item, discount: action.payload.amount, discountType: action.payload.type };
        }
        return item;
      }));
      setShowItemDiscountModal(null);
    } else if (action.type === 'globalDiscount') {
      updateActiveTab({ 
        globalDiscount: action.payload.amount, 
        globalDiscountType: action.payload.type 
      });
      setShowGlobalDiscountModal(false);
    }
  };

  const applyItemDiscount = (cartItemId: string, amount: number, type: 'percentage' | 'fixed') => {
    requestAdminPin({ type: 'itemDiscount', cartItemId, payload: { amount, type } });
  };

  const applyGlobalDiscount = (amount: number, type: 'percentage' | 'fixed') => {
    requestAdminPin({ type: 'globalDiscount', payload: { amount, type } });
  };

  const updateQuantity = (cartItemId: string, delta: number) => {
    if (delta < 0) {
      requestAdminPin({ type: 'decrease', cartItemId });
    } else {
      setCart(prev => prev.map(item => {
        if (item.cartItemId === cartItemId) {
          const stock = Number(item.product.stock);
          const newQuantity = Math.max(1, Math.min(stock, item.quantity + delta));
          return { ...item, quantity: newQuantity };
        }
        return item;
      }));
    }
  };

  const removeFromCart = (cartItemId: string) => {
    requestAdminPin({ type: 'remove', cartItemId });
  };

  useEffect(() => {
    updateQuantityRef.current = updateQuantity;
    removeFromCartRef.current = removeFromCart;
  }, [updateQuantity, removeFromCart]);

  // --- DISCOUNTS STATE ---
  const [showItemDiscountModal, setShowItemDiscountModal] = useState<{ cartItemId: string, productName: string } | null>(null);
  const [showGlobalDiscountModal, setShowGlobalDiscountModal] = useState(false);
  const [discountInputType, setDiscountInputType] = useState<'fixed' | 'percentage'>('percentage');
  const [discountInputValue, setDiscountInputValue] = useState('');

  const subtotal = Math.round(cart.reduce((sum, item) => sum + (item.price * item.quantity), 0));
  
  const totalItemDiscounts = Math.round(cart.reduce((sum, item) => {
    if (!item.discount) return sum;
    if (item.discountType === 'fixed') return sum + item.discount;
    return sum + ((item.price * item.quantity) * (item.discount / 100));
  }, 0));

  const cartTotalAfterItemDiscounts = subtotal - totalItemDiscounts;

  const globalDiscountAmount = useMemo(() => {
    if (!activeTab.globalDiscount) return 0;
    if (activeTab.globalDiscountType === 'fixed') return activeTab.globalDiscount;
    return Math.round(cartTotalAfterItemDiscounts * (activeTab.globalDiscount / 100));
  }, [activeTab.globalDiscount, activeTab.globalDiscountType, cartTotalAfterItemDiscounts]);

  const total = Math.round(Math.max(0, cartTotalAfterItemDiscounts - globalDiscountAmount));
  const totalSaved = totalItemDiscounts + globalDiscountAmount;

  const neto = Math.round(total / 1.19);
  const tax = total - neto; // 19% tax included in total

  const handleMultiPaymentChange = (index: number, field: keyof MultiPaymentDetail, value: any) => {
    const newPayments = [...multiPayments];
    newPayments[index] = { ...newPayments[index], [field]: value };
    setMultiPayments(newPayments);
  };

  const addMultiPayment = () => {
    setMultiPayments([...multiPayments, { method: 'cash', amount: 0 }]);
  };

  const removeMultiPayment = (index: number) => {
    setMultiPayments(multiPayments.filter((_, i) => i !== index));
  };

  const multiPaymentTotal = multiPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const roundChilean = (amount: number) => {
    const rounded = Math.round(amount);
    const lastDigit = rounded % 10;
    if (lastDigit >= 1 && lastDigit <= 5) {
      return Math.floor(rounded / 10) * 10;
    } else if (lastDigit >= 6 && lastDigit <= 9) {
      return Math.ceil(rounded / 10) * 10;
    }
    return rounded;
  };

  const finalTotal = paymentMethod === 'cash' ? roundChilean(total) : total;

  const handleCheckout = async () => {
    if (cart.length === 0) return;
    
    if (!activeRegister) {
      showNotification('Debe abrir la caja antes de realizar una venta.', 'error');
      setShowRegisterModal(true);
      return;
    }
    
    if (paymentMethod === 'fiado' && !customerId) {
      showNotification('Por favor seleccione un cliente para el fiado.', 'error');
      return;
    }

    if (paymentMethod === 'cash') {
      const received = Number(cashReceived);
      if (isNaN(received) || received < finalTotal) {
        showNotification(`El monto recibido ($${received}) es menor al total ($${finalTotal}).`, 'error');
        return;
      }
    }

    if (paymentMethod === 'multipago') {
      const totalNonCash = multiPayments.filter(p => p.method !== 'cash').reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
      
      if (totalNonCash > total) {
        showNotification(`El pago con tarjeta/transferencia ($${totalNonCash.toFixed(0)}) no puede superar el total de la venta ($${total.toFixed(0)}).`, 'error');
        return;
      }

      if (multiPaymentTotal < total) {
        showNotification(`Falta por pagar $${(total - multiPaymentTotal).toFixed(0)}.`, 'error');
        return;
      }
    }

    if (isSubmitting) return;

    try {
      setIsSubmitting(true);
      const saleData = {
        items: cart.map(({ productId, quantity, price, product, discount, discountType }) => ({ 
          productId: String(productId), 
          name: String(product.name || 'Producto').substring(0, 99), 
          quantity: Number(quantity), 
          price: Number(price),
          ...(discount ? { discount: discount } : {}),
          ...(discountType ? { discountType: discountType } : {})
        })),
        total: Number(finalTotal),
        subtotal: Number(subtotal),
        totalDiscount: Number(totalSaved),
        ...(activeTab.globalDiscountType ? { globalDiscountType: activeTab.globalDiscountType } : {}),
        paymentMethod,
        ...(paymentMethod === 'fiado' ? { 
          customerId: customerId,
          customerName: customers.find(c => c.id === customerId)?.name || 'Cliente Desconocido'
        } : {}),
        ...(paymentMethod === 'multipago' ? { 
          multiPayments: (() => {
            let remainingVuelto = multiPaymentTotal > total ? multiPaymentTotal - total : 0;
            return multiPayments.map(p => {
              let amt = Number(p.amount);
              if (p.method === 'cash' && remainingVuelto > 0) {
                if (amt >= remainingVuelto) {
                  amt -= remainingVuelto;
                  remainingVuelto = 0;
                } else {
                  remainingVuelto -= amt;
                  amt = 0;
                }
              }
              return { ...p, amount: amt };
            }).filter(p => p.amount > 0);
          })()
        } : {}),
        cashierId: user?.id || 'unknown',
        cashierName: user?.name || 'Cajero',
        companyId: user?.companyId || '',
        branchId: activeRegister?.branchId || terminal?.branchId || user?.branchId || '',
        registerId: activeRegister?.id,
        receivedAmount: paymentMethod === 'cash' ? Number(cashReceived) : Number(finalTotal),
        changeAmount: paymentMethod === 'cash' ? Number(cashReceived) - finalTotal : 0
      };

      await addSale(saleData as any);
      
      const newSaleForReceipt = { 
        ...saleData, 
        id: 'TEMP-' + Math.random().toString(36).substr(2, 9),
        date: new Date().toISOString() 
      } as unknown as Sale;
      
      setLastSaleForReceipt(newSaleForReceipt);
      
      setCart(() => []);
      setCustomerName('');
      setCustomerId('');
      setCashReceived('');
      setMultiPayments([{ method: 'cash', amount: 0 }, { method: 'card', amount: 0 }]);
      setPaymentMethod('card');
      updateActiveTab({ globalDiscount: 0, globalDiscountType: undefined });
      
      // If there are multiple tabs, close the current one after checkout
      if (tabs.length > 1) {
        const newTabs = tabs.filter(t => t.id !== activeTabId);
        setTabs(newTabs);
        setActiveTabId(newTabs[newTabs.length - 1].id);
      }

      setShowSuccessModal(true);
      showNotification('¡Venta completada con éxito!');
    } catch (error) {
      console.error("Error during checkout:", error);
      // Notification is handled by AppContext
    } finally {
      setIsSubmitting(false);
    }
  };

  if (terminalError) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center bg-surface">
        <AlertCircle size={64} className="text-error mb-4" />
        <h2 className="text-2xl font-bold mb-2 text-on-surface">Acceso Denegado</h2>
        <p className="text-on-surface-variant max-w-md">{terminalError}</p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-4">
      <div className="flex justify-between items-center shrink-0">
        <h1 className="text-2xl font-headline font-bold text-on-surface hidden sm:block">
          {terminal?.name || 'Venta de Productos'}
        </h1>
        <div className="flex-1 sm:flex-none flex justify-end gap-2">
          {activeRegister && (
            <button
              onClick={() => setShowPettyCashModal(true)}
              className="bg-surface-container-high text-on-surface px-4 py-2.5 rounded-xl font-bold hover:bg-surface-container-highest transition-all shadow-md flex items-center gap-2 border border-outline-variant"
            >
              <Banknote size={20} className="text-primary" />
              Movimiento de Caja
            </button>
          )}
          {activeRegister ? (
            <button
              onClick={() => {
                setRegisterAction('close');
                setShowRegisterModal(true);
              }}
              className="bg-error text-on-error px-6 py-2.5 rounded-xl font-bold hover:bg-error/90 transition-all shadow-lg hover:scale-105 active:scale-95 flex items-center gap-2"
            >
              <div className="w-2 h-2 rounded-full bg-white animate-pulse" />
              Cerrar Caja
            </button>
          ) : (
            <button
              onClick={async () => {
                if (!terminal) {
                  showNotification('Este equipo no pudo ser inicializado.', 'error');
                  return;
                }
                if (!terminal.branchId) {
                  if (branches.length === 1) {
                    try {
                      await updateDoc(doc(db, 'terminals', terminal.id), { branchId: branches[0].id });
                      showNotification('Sucursal asignada automáticamente. Abriendo caja...', 'info');
                    } catch (error) {
                      console.error('Error al asignar sucursal', error);
                      showNotification('Error al asignar sucursal.', 'error');
                      return;
                    }
                  } else {
                    setShowBranchAssignModal(true);
                    return;
                  }
                }
                setRegisterAction('open');
                setShowRegisterModal(true);
              }}
              className="bg-primary text-on-primary px-6 py-2.5 rounded-xl font-bold hover:bg-primary/90 transition-all shadow-lg hover:scale-105 active:scale-95 flex items-center gap-2"
            >
              <Plus size={20} />
              Abrir Caja
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col md:flex-row flex-1 min-h-0 gap-4 relative overflow-y-auto md:overflow-hidden pb-20 md:pb-0">
        {/* Products Section */}
      <div className="flex-1 flex flex-col bg-surface-container-lowest rounded-2xl border border-outline-variant overflow-hidden shadow-sm min-h-[400px] md:min-h-0">
        {/* Tab Bar */}
        <div className="flex items-center bg-surface-container-low border-b border-outline-variant overflow-x-auto no-scrollbar">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              onClick={() => setActiveTabId(tab.id)}
              className={`flex items-center gap-2 px-6 py-3 cursor-pointer border-r border-outline-variant transition-all min-w-[140px] relative ${
                activeTabId === tab.id 
                  ? 'bg-surface-container-lowest text-primary font-bold' 
                  : 'text-on-surface-variant hover:bg-surface-container'
              }`}
            >
              <ShoppingCart size={16} className={activeTabId === tab.id ? 'text-primary' : 'text-on-surface-variant'} />
              <span className="text-sm truncate">{tab.name}</span>
              {tab.cart.length > 0 && (
                <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] text-on-primary font-bold">
                  {tab.cart.length}
                </span>
              )}
              <button
                onClick={(e) => handleCloseTab(tab.id, e)}
                className="ml-2 p-1 hover:bg-surface-container-high rounded-md transition-colors"
              >
                <X size={14} />
              </button>
            </div>
          ))}
          <button
            onClick={addNewTab}
            className="p-3 text-primary hover:bg-surface-container transition-colors border-r border-outline-variant"
            title="Nueva Venta"
          >
            <Plus size={20} />
          </button>
        </div>

        <div className="p-4 border-b border-outline-variant space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 flex items-center">
              <Search className="absolute left-3 text-on-surface-variant" size={20} />
              <input
                id="posSearchInput"
                type="text"
                placeholder="Buscar productos por nombre o código..."
                className="w-full pl-10 pr-4 py-3 bg-surface-container-low border-none rounded-xl focus:ring-2 focus:ring-primary outline-none"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {activeMultiplier && (
                <div className="absolute right-3 bg-tertiary text-on-tertiary px-3 py-1 rounded-md font-bold text-sm shadow-sm flex items-center gap-1 animate-pulse">
                  <span>x{activeMultiplier}</span>
                  <button onClick={() => setActiveMultiplier(null)} className="ml-1 opacity-70 hover:opacity-100"><X size={14} /></button>
                </div>
              )}
              <button 
                onClick={() => setShowScanner(true)}
                className={`absolute ${activeMultiplier ? 'right-24' : 'right-3'} p-2 bg-primary text-on-primary rounded-lg hover:bg-primary-hover transition-colors shadow-sm`}
                title="Escanear con Cámara"
              >
                <Camera size={20} />
              </button>
            </div>
            
            {(user?.role === 'owner' || user?.role === 'master') && (
              <div className="flex items-center gap-2 bg-surface-container-low px-4 py-2 rounded-xl border border-outline-variant shadow-sm">
                <MapPin size={18} className="text-on-surface-variant" />
                <select
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  className="bg-transparent outline-none text-sm font-medium min-w-[150px] [&>option]:bg-surface-container-lowest [&>option]:text-on-surface"
                >
                  <option value="all">Todas las Sucursales</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Category Filters */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              onClick={() => setSelectedCategory(null)}
              className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all border ${
                selectedCategory === null
                  ? 'bg-primary text-on-primary border-primary shadow-md'
                  : 'bg-surface-container-low text-on-surface-variant border-outline-variant hover:border-primary'
              }`}
            >
              Todos
            </button>
            {categories.map(cat => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.name)}
                className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all border ${
                  selectedCategory === cat.name
                    ? 'text-white border-transparent shadow-md'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant hover:border-primary'
                }`}
                style={selectedCategory === cat.name ? { backgroundColor: cat.color } : {}}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
        
        <div className="flex-1 overflow-auto p-4">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredProducts.map(product => (
              <button
                key={product.id}
                onClick={() => addToCart(product)}
                disabled={product.stock <= 0}
                className={`text-left p-4 rounded-xl border transition-all ${
                  product.stock <= 0 
                    ? 'opacity-50 cursor-not-allowed border-outline-variant bg-surface-container' 
                    : 'border-outline-variant bg-surface-container-lowest hover:border-primary hover:shadow-md'
                }`}
              >
                {(() => {
                  const cat = categories.find(c => c.name === product.category);
                  return (
                    <div 
                      className="text-[10px] font-bold uppercase tracking-wider mb-1 px-2 py-0.5 rounded-md inline-block"
                      style={cat ? { backgroundColor: cat.color + '20', color: cat.color } : { color: 'var(--md-sys-color-primary)' }}
                    >
                      {product.category}
                    </div>
                  );
                })()}
                <h4 className="font-semibold text-on-surface mb-1 truncate">{product.name}</h4>
                <div className="flex justify-between items-end mt-4">
                  <span className="font-bold text-lg">${product.price.toFixed(0)}</span>
                  <span className={`text-xs font-medium ${product.stock <= 5 ? 'text-error' : 'text-on-surface-variant'}`}>
                    {product.stock} en stock
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Cart Section */}
      <div className="w-full md:w-80 lg:w-96 bg-surface-container-lowest rounded-2xl border border-outline-variant flex flex-col shadow-sm shrink-0 overflow-hidden">
        <div className="p-4 border-b border-outline-variant bg-surface-container-low flex justify-between items-center shrink-0">
          <h3 className="font-headline font-semibold text-lg flex items-center gap-2">
            Orden Actual
            {cart.length > 0 && (
              <button 
                onClick={() => setShowGlobalDiscountModal(true)}
                className="p-1 hover:bg-surface-container rounded-md text-on-surface-variant transition-colors"
                title="Mostrar Opciones de Ticket (Añadir Descuento)"
              >
                <MoreVertical size={18} />
              </button>
            )}
          </h3>
          <div className="text-xs font-medium text-on-surface-variant bg-surface-container-high px-2 py-1 rounded-md">
            {activeTab.name}
          </div>
        </div>
        
        <div className="flex-1 overflow-y-auto p-4 space-y-4 relative">
          {activeTab.globalDiscount ? (
            <div className="sticky top-0 z-10 bg-tertiary-container text-on-tertiary-container px-3 py-2 rounded-lg text-xs font-bold shadow-sm flex justify-between items-center mb-2">
              <span>Descuento Global Aplicado:</span>
              <div className="flex items-center gap-2">
                <span>{activeTab.globalDiscountType === 'percentage' ? `${activeTab.globalDiscount}%` : `-$${activeTab.globalDiscount.toLocaleString()}`}</span>
                <button onClick={() => updateActiveTab({ globalDiscount: 0, globalDiscountType: undefined })} className="opacity-70 hover:opacity-100">
                  <X size={14} />
                </button>
              </div>
            </div>
          ) : null}

          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-on-surface-variant">
              <ShoppingCart size={48} className="mb-4 opacity-20" />
              <p>El carrito está vacío</p>
            </div>
          ) : (
            cart.map((item, index) => {
              const itemTotal = item.price * item.quantity;
              let itemDiscountAmount = 0;
              if (item.discount) {
                itemDiscountAmount = Math.round(item.discountType === 'fixed' ? item.discount : itemTotal * (item.discount / 100));
              }

              return (
              <div 
                key={item.cartItemId} 
                onClick={() => setSelectedCartIndex(index)}
                className={`flex items-center gap-3 p-3 rounded-xl transition-all border cursor-pointer ${
                  index === selectedCartIndex 
                    ? 'bg-primary/10 border-primary shadow-sm ring-1 ring-primary ring-offset-1 ring-offset-surface-container-lowest' 
                    : 'bg-surface-container-low border-transparent hover:border-outline-variant'
                }`}
              >
                <div className="flex-1 min-w-0">
                  <h5 className="font-medium text-sm truncate">{item.product.name}</h5>
                  <div className="flex items-center gap-2">
                    {item.discount ? (
                      <>
                        <p className="text-on-surface-variant line-through text-xs">${itemTotal.toFixed(0)}</p>
                        <p className="text-primary font-bold text-sm">${(itemTotal - itemDiscountAmount).toFixed(0)}</p>
                      </>
                    ) : (
                      <p className="text-primary font-semibold">${itemTotal.toFixed(0)}</p>
                    )}
                    <button 
                      onClick={() => {
                        setShowItemDiscountModal({ cartItemId: item.cartItemId, productName: item.product.name });
                        setDiscountInputType(item.discountType || 'percentage');
                        setDiscountInputValue(item.discount ? String(item.discount) : '');
                      }}
                      className="p-1 hover:bg-surface-container rounded-md text-tertiary transition-colors"
                      title="Aplicar descuento a este producto"
                    >
                      <Tag size={14} />
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2 bg-surface-container-lowest rounded-lg border border-outline-variant p-1">
                  <button onClick={() => updateQuantity(item.cartItemId, -1)} className="p-1 hover:bg-surface-container rounded-md">
                    <Minus size={14} />
                  </button>
                  <span className="w-6 text-center text-sm font-medium">{item.quantity}</span>
                  <button onClick={() => updateQuantity(item.cartItemId, 1)} className="p-1 hover:bg-surface-container rounded-md">
                    <Plus size={14} />
                  </button>
                </div>
                <button 
                  onClick={() => removeFromCart(item.cartItemId)}
                  className="p-2 text-error hover:bg-error-container rounded-lg transition-colors"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )})
          )}
        </div>

        <div className="p-4 border-t border-outline-variant bg-surface-container-low rounded-b-2xl shrink-0">
          <div className="space-y-2 mb-4">
            <div className="flex justify-between text-sm text-on-surface-variant">
              <span>Monto Neto</span>
              <span>${neto.toLocaleString()}</span>
            </div>
            {totalSaved > 0 && (
              <div className="flex justify-between text-sm text-tertiary font-medium">
                <span>Descuentos Aplicados</span>
                <span>-${totalSaved.toLocaleString()}</span>
              </div>
            )}
            <div className="flex justify-between text-sm text-on-surface-variant">
              <span>IVA (19%)</span>
              <span>${tax.toLocaleString()}</span>
            </div>
            {paymentMethod === 'cash' && total !== finalTotal && (
              <div className="flex justify-between text-xs text-orange-600 font-medium">
                <span>Redondeo (Ley Chile)</span>
                <span>${(finalTotal - total).toLocaleString()}</span>
              </div>
            )}
            <div className="flex justify-between text-xl font-bold pt-2 border-t border-outline-variant">
              <span>Total</span>
              <span>${finalTotal.toLocaleString()}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 mb-4">
            {[
              { id: 'cash', icon: Banknote, label: 'Efectivo' },
              { id: 'card', icon: CreditCard, label: 'Tarjeta' },
              { id: 'transfer', icon: ArrowRight, label: 'Transf.' },
              { id: 'fiado', icon: User, label: 'Fiado' },
              { id: 'multipago', icon: ListPlus, label: 'Múltiple' },
            ].map(method => (
              <button
                key={method.id}
                onClick={() => setPaymentMethod(method.id as PaymentMethod)}
                className={`flex flex-col items-center justify-center gap-1 p-2 rounded-xl border text-xs font-medium transition-colors ${
                  paymentMethod === method.id
                    ? 'bg-primary-container border-primary text-on-primary-container'
                    : 'bg-surface-container-lowest border-outline-variant text-on-surface-variant hover:border-primary'
                }`}
              >
                <method.icon size={18} />
                <span className="truncate w-full text-center">{method.label}</span>
              </button>
            ))}
          </div>

          {paymentMethod === 'fiado' && (
            <div className="mb-4 space-y-2">
              <label className="block text-sm font-medium text-on-surface-variant">Seleccionar Cliente</label>
              <select
                id="customerSelector"
                value={customerId || ''}
                onChange={(e) => {
                  const selectedId = e.target.value;
                  setCustomerId(selectedId);
                  const customer = customers.find(c => c.id === selectedId);
                  if (customer) setCustomerName(customer.name);
                }}
                className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none text-sm"
              >
                <option value="">-- Seleccionar Cliente --</option>
                {customers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.rut ? `(${c.rut})` : ''} - { (c.currentBalance || 0) > 0 ? `Deuda: $${c.currentBalance.toLocaleString()}` : (c.currentBalance || 0) < 0 ? `Saldo a favor: $${Math.abs(c.currentBalance).toLocaleString()}` : 'Al día' }
                  </option>
                ))}
              </select>
              {customerId && (() => {
                const customer = customers.find(c => c.id === customerId);
                if (customer && customer.creditLimit !== undefined && customer.creditLimit !== null && (customer.currentBalance || 0) + finalTotal > customer.creditLimit) {
                  return (
                    <div className="flex items-center gap-2 text-error text-[10px] font-bold mt-1">
                      <AlertCircle size={12} />
                      ¡Supera límite de crédito! ({customer.creditLimit === 0 ? 'Sin crédito permitido' : `$${customer.creditLimit.toLocaleString()}`})
                    </div>
                  );
                }
                return null;
              })()}
            </div>
          )}

          {paymentMethod === 'cash' && (
            <div className="mb-4 p-4 bg-surface-container-low rounded-xl border border-outline-variant">
              <label className="block text-sm font-medium mb-1">Monto recibido</label>
              <input
                id="cashReceivedInput"
                type="number"
                min={finalTotal}
                step="0.01"
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                placeholder="0.00"
              />
              {Number(cashReceived) >= finalTotal && (
                <div className="mt-2 text-lg font-bold text-primary">
                  Vuelto: ${(Number(cashReceived) - finalTotal).toFixed(0)}
                </div>
              )}
            </div>
          )}

          {paymentMethod === 'multipago' && (
            <div className="mb-4 space-y-2 max-h-40 overflow-y-auto">
              {multiPayments.map((payment, index) => (
                <div key={index} className="flex gap-2 items-center">
                  <select
                    value={payment.method}
                    onChange={(e) => handleMultiPaymentChange(index, 'method', e.target.value)}
                    className="flex-1 px-2 py-1.5 bg-surface-container-lowest border border-outline rounded-lg text-sm"
                  >
                    <option value="cash">Efectivo</option>
                    <option value="card">Tarjeta</option>
                    <option value="transfer">Transferencia</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={payment.amount || ''}
                    onChange={(e) => handleMultiPaymentChange(index, 'amount', e.target.value)}
                    placeholder="Monto"
                    className="w-24 px-2 py-1.5 bg-surface-container-lowest border border-outline rounded-lg text-sm"
                  />
                  {multiPayments.length > 1 && (
                    <button onClick={() => removeMultiPayment(index)} className="p-1 text-error hover:bg-error-container rounded">
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
              <div className="flex flex-col items-end mt-2">
                <div className="flex justify-between w-full items-center">
                  <button onClick={addMultiPayment} className="text-xs text-primary font-medium hover:underline">
                    + Agregar método
                  </button>
                  <span className={`text-xs font-medium ${multiPaymentTotal < total ? 'text-error' : 'text-on-surface'}`}>
                    Ingresado: ${multiPaymentTotal.toFixed(0)}
                  </span>
                </div>
                {multiPaymentTotal < total && (
                  <span className="text-xs font-bold text-error mt-1">
                    Falta: ${(total - multiPaymentTotal).toFixed(0)}
                  </span>
                )}
                {multiPaymentTotal > total && (() => {
                  const totalNonCash = multiPayments.filter(p => p.method !== 'cash').reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
                  if (totalNonCash > total) {
                    return <span className="text-xs font-bold text-error mt-1">Error: Tarjeta/Transf. excede el total</span>;
                  }
                  return <span className="text-xs font-bold text-primary mt-1">Vuelto: ${(multiPaymentTotal - total).toFixed(0)}</span>;
                })()}
              </div>
            </div>
          )}

          <button
            id="checkoutButton"
            onClick={handleCheckout}
            disabled={cart.length === 0 || isSubmitting}
            className="w-full py-4 bg-primary text-on-primary rounded-xl font-bold text-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <>
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                Procesando...
              </>
            ) : (
              `Cobrar $${finalTotal.toLocaleString('es-CL')}`
            )}
          </button>
        </div>
      </div>

      <Modal
        isOpen={showSuccessModal}
        onClose={() => {
          setShowSuccessModal(false);
          setLastSaleForReceipt(null);
        }}
        maxWidth="max-w-md"
      >
        <div className="text-center py-4">
          <div className="w-20 h-20 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4 animate-in zoom-in-50 duration-300">
            <CheckCircle2 size={48} />
          </div>
          <h2 className="text-2xl font-bold text-on-surface mb-2 tracking-tight">¡Venta Exitosa!</h2>
          <p className="text-on-surface-variant mb-8">El pago ha sido procesado correctamente.</p>
          
          <div className="space-y-3">
            <button
              onClick={async () => {
                if (lastSaleForReceipt) {
                  const branch = branches.find(b => b.id === lastSaleForReceipt.branchId);
                  const pdf = await generateReceiptPDF(lastSaleForReceipt, currentCompany, branch);
                  pdf.save(`comprobante_${lastSaleForReceipt.id?.slice(-6) || 'venta'}.pdf`);
                }
              }}
              className="w-full py-3.5 bg-primary text-on-primary rounded-xl font-bold flex items-center justify-center gap-3 hover:bg-primary/90 transition-all shadow-md active:scale-95"
            >
              <FileText size={20} />
              Descargar Comprobante PDF
            </button>
            
            <button
              onClick={() => {
                setShowSuccessModal(false);
                setLastSaleForReceipt(null);
              }}
              className="w-full py-3.5 bg-surface-container-high text-on-surface rounded-xl font-bold flex items-center justify-center gap-3 hover:bg-surface-container transition-all"
            >
              <ArrowRight size={20} />
              Continuar a Nueva Venta
            </button>
          </div>

          <div className="mt-8 pt-6 border-t border-outline-variant grid grid-cols-2 gap-4">
            <button className="flex flex-col items-center gap-1.5 p-3 rounded-xl hover:bg-surface-container transition-colors opacity-50 cursor-not-allowed">
              <Printer size={20} className="text-on-surface-variant" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">Imp. Térmica</span>
            </button>
            <button className="flex flex-col items-center gap-1.5 p-3 rounded-xl hover:bg-surface-container transition-colors opacity-50 cursor-not-allowed">
              <Share2 size={20} className="text-on-surface-variant" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">WhatsApp</span>
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showRegisterModal}
        onClose={() => setShowRegisterModal(false)}
        title={registerAction === 'open' ? 'Apertura de Caja' : 'Cierre de Caja'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleRegisterSubmit} className="space-y-6">
          {registerAction === 'open' ? (
            <div className="space-y-6">
              {lastRegister && (
                <div className="bg-surface-container-low p-4 rounded-xl border border-outline-variant">
                  <h4 className="text-sm font-bold flex items-center gap-2 mb-3">
                    <Info size={16} className="text-primary" />
                    Resumen del Turno Anterior
                  </h4>
                  <div className="grid grid-cols-2 gap-y-2 text-sm">
                    <span className="text-on-surface-variant">Cajero:</span>
                    <span className="font-medium text-right">{getCashierName(lastRegister.cashierId)}</span>
                    <span className="text-on-surface-variant">Cerrado el:</span>
                    <span className="font-medium text-right">
                      {format(new Date(lastRegister.closedAt!), 'dd/MM/yy HH:mm', { locale: es })}
                    </span>
                    <span className="text-on-surface-variant">Monto Final:</span>
                    <span className="font-bold text-right text-primary">${lastRegister.actualAmount?.toLocaleString()}</span>
                    {Math.abs(lastRegister.difference || 0) > 0 && (
                      <>
                        <span className="text-on-surface-variant">Diferencia:</span>
                        <span className={`font-bold text-right ${lastRegister.difference! < 0 ? 'text-error' : 'text-green-600'}`}>
                          ${lastRegister.difference?.toLocaleString()}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <label className="block text-sm font-bold">Monto Inicial (Efectivo para vuelto)</label>
                <div className="bg-surface-container-low p-4 rounded-xl space-y-3">
                  {['20000', '10000', '5000', '2000', '1000'].map(bill => (
                    <div key={bill} className="flex items-center justify-between">
                      <span className="text-sm font-medium w-20">${bill}</span>
                      <input
                        type="number"
                        min="0"
                        value={bills[bill as keyof typeof bills] || ''}
                        onChange={(e) => setBills({ ...bills, [bill]: parseInt(e.target.value) || 0 })}
                        className="w-24 px-3 py-1.5 bg-surface-container-lowest border border-outline rounded-lg focus:ring-2 focus:ring-primary outline-none"
                        placeholder="0"
                      />
                      <span className="text-sm text-on-surface-variant w-24 text-right">
                        ${(Number(bill) * (bills[bill as keyof typeof bills] || 0)).toLocaleString()}
                      </span>
                    </div>
                  ))}
                  <div className="pt-3 border-t border-outline-variant flex justify-between items-center">
                    <span className="font-bold">Total Contado:</span>
                    <span className="text-xl font-bold text-primary">${calculatedInitialAmount.toLocaleString()}</span>
                  </div>
                </div>

                {isAmountDifferent && (
                  <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                    <div className="flex items-center gap-2 text-error text-sm font-medium">
                      <AlertCircle size={16} />
                      El monto difiere del sugerido (${suggestedInitialAmount.toLocaleString()})
                    </div>
                    <textarea
                      placeholder="Motivo obligatorio de la diferencia..."
                      value={openingObservation}
                      onChange={(e) => setOpeningObservation(e.target.value)}
                      className="w-full px-4 py-2 bg-surface-container-low border border-error rounded-xl focus:ring-2 focus:ring-error outline-none text-sm min-h-[80px]"
                      required
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {closingSummary && (
                <div className="bg-surface-container-low p-4 rounded-xl border border-outline-variant space-y-4">
                  <h4 className="text-sm font-bold flex items-center gap-2">
                    <Info size={16} className="text-primary" />
                    Resumen de Ventas del Turno
                  </h4>
                  <div className="grid grid-cols-2 gap-y-2 text-sm">
                    <span className="text-on-surface-variant">Efectivo:</span>
                    <span className="font-medium text-right">${closingSummary.cash.toLocaleString()}</span>
                    <span className="text-on-surface-variant">Tarjeta:</span>
                    <span className="font-medium text-right">${closingSummary.card.toLocaleString()}</span>
                    <span className="text-on-surface-variant">Transferencia:</span>
                    <span className="font-medium text-right">${closingSummary.transfer.toLocaleString()}</span>
                    <div className="col-span-2 border-t border-outline-variant my-1" />
                    <span className="font-bold">Total Ventas:</span>
                    <span className="font-bold text-right">${closingSummary.total.toLocaleString()}</span>
                  </div>
                  
                  <div className="pt-3 border-t border-outline-variant">
                    <div className="flex justify-between items-center bg-primary/10 p-3 rounded-lg">
                      <span className="font-bold text-primary">Efectivo Esperado:</span>
                      <span className="text-lg font-bold text-primary">${closingSummary.expectedCash.toLocaleString()}</span>
                    </div>
                    <p className="text-[10px] text-on-surface-variant mt-1 px-1">
                      (Inicial + Efectivo + Entradas - Salidas)
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-bold mb-2">Dinero Contado Real en Caja</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={finalAmount}
                    onChange={(e) => setFinalAmount(e.target.value)}
                    className="w-full px-4 py-3 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none text-xl font-bold text-center"
                    placeholder="0"
                    required
                  />
                </div>

                {Math.abs(closingDifference) > 0.01 && (
                  <div className="space-y-4 p-4 bg-error-container/10 border border-error rounded-xl animate-in fade-in slide-in-from-top-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-bold text-error">Diferencia Detectada:</span>
                      <span className={`text-lg font-bold ${closingDifference < 0 ? 'text-error' : 'text-green-600'}`}>
                        ${closingDifference.toLocaleString()}
                      </span>
                    </div>
                    
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-on-surface-variant mb-1 uppercase tracking-wider">Motivo de la Diferencia</label>
                        <select
                          value={differenceReason}
                          onChange={(e) => setDifferenceReason(e.target.value as any)}
                          className="w-full px-3 py-2 bg-surface-container-lowest border border-outline rounded-lg text-sm"
                        >
                          <option value="change_error">Error de vuelto</option>
                          <option value="unregistered_sale">Venta no registrada</option>
                          <option value="theft_loss">Robo/pérdida</option>
                          <option value="other">Otro</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-on-surface-variant mb-1 uppercase tracking-wider">Observación Obligatoria</label>
                        <textarea
                          placeholder="Explique detalladamente la diferencia..."
                          value={differenceObservation}
                          onChange={(e) => setDifferenceObservation(e.target.value)}
                          className="w-full px-3 py-2 bg-surface-container-lowest border border-outline rounded-lg text-sm min-h-[80px]"
                          required
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={() => setShowRegisterModal(false)}
              className="flex-1 px-4 py-3 border border-outline rounded-xl font-bold hover:bg-surface-container-low transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-3 bg-primary text-on-primary rounded-xl font-bold hover:bg-primary/90 transition-all shadow-md active:scale-95"
            >
              {registerAction === 'open' ? 'Confirmar Apertura' : 'Confirmar Cierre'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={showPinModal}
        onClose={() => {
          setShowPinModal(false);
          setPendingAction(null);
        }}
        title="Autorización Requerida"
        maxWidth="max-w-sm"
      >
        <p className="text-on-surface-variant text-sm mb-4">
          Ingrese el PIN de administrador para eliminar o reducir productos del carrito.
        </p>
        
        {pinError && (
          <div className="mb-4 p-3 bg-error-container/20 text-error rounded-xl text-sm border border-error-container">
            {pinError}
          </div>
        )}

        <input
          type="password"
          value={pinInput}
          onChange={(e) => setPinInput(e.target.value)}
          placeholder="PIN de administrador"
          className="w-full px-4 py-3 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none mb-6 text-center text-xl tracking-widest"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === 'Enter') verifyPinAndExecute();
          }}
        />

        <div className="flex gap-3">
          <button
            onClick={() => {
              setShowPinModal(false);
              setPendingAction(null);
            }}
            className="flex-1 py-2.5 bg-surface-container-low text-on-surface rounded-xl font-medium hover:bg-surface-container transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={verifyPinAndExecute}
            className="flex-1 py-2.5 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors"
          >
            Autorizar
          </button>
        </div>
      </Modal>

      <Modal
        isOpen={!!variablePriceItem}
        onClose={() => {
          setVariablePriceItem(null);
          setCustomPrice('');
        }}
        title="Ingresar Precio"
      >
        <form onSubmit={confirmCustomPrice} className="space-y-4">
          <div className="text-center mb-6">
            <h3 className="text-lg font-medium text-on-surface">{variablePriceItem?.name}</h3>
            <p className="text-sm text-on-surface-variant">Ingrese el monto a cobrar por este producto</p>
          </div>
          
          <div>
            <label className="block text-sm font-medium mb-1">Monto ($)</label>
            <input
              type="number"
              required
              min="1"
              step="1"
              autoFocus
              value={customPrice}
              onChange={e => setCustomPrice(e.target.value)}
              className="w-full px-4 py-3 text-2xl font-bold text-center bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
              placeholder="0"
            />
          </div>

          <div className="pt-4 flex gap-3">
            <button
              type="button"
              onClick={() => {
                setVariablePriceItem(null);
                setCustomPrice('');
              }}
              className="flex-1 py-3 bg-surface-container-low text-on-surface rounded-xl font-medium hover:bg-surface-container transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 py-3 bg-primary text-on-primary rounded-xl font-bold hover:bg-primary/90 transition-colors"
            >
              Agregar a la Orden
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={showPettyCashModal}
        onClose={() => {
          setShowPettyCashModal(false);
          setPettyCashAmount('');
          setPettyCashReason('');
          setPettyCashType('out');
        }}
        title="Movimiento de Caja Chica"
      >
        <form onSubmit={handlePettyCashWithdrawal} className="space-y-4">
          <div className="flex p-1 bg-surface-container rounded-xl mb-4">
            <button
              type="button"
              onClick={() => setPettyCashType('out')}
              className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${
                pettyCashType === 'out' 
                  ? 'bg-error text-on-error shadow-md' 
                  : 'text-on-surface-variant hover:bg-surface-container-high'
              }`}
            >
              Retiro (Egreso)
            </button>
            <button
              type="button"
              onClick={() => setPettyCashType('in')}
              className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${
                pettyCashType === 'in' 
                  ? 'bg-green-600 text-white shadow-md' 
                  : 'text-on-surface-variant hover:bg-surface-container-high'
              }`}
            >
              Aporte (Ingreso)
            </button>
          </div>

          <div className="bg-primary-container/20 p-4 rounded-2xl flex items-start gap-3 mb-4">
            <Info className="text-primary shrink-0 mt-0.5" size={20} />
            <p className="text-sm text-on-surface">
              {pettyCashType === 'out' 
                ? 'Utilice esta opción para registrar salidas rápidas de efectivo (compras, fletes, etc).'
                : 'Utilice esta opción para inyectar efectivo a la caja (más sencillo/cambio, correcciones, etc).'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="p-3 bg-surface-container rounded-xl border border-outline-variant">
              <p className="text-xs text-on-surface-variant font-medium mb-1">Efectivo Actual</p>
              <p className="text-lg font-bold text-on-surface">
                ${(closingSummary?.expectedCash || 0).toLocaleString('es-CL')}
              </p>
            </div>
            <div className={`p-3 rounded-xl border border-outline-variant ${pettyCashType === 'out' && Number(pettyCashAmount) > (closingSummary?.expectedCash || 0) ? 'bg-error-container/20 border-error/30' : 'bg-surface-container'}`}>
              <p className="text-xs text-on-surface-variant font-medium mb-1">Saldo Resultante</p>
              <p className={`text-lg font-bold ${pettyCashType === 'out' && Number(pettyCashAmount) > (closingSummary?.expectedCash || 0) ? 'text-error' : 'text-on-surface'}`}>
                ${(pettyCashType === 'in' 
                  ? (closingSummary?.expectedCash || 0) + Number(pettyCashAmount)
                  : (closingSummary?.expectedCash || 0) - Number(pettyCashAmount)
                ).toLocaleString('es-CL')}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 text-on-surface">Monto del Movimiento</label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant font-bold">$</span>
              <input
                type="number"
                value={pettyCashAmount}
                onChange={(e) => setPettyCashAmount(e.target.value)}
                className="w-full pl-8 pr-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none text-lg font-bold"
                placeholder="0"
                required
                min="1"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 text-on-surface">Motivo</label>
            <textarea
              value={pettyCashReason}
              onChange={(e) => setPettyCashReason(e.target.value)}
              className="w-full px-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none min-h-[100px]"
              placeholder={pettyCashType === 'out' ? "Ej. Compra de insumos, Pago de flete..." : "Ej. Inyección de sencillo, Ajuste de caja..."}
              required
            />
          </div>

          <div className="pt-4 flex gap-3">
            <button
              type="button"
              onClick={() => {
                setShowPettyCashModal(false);
                setPettyCashAmount('');
                setPettyCashReason('');
                setPettyCashType('out');
              }}
              className="flex-1 py-3 bg-surface-container-low text-on-surface rounded-xl font-medium hover:bg-surface-container transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={`flex-1 py-3 rounded-xl font-bold transition-all shadow-lg ${
                pettyCashType === 'in' ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-error text-on-error hover:bg-error/90'
              }`}
            >
              Confirmar {pettyCashType === 'in' ? 'Aporte' : 'Retiro'}
            </button>
          </div>
        </form>
      </Modal>
      <Modal
        isOpen={showBranchAssignModal}
        onClose={() => setShowBranchAssignModal(false)}
        title="Asignar Sucursal a Equipo"
      >
        <div className="space-y-4">
          <div className="bg-primary-container/20 p-4 rounded-2xl flex items-start gap-3">
            <Info className="text-primary shrink-0 mt-0.5" size={20} />
            <p className="text-sm text-on-surface">
              Este equipo de punto de venta no tiene una sucursal asignada. Para poder abrir caja y realizar ventas, debe asignarle una sucursal.
            </p>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Seleccione una sucursal:</label>
            <select
              value={selectedAssignBranchId}
              onChange={(e) => setSelectedAssignBranchId(e.target.value)}
              className="w-full px-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
            >
              <option value="">Seleccione...</option>
              {branches.map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div className="pt-4 flex gap-3">
            <button
              onClick={() => setShowBranchAssignModal(false)}
              className="flex-1 py-3 bg-surface-container-low rounded-xl font-medium"
            >
              Cancelar
            </button>
            <button
              onClick={async () => {
                if (!selectedAssignBranchId || !terminal) return;
                try {
                  await updateDoc(doc(db, 'terminals', terminal.id), { branchId: selectedAssignBranchId });
                  showNotification('Sucursal asignada exitosamente.', 'success');
                  setShowBranchAssignModal(false);
                  setRegisterAction('open');
                  setShowRegisterModal(true);
                } catch (error) {
                  console.error(error);
                  showNotification('Error al asignar', 'error');
                }
              }}
              className="flex-1 py-3 bg-primary text-on-primary rounded-xl font-bold"
            >
              Guardar y Continuar
            </button>
          </div>
        </div>
      </Modal>

      {/* DISCOUNTS MODALS */}
      <Modal
        isOpen={!!showItemDiscountModal}
        onClose={() => setShowItemDiscountModal(null)}
        title={`Descuento a: ${showItemDiscountModal?.productName}`}
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <button
              onClick={() => setDiscountInputType('percentage')}
              className={`flex-1 py-2 rounded-lg font-medium text-sm transition-colors border ${discountInputType === 'percentage' ? 'bg-primary border-primary text-on-primary' : 'bg-surface-container border-outline-variant'}`}
            >
              Porcentaje (%)
            </button>
            <button
              onClick={() => setDiscountInputType('fixed')}
              className={`flex-1 py-2 rounded-lg font-medium text-sm transition-colors border ${discountInputType === 'fixed' ? 'bg-primary border-primary text-on-primary' : 'bg-surface-container border-outline-variant'}`}
            >
              Monto Fijo ($)
            </button>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Valor del descuento
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant font-medium">
                {discountInputType === 'fixed' ? '$' : '%'}
              </span>
              <input
                type="number"
                value={discountInputValue}
                onChange={(e) => setDiscountInputValue(e.target.value)}
                className="w-full pl-8 pr-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                placeholder={discountInputType === 'fixed' ? '500' : '10'}
                min="0"
                step={discountInputType === 'percentage' ? '1' : '100'}
              />
            </div>
          </div>
          <div className="pt-4 flex gap-3">
            <button
              onClick={() => {
                if (showItemDiscountModal) {
                  applyItemDiscount(showItemDiscountModal.cartItemId, 0, 'percentage');
                }
              }}
              className="flex-1 py-3 bg-error/10 text-error rounded-xl font-medium hover:bg-error/20"
            >
              Quitar
            </button>
            <button
              onClick={() => {
                if (showItemDiscountModal && discountInputValue) {
                  applyItemDiscount(showItemDiscountModal.cartItemId, Number(discountInputValue), discountInputType);
                }
              }}
              className="flex-1 py-3 bg-primary text-on-primary rounded-xl font-bold"
            >
              Aplicar
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showGlobalDiscountModal}
        onClose={() => setShowGlobalDiscountModal(false)}
        title="Descuento a toda la boleta"
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <button
              onClick={() => setDiscountInputType('percentage')}
              className={`flex-1 py-2 rounded-lg font-medium text-sm transition-colors border ${discountInputType === 'percentage' ? 'bg-tertiary border-tertiary text-on-tertiary' : 'bg-surface-container border-outline-variant'}`}
            >
              Porcentaje (%)
            </button>
            <button
              onClick={() => setDiscountInputType('fixed')}
              className={`flex-1 py-2 rounded-lg font-medium text-sm transition-colors border ${discountInputType === 'fixed' ? 'bg-tertiary border-tertiary text-on-tertiary' : 'bg-surface-container border-outline-variant'}`}
            >
              Monto Fijo ($)
            </button>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Valor del descuento global
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant font-medium">
                {discountInputType === 'fixed' ? '$' : '%'}
              </span>
              <input
                type="number"
                value={discountInputValue}
                onChange={(e) => setDiscountInputValue(e.target.value)}
                className="w-full pl-8 pr-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-tertiary outline-none"
                placeholder={discountInputType === 'fixed' ? '1000' : '10'}
                min="0"
                step={discountInputType === 'percentage' ? '1' : '100'}
              />
            </div>
            {cartTotalAfterItemDiscounts > 0 && discountInputValue && (
               <p className="text-xs text-on-surface-variant mt-2">
                Total quedará en: <strong>${Math.max(0, Math.round(cartTotalAfterItemDiscounts - (discountInputType === 'fixed' ? Number(discountInputValue) : cartTotalAfterItemDiscounts * (Number(discountInputValue) / 100)))).toLocaleString()}</strong>
              </p>
            )}
          </div>
          <div className="pt-4 flex gap-3">
            <button
              onClick={() => setShowGlobalDiscountModal(false)}
              className="flex-1 py-3 bg-surface-container border border-outline-variant rounded-xl font-medium"
            >
              Cancelar
            </button>
            <button
              onClick={() => {
                if (discountInputValue) {
                  applyGlobalDiscount(Number(discountInputValue), discountInputType);
                }
              }}
              className="flex-1 py-3 bg-tertiary text-on-tertiary rounded-xl font-bold hover:opacity-90"
            >
              Aplicar a Boleta
            </button>
          </div>
        </div>
      </Modal>

      {/* Variables Price Modal */}
      <Modal isOpen={!!variablePriceItem} onClose={() => {
        setVariablePriceItem(null);
        setCustomPrice('');
      }} title="Precio Variable">
        <form onSubmit={confirmCustomPrice} className="p-4">
          <p className="text-on-surface-variant mb-4">Ingrese el precio para <strong>{variablePriceItem?.name}</strong>:</p>
          <div className="relative mb-6">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant font-bold">$</span>
            <input
              type="number"
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              className="w-full pl-8 pr-4 py-3 bg-surface-container-low border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
              placeholder="0"
              required
              autoFocus
            />
          </div>
          <button type="submit" className="w-full py-3 bg-primary text-on-primary font-bold rounded-xl hover:bg-primary-hover">
            Confirmar Precio
          </button>
        </form>
      </Modal>

      <BarcodeScannerModal 
        isOpen={showScanner} 
        onClose={() => setShowScanner(false)} 
        onScan={processScannedCode} 
      />

      {/* Generic Product / Venta Rapida Modal */}
      <Modal isOpen={showGenericProductModal} onClose={() => {
        setShowGenericProductModal(false);
        setGenericProductPrice('');
        setGenericProductName('Producto Múltiple');
      }} title="Venta Rápida (F5)">
        <form onSubmit={confirmGenericProduct} className="p-4 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1 text-on-surface">
              Monto a cobrar
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant font-bold">$</span>
              <input
                id="genericProductPriceInput"
                type="number"
                value={genericProductPrice}
                onChange={(e) => setGenericProductPrice(e.target.value)}
                className="w-full pl-8 pr-4 py-3 bg-surface-container-low border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
                placeholder="0"
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1 text-on-surface">
              Concepto (Opcional)
            </label>
            <input
              type="text"
              value={genericProductName}
              onChange={(e) => setGenericProductName(e.target.value)}
              className="w-full px-4 py-3 bg-surface-container-low border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
              placeholder="Ej: Abarrotes Varios"
            />
          </div>
          <button type="submit" className="w-full mt-2 py-3 bg-primary text-on-primary font-bold rounded-xl hover:bg-primary-hover">
            Agregar al Ticket
          </button>
        </form>
      </Modal>

    </div>
  </div>
);
};
