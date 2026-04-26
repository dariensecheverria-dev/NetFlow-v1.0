import React, { useState, useMemo, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { Plus, Search, FileText, CheckCircle, XCircle, Clock, Download, MapPin, ChevronDown, ChevronUp, Package, Receipt } from 'lucide-react';
import { PurchaseOrder, Branch } from '../types';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { Modal } from '../components/Modal';
import { ConfirmModal } from '../components/ConfirmModal';
import { db } from '../firebase';
import { collection, getDocs, query, where, deleteDoc, doc } from 'firebase/firestore';

  export const PurchaseOrders: React.FC = () => {
    const { purchaseOrders, products, suppliers, addPurchaseOrder, updatePurchaseOrder, receivePurchaseOrderItems, showNotification, currentCompany } = useAppContext();
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState<string | null>(null);
  const [pendingStatusChange, setPendingStatusChange] = useState<{id: string, status: 'completed' | 'cancelled'} | null>(null);
  const [receiveCloseConfirm, setReceiveCloseConfirm] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // New PO State
  const [customId, setCustomId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [newOrderBranchId, setNewOrderBranchId] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState(0);
  const [items, setItems] = useState<{productId: string, quantity: number, price: number}[]>([]);

  // Receive PO State
  const [receivingOrder, setReceivingOrder] = useState<PurchaseOrder | null>(null);
  const [receivingItems, setReceivingItems] = useState<Record<string, {status: 'all'|'partial'|'cancel', qty: number}>>({});
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);

  // Invoice Edit State
  const [invoiceModalOrder, setInvoiceModalOrder] = useState<PurchaseOrder | null>(null);
  const [editInvoiceNumber, setEditInvoiceNumber] = useState('');
  const [editInvoiceDate, setEditInvoiceDate] = useState(format(new Date(), 'yyyy-MM-dd'));

  const handleEditInvoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceModalOrder) return;
    
    setIsSubmitting(true);
    try {
      const invoiceDetails = editInvoiceNumber.trim() ? {
        invoiceNumber: editInvoiceNumber,
        date: editInvoiceDate,
        total: invoiceModalOrder.total
      } : null;
      
      await updatePurchaseOrder(invoiceModalOrder.id, { invoiceDetails: invoiceDetails as any });
      showNotification('Factura guardada exitosamente', 'success');
      setInvoiceModalOrder(null);
    } catch (error) {
      console.error(error);
    } finally {
      setIsSubmitting(false);
    }
  };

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

  // Auto-suggest next PO ID when modal opens
  useEffect(() => {
    if (isModalOpen) {
      if (purchaseOrders.length > 0) {
        // Find the highest numeric value in existing IDs
        let maxNumber = 0;
        purchaseOrders.forEach(po => {
          // Try to extract numbers from the ID (e.g. "1050" from "OC-1050" or just "1050")
          const match = po.id.match(/\d+/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (num > maxNumber) maxNumber = num;
          }
        });
        
        if (maxNumber > 0) {
          setCustomId((maxNumber + 1).toString());
        } else {
          // Fallback if no numeric IDs exist
          setCustomId(`OC-${format(new Date(), 'yyyyMMddHHmmss')}`);
        }
      } else {
        // First order ever
        setCustomId('1');
      }
    }
  }, [isModalOpen, purchaseOrders]);

  const filteredOrders = useMemo(() => {
    return purchaseOrders.filter(po => {
      const supplierName = suppliers.find(s => s.id === po.supplier)?.name || po.supplier || '';
      const search = (searchTerm || '').toLowerCase();
      const matchesSearch = (supplierName || '').toLowerCase().includes(search) ||
                           (po.id || '').toLowerCase().includes(search);
      
      const matchesBranch = selectedBranch === 'all' || po.branchId === selectedBranch;
      
      return matchesSearch && matchesBranch;
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [purchaseOrders, searchTerm, selectedBranch, suppliers]);

  const expandedOrderObj = useMemo(() => purchaseOrders.find(po => po.id === expandedOrder), [purchaseOrders, expandedOrder]);

  const handleAddItem = () => {
    if (!selectedProductId || quantity <= 0 || price < 0) return;
    
    const existingItemIndex = items.findIndex(i => i.productId === selectedProductId);
    if (existingItemIndex >= 0) {
      const newItems = [...items];
      newItems[existingItemIndex].quantity += quantity;
      newItems[existingItemIndex].price = price; // Update to latest price
      setItems(newItems);
    } else {
      setItems([...items, { productId: selectedProductId, quantity, price }]);
    }
    
    setSelectedProductId('');
    setQuantity(1);
    setPrice(0);
  };

  const handleRemoveItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || items.length === 0 || !customId.trim()) return;
    
    // Require branch selection for global roles
    if ((user?.role === 'owner' || user?.role === 'master') && !newOrderBranchId) {
      showNotification('Debe seleccionar una sucursal para la orden', 'error');
      return;
    }

    // Check if ID already exists
    if (purchaseOrders.some(po => po.id === customId.trim())) {
      showNotification('Este número de orden ya existe', 'error');
      return;
    }

    const total = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    setIsSubmitting(true);
    try {
      await addPurchaseOrder({
        id: customId.trim(),
        supplier: supplierId,
        items,
        total,
        status: 'pending',
        branchId: newOrderBranchId || user?.branchId || ''
      });

      showNotification('Orden de compra creada');
      setIsModalOpen(false);
      setSupplierId('');
      setNewOrderBranchId('');
      setItems([]);
    } catch (error) {
      console.error(error);
      showNotification('Error al crear la orden de compra', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenReceiveModal = (order: PurchaseOrder) => {
    setReceivingOrder(order);
    setInvoiceNumber(order.invoiceDetails?.invoiceNumber || '');
    setInvoiceDate(order.invoiceDetails?.date || format(new Date(), 'yyyy-MM-dd'));
    
    const initialItems: Record<string, {status: 'all'|'partial'|'cancel', qty: number}> = {};
    order.items.forEach(item => {
      const pendingQty = item.quantity - (item.receivedQuantity || 0);
      if (pendingQty > 0) {
        initialItems[item.productId] = { status: 'all', qty: pendingQty };
      }
    });
    setReceivingItems(initialItems);
  };

  const handleReceiveSubmit = async (e: React.FormEvent, actionType: 'receive' | 'receive_and_close' | 'close_without_receiving' = 'receive') => {
    e.preventDefault();
    if (!receivingOrder || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const itemsToReceive = Object.entries(receivingItems)
        .map(([productId, data]: [string, any]) => {
          let qty = 0;
          if (actionType === 'close_without_receiving') {
             qty = 0;
          } else {
            if (data.status === 'all') {
               const pending = receivingOrder.items.find(i => i.productId === productId);
               qty = pending ? pending.quantity - (pending.receivedQuantity || 0) : 0;
            } else if (data.status === 'partial') {
               qty = data.qty;
            } else {
               qty = 0; // cancel
            }
          }
          return { productId, quantity: qty };
        })
        .filter(item => item.quantity > 0 || actionType === 'close_without_receiving' || actionType === 'receive_and_close');

      const invoiceDetails = invoiceNumber.trim() ? {
        invoiceNumber,
        date: invoiceDate,
        total: receivingOrder.total
      } : undefined;

      const shouldClose = actionType === 'receive_and_close' || actionType === 'close_without_receiving';

      await receivePurchaseOrderItems(receivingOrder.id, itemsToReceive, invoiceDetails, shouldClose);
      
      showNotification('Operación procesada exitosamente', 'success');
      setReceivingOrder(null);
    } catch (error) {
      console.error(error);
      showNotification('Error al procesar la operación', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStatusChange = (id: string, newStatus: 'completed' | 'cancelled') => {
    setPendingStatusChange({ id, status: newStatus });
    setIsConfirmModalOpen(true);
  };

  const confirmStatusChange = async () => {
    if (pendingStatusChange && !isSubmitting) {
      setIsSubmitting(true);
      try {
        const order = purchaseOrders.find(o => o.id === pendingStatusChange.id);
        const updates: Partial<PurchaseOrder> = { status: pendingStatusChange.status };
        
        if (order && (pendingStatusChange.status === 'completed' || pendingStatusChange.status === 'cancelled')) {
           updates.total = order.items.reduce((sum, item) => sum + (item.receivedQuantity || 0) * item.price, 0);
        }

        await updatePurchaseOrder(pendingStatusChange.id, updates);
        showNotification(`Orden ${pendingStatusChange.status === 'completed' ? 'completada' : 'cancelada'}`);
        setPendingStatusChange(null);
        setIsConfirmModalOpen(false);
      } catch (error) {
        console.error(error);
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const getProductName = (id: string) => {
    return products.find(p => p.id === id)?.name || 'Producto Desconocido';
  };

  const getSupplierName = (id: string) => {
    return suppliers.find(s => s.id === id)?.name || id;
  };

  const exportPDF = (order: PurchaseOrder) => {
    const doc = new jsPDF();
    const supplier = suppliers.find(s => s.id === order.supplier);
    
    doc.setFontSize(20);
    doc.text('ORDEN DE COMPRA', 14, 22);
    
    doc.setFontSize(10);
    doc.text(`ID Orden: ${order.id}`, 14, 32);
    doc.text(`Fecha: ${format(new Date(order.date), 'dd/MM/yyyy HH:mm')}`, 14, 38);
    doc.text(`Estado: ${order.status.toUpperCase()}`, 14, 44);
    
    doc.setFontSize(12);
    doc.text('Datos del Proveedor:', 14, 55);
    doc.setFontSize(10);
    doc.text(`Nombre: ${supplier?.name || order.supplier}`, 14, 62);
    if (supplier?.contact) doc.text(`Contacto: ${supplier.contact}`, 14, 68);
    if (supplier?.email) doc.text(`Email: ${supplier.email}`, 14, 74);
    if (supplier?.phone) doc.text(`Teléfono: ${supplier.phone}`, 14, 80);

    const tableData = order.items.map(item => [
      getProductName(item.productId),
      item.quantity.toString(),
      `$${item.price.toFixed(0)}`,
      `$${(item.quantity * item.price).toFixed(0)}`
    ]);

    autoTable(doc, {
      startY: 90,
      head: [['Producto', 'Cantidad', 'Precio Unit.', 'Subtotal']],
      body: tableData,
      foot: [['', '', 'Total', `$${order.total.toFixed(0)}`]],
      theme: 'grid',
      headStyles: { fillColor: [41, 128, 185] },
      footStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: 'bold' }
    });

    doc.save(`Orden_Compra_${order.id}.pdf`);
  };

  const handleDeletePO = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'purchaseOrders', id));
      setOrderToDelete(null);
      showNotification('Orden eliminada exitosamente (Modo Pruebas)', 'success');
    } catch (error) {
      console.error('Error al eliminar orden de compra', error);
      showNotification('Error al eliminar la orden', 'error');
    }
  };

  const availableProducts = products.filter(p => p.supplierIds?.includes(supplierId));

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex flex-1 gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-96">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-on-surface-variant" size={20} />
            <input
              type="text"
              placeholder="Buscar órdenes por proveedor o ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
            />
          </div>
          {(user?.role === 'owner' || user?.role === 'master') && (
            <div className="flex items-center gap-2 bg-surface-container-lowest px-4 py-2 rounded-xl border border-outline-variant shadow-sm">
              <MapPin size={18} className="text-on-surface-variant" />
              <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="bg-transparent outline-none text-sm font-medium [&>option]:bg-surface-container-lowest [&>option]:text-on-surface"
              >
                <option value="all">Todas las Sucursales</option>
                {branches.map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 bg-primary text-on-primary px-4 py-2 rounded-xl font-medium hover:bg-primary/90 transition-colors w-full md:w-auto justify-center"
        >
          <Plus size={20} />
          Nueva Orden
        </button>
      </div>

      <div className="bg-surface-container-lowest rounded-3xl border border-outline-variant shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-lowest border-b border-outline-variant">
                <th className="p-4 text-sm font-semibold text-on-surface-variant">ID / Fecha</th>
                <th className="p-4 text-sm font-semibold text-on-surface-variant">Proveedor</th>
                <th className="p-4 text-sm font-semibold text-on-surface-variant">Artículos</th>
                <th className="p-4 text-sm font-semibold text-on-surface-variant">Total</th>
                <th className="p-4 text-sm font-semibold text-on-surface-variant">Estado</th>
                <th className="p-4 text-sm font-semibold text-on-surface-variant text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-on-surface-variant">
                    No se encontraron órdenes de compra
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => (
                  <React.Fragment key={order.id}>
                  <tr 
                    className={`border-b border-outline-variant hover:bg-surface-container-lowest/50 transition-colors cursor-pointer`}
                    onClick={() => setExpandedOrder(order.id)}
                  >
                    <td className="p-4">
                      <p className="font-medium text-on-surface text-sm">{order.id}</p>
                      <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                        <span>{new Date(order.date).toLocaleDateString()}</span>
                        {(user?.role === 'owner' || user?.role === 'master') && (
                          <>
                            <span className="text-outline-variant">•</span>
                            <span className="flex items-center gap-1">
                              <MapPin size={10} />
                              {branches.find(b => b.id === order.branchId)?.name || 'N/A'}
                            </span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="p-4 font-medium text-on-surface">{getSupplierName(order.supplier)}</td>
                    <td className="p-4 text-on-surface-variant">
                      {(() => {
                        const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);
                        const receivedQty = order.items.reduce((sum, item) => sum + (item.receivedQuantity || 0), 0);
                        if (order.status === 'completed' && totalQty > receivedQty) {
                          return (
                            <div className="flex flex-col">
                              <span className="line-through opacity-60 text-xs">{totalQty} items</span>
                              <span>{receivedQty} items</span>
                            </div>
                          );
                        }
                        return <span>{totalQty} items</span>;
                      })()}
                    </td>
                    <td className="p-4 font-bold text-on-surface">
                      {(() => {
                        const totalExpected = order.items.reduce((sum, item) => sum + (item.quantity * item.price), 0);
                        const totalReceived = order.items.reduce((sum, item) => sum + ((item.receivedQuantity || 0) * item.price), 0);
                        if (order.status === 'completed' && totalExpected > totalReceived) {
                          return (
                            <div className="flex flex-col">
                              <span className="line-through opacity-60 text-xs font-normal">${totalExpected.toFixed(0)}</span>
                              <span>${totalReceived.toFixed(0)}</span>
                            </div>
                          );
                        }
                        return <span>${order.total.toFixed(0)}</span>;
                      })()}
                    </td>
                    <td className="p-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium
                        ${order.status === 'completed' ? 'bg-green-100 text-green-800' : 
                          order.status === 'cancelled' ? 'bg-red-100 text-red-800' : 
                          order.status === 'partial' ? 'bg-blue-100 text-blue-800' :
                          'bg-yellow-100 text-yellow-800'}`}>
                        {order.status === 'completed' && <CheckCircle size={14} />}
                        {order.status === 'cancelled' && <XCircle size={14} />}
                        {order.status === 'partial' && <Package size={14} />}
                        {order.status === 'pending' && <Clock size={14} />}
                        {order.status === 'completed' ? 'Completada' : order.status === 'cancelled' ? 'Cancelada' : order.status === 'partial' ? 'Incompleta' : 'Pendiente'}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); exportPDF(order); }}
                          className="p-2 text-primary hover:bg-primary-container/50 rounded-lg transition-colors"
                          title="Exportar a PDF"
                        >
                          <Download size={20} />
                        </button>
                        {(order.status === 'pending' || order.status === 'partial') && (
                          <>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleOpenReceiveModal(order); }}
                              className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                              title="Recibir Artículos"
                            >
                              <Package size={20} />
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleStatusChange(order.id, 'cancelled'); }}
                              className="p-2 text-error hover:bg-error-container/50 rounded-lg transition-colors"
                              title="Cancelar Orden"
                            >
                              <XCircle size={20} />
                            </button>
                          </>
                        )}
                        {currentCompany?.isDemoCompany && (
                          <button
                            onClick={(e) => { e.stopPropagation(); setOrderToDelete(order.id); }}
                            className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                            title="Eliminar OC (Playground)"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                          </button>
                        )}
                        <FileText size={20} className="text-primary opacity-60 ml-1" />
                      </div>
                    </td>
                  </tr>
                </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Nueva Orden de Compra"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Nº de Orden</label>
              <input
                type="text"
                value={customId}
                onChange={(e) => setCustomId(e.target.value)}
                className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none font-mono"
                required
                placeholder="Ej. 1050"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">Proveedor</label>
              <select
                value={supplierId}
                onChange={(e) => {
                  setSupplierId(e.target.value);
                  setItems([]); // Clear items when supplier changes
                  setSelectedProductId('');
                }}
                className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                required
              >
                <option value="">Seleccionar Proveedor...</option>
                {suppliers.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            {(user?.role === 'owner' || user?.role === 'master') && (
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-1">Sucursal de Destino</label>
                <select
                  value={newOrderBranchId}
                  onChange={(e) => setNewOrderBranchId(e.target.value)}
                  className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                  required
                >
                  <option value="">Seleccionar Sucursal...</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="bg-surface-container-low p-4 rounded-2xl border border-outline-variant space-y-4">
            <h3 className="font-semibold text-on-surface">Agregar Artículos</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium mb-1">Producto</label>
                <select
                  value={selectedProductId}
                  onChange={(e) => {
                    setSelectedProductId(e.target.value);
                    const prod = availableProducts.find(p => p.id === e.target.value);
                    if (prod) setPrice(prod.price * 0.7); // Default to 70% of retail price as cost
                  }}
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                  disabled={!supplierId}
                >
                  <option value="">{supplierId ? 'Seleccionar...' : 'Seleccione un proveedor primero'}</option>
                  {availableProducts.map(p => (
                    <option key={p.id} value={p.id}>{p.name} (Stock: {p.stock})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Cantidad</label>
                <input
                  type="number"
                  min="1"
                  value={quantity}
                  onChange={(e) => setQuantity(parseInt(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Costo Unitario</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={price}
                  onChange={(e) => setPrice(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={handleAddItem}
              disabled={!selectedProductId || quantity <= 0 || price < 0}
              className="w-full py-2 bg-secondary text-on-secondary rounded-xl font-medium hover:bg-secondary/90 transition-colors disabled:opacity-50"
            >
              Agregar a la Orden
            </button>
          </div>

          {items.length > 0 && (
            <div className="border border-outline-variant rounded-xl overflow-hidden">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th className="p-3">Producto</th>
                    <th className="p-3">Cant.</th>
                    <th className="p-3">Costo</th>
                    <th className="p-3">Subtotal</th>
                    <th className="p-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => (
                    <tr key={idx} className="border-b border-outline-variant last:border-0">
                      <td className="p-3">{getProductName(item.productId)}</td>
                      <td className="p-3">{item.quantity}</td>
                      <td className="p-3">${item.price.toFixed(0)}</td>
                      <td className="p-3 font-medium">${(item.quantity * item.price).toFixed(0)}</td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          className="text-error hover:text-error/80"
                        >
                          <XCircle size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-surface-container-low font-bold">
                  <tr>
                    <td colSpan={3} className="p-3 text-right">Total:</td>
                    <td colSpan={2} className="p-3">${items.reduce((sum, item) => sum + (item.price * item.quantity), 0).toFixed(0)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-outline-variant">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-6 py-2.5 border border-outline text-on-surface rounded-xl font-medium hover:bg-surface-container-low transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={items.length === 0 || !supplierId || isSubmitting}
              className="px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  Procesando...
                </>
              ) : (
                'Crear Orden'
              )}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={isConfirmModalOpen}
        onClose={() => setIsConfirmModalOpen(false)}
        title="Confirmar Acción"
        maxWidth="max-w-sm"
      >
        <p className="text-on-surface-variant mb-6">
          ¿Estás seguro de marcar esta orden como {pendingStatusChange?.status === 'completed' ? 'completada' : 'cancelada'}?
          {pendingStatusChange?.status === 'completed' && ' Esto actualizará el inventario de los productos.'}
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => setIsConfirmModalOpen(false)}
            className="flex-1 py-2.5 border border-outline text-on-surface rounded-xl font-medium hover:bg-surface-container-low transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={confirmStatusChange}
            disabled={isSubmitting}
            className={`flex-1 py-2.5 rounded-xl font-medium text-white transition-colors disabled:opacity-50 flex items-center justify-center gap-2 ${
              pendingStatusChange?.status === 'completed' ? 'bg-green-600 hover:bg-green-700' : 'bg-error hover:bg-error/90'
            }`}
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                Procesando...
              </>
            ) : (
              'Confirmar'
            )}
          </button>
        </div>
      </Modal>

      {/* Receive Order Modal */}
      <Modal
        isOpen={!!receivingOrder}
        onClose={() => setReceivingOrder(null)}
        title={`Recibir Artículos - OC ${receivingOrder?.id}`}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={(e) => handleReceiveSubmit(e, 'receive')} className="space-y-6">
          <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Nº de Factura (Opcional)</label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Ej. F-12345"
                className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Fecha Emisión</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none [&::-webkit-calendar-picker-indicator]:dark:invert"
              />
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-container-low border-b border-outline-variant">
                <tr>
                  <th className="p-3 pl-4">Producto</th>
                  <th className="p-3 text-center">Faltantes</th>
                  <th className="p-3">Acción</th>
                  <th className="p-3 text-center">Cantidad Recibida</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {receivingOrder?.items.map(item => {
                  const received = item.receivedQuantity || 0;
                  const pending = item.quantity - received;
                  if (pending <= 0) return null;

                  const data = receivingItems[item.productId] || { status: 'all', qty: pending };

                  return (
                    <tr key={item.productId}>
                      <td className="p-3 pl-4">
                        <p className="font-medium text-on-surface truncate max-w-[200px]" title={getProductName(item.productId)}>
                          {getProductName(item.productId)}
                        </p>
                      </td>
                      <td className="p-3 text-center font-bold text-on-surface">{pending}</td>
                      <td className="p-3">
                        <select
                          value={data.status}
                          onChange={(e) => setReceivingItems({
                            ...receivingItems,
                            [item.productId]: { status: e.target.value as any, qty: data.qty }
                          })}
                          className="px-2 py-1 bg-surface-container-low border border-outline rounded-lg text-sm [&>option]:bg-surface-container-lowest"
                        >
                          <option value="all">Recibir todo</option>
                          <option value="partial">Recibir parcial</option>
                          <option value="cancel">No recibir</option>
                        </select>
                      </td>
                      <td className="p-3 text-center">
                        <input
                          type="number"
                          min="1"
                          max={pending}
                          value={data.status === 'all' ? pending : data.status === 'cancel' ? 0 : data.qty}
                          onChange={(e) => setReceivingItems({
                            ...receivingItems,
                            [item.productId]: { ...data, qty: parseInt(e.target.value) || 0 }
                          })}
                          disabled={data.status !== 'partial'}
                          className="w-20 px-2 py-1 text-center bg-surface-container-low border border-outline rounded-lg disabled:opacity-50"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col-reverse sm:flex-row items-center gap-3 pt-6 border-t border-outline-variant mt-2 w-full">
            <button
              type="submit"
              onClick={(e) => handleReceiveSubmit(e, 'receive')}
              disabled={isSubmitting}
              className="w-full sm:w-auto px-5 py-2.5 bg-green-600 text-white rounded-xl font-medium hover:bg-green-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  Procesando...
                </>
              ) : (
                'Solo Recibir'
              )}
            </button>
            <button
              type="button"
              onClick={() => setReceiveCloseConfirm(true)}
              disabled={isSubmitting}
              className="w-full sm:w-auto px-5 py-2.5 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              title="Guarda lo recibido y marca la orden como completada (cierra la OC)"
            >
              Guardar y Cerrar OC
            </button>
            <div className="flex-1 hidden sm:block"></div>
            <button
              type="button"
              onClick={() => setReceivingOrder(null)}
              className="w-full sm:w-auto px-5 py-2.5 border border-outline text-on-surface rounded-xl font-medium hover:bg-surface-container-low transition-colors"
            >
              Cancelar
            </button>
          </div>
        </form>
      </Modal>
      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={!!orderToDelete}
        onClose={() => setOrderToDelete(null)}
        onConfirm={() => orderToDelete && handleDeletePO(orderToDelete)}
        title="Eliminar Orden de Compra"
        message="¿Estás seguro de eliminar esta orden del entorno de pruebas? Esta acción no se puede deshacer."
      />
      
      {/* Confirm Receive and Close Modal */}
      <ConfirmModal
        isOpen={receiveCloseConfirm}
        onClose={() => setReceiveCloseConfirm(false)}
        onConfirm={async () => {
          setReceiveCloseConfirm(false);
          // Creamos un evento dummy para que compile handleReceiveSubmit
          const preventDefault = () => {};
          const dummyEvent = { preventDefault, stopPropagation: () => {} } as React.FormEvent;
          await handleReceiveSubmit(dummyEvent, 'receive_and_close');
        }}
        title="Confirmar Cierre"
        message="¿Confirmas guardar esto y CERRAR la orden? Los productos que faltan quedarán sin recibir y ya no se sumarán al inventario."
      />

      {/* Edit Invoice Modal */}
      <Modal
        isOpen={!!invoiceModalOrder}
        onClose={() => setInvoiceModalOrder(null)}
        title="Registrar / Asociar Factura"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleEditInvoiceSubmit} className="space-y-6">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Nº de Factura</label>
              <input
                type="text"
                required
                value={editInvoiceNumber}
                onChange={(e) => setEditInvoiceNumber(e.target.value)}
                placeholder="Ej. FACT-00123"
                className="w-full px-4 py-2.5 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Fecha Emisión</label>
              <input
                type="date"
                required
                value={editInvoiceDate}
                onChange={(e) => setEditInvoiceDate(e.target.value)}
                className="w-full px-4 py-2.5 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
              />
            </div>
          </div>
          
          <div className="flex justify-end gap-3 pt-6 border-t border-outline-variant">
            <button
              type="button"
              onClick={() => setInvoiceModalOrder(null)}
              className="px-6 py-2.5 border border-outline text-on-surface rounded-xl font-medium hover:bg-surface-container-low transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
            >
              {isSubmitting ? 'Guardando...' : 'Guardar Factura'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Order Details Modal */}
      <Modal
        isOpen={!!expandedOrderObj}
        onClose={() => setExpandedOrder(null)}
        title={`Detalles de Orden ${expandedOrderObj?.id || ''}`}
        maxWidth="max-w-4xl"
      >
        {expandedOrderObj && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 p-1">
            {/* Detalles de Factura */}
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <h4 className="text-sm font-bold text-on-surface flex items-center gap-2"><Receipt size={16} /> Factura de Compra</h4>
                <button 
                   onClick={() => { 
                     setInvoiceModalOrder(expandedOrderObj); 
                     setEditInvoiceNumber(expandedOrderObj.invoiceDetails?.invoiceNumber || ''); 
                     setEditInvoiceDate(expandedOrderObj.invoiceDetails?.date || format(new Date(), 'yyyy-MM-dd')); 
                   }}
                   className="text-xs text-primary hover:underline font-medium"
                >
                  {expandedOrderObj.invoiceDetails ? 'Editar' : '+ Asociar Factura'}
                </button>
              </div>
              {expandedOrderObj.invoiceDetails ? (
                <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-on-surface-variant">Nº Documento:</span>
                    <span className="font-bold">{expandedOrderObj.invoiceDetails.invoiceNumber}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-on-surface-variant">Fecha Emisión:</span>
                    <span>{new Date(expandedOrderObj.invoiceDetails.date).toLocaleDateString()}</span>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-on-surface-variant italic bg-surface-container-lowest p-4 rounded-xl border border-outline-variant">No hay factura registrada.</p>
              )}

              {/* Eficiencia del Proveedor (Si la orden está completada) */}
              {expandedOrderObj.status === 'completed' && expandedOrderObj.receivedDate && (
                <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant mt-3 text-sm">
                  <h5 className="font-semibold text-on-surface mb-2">Desempeño del Proveedor</h5>
                  <div className="flex justify-between">
                     <span className="text-on-surface-variant">Tiempo de entrega:</span>
                     <span className="font-bold">
                        {Math.max(0, Math.round((new Date(expandedOrderObj.receivedDate).getTime() - new Date(expandedOrderObj.date).getTime()) / (1000 * 3600 * 24)))} días
                     </span>
                  </div>
                  <div className="flex justify-between mt-1">
                     <span className="text-on-surface-variant">Cumplimiento:</span>
                     <span className="font-bold text-primary">
                        { (() => {
                            const totalQty = expandedOrderObj.items.reduce((sum, item) => sum + item.quantity, 0);
                            const receivedQty = expandedOrderObj.items.reduce((sum, item) => sum + (item.receivedQuantity || 0), 0);
                            if (totalQty === 0) return '0%';
                            return `${Math.round((receivedQty / totalQty) * 100)}%`;
                        })() }
                     </span>
                  </div>
                </div>
              )}
            </div>

            {/* Historial de Recepciones */}
            <div className="space-y-4">
              <h4 className="text-sm font-bold text-on-surface flex items-center gap-2"><Clock size={16} /> Historial</h4>
              <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                {!expandedOrderObj.history || expandedOrderObj.history.length === 0 ? (
                  <p className="text-sm text-on-surface-variant italic bg-surface-container-lowest p-4 rounded-xl border border-outline-variant">No hay historial disponible.</p>
                ) : (
                  expandedOrderObj.history.map(hist => (
                    <div key={hist.id} className="bg-surface-container-lowest p-3 rounded-xl border border-outline-variant text-sm">
                      <div className="flex justify-between items-center mb-2">
                        <span className="font-bold text-primary">{new Date(hist.date).toLocaleDateString()}</span>
                        <span className="text-xs text-on-surface-variant">{format(new Date(hist.date), 'HH:mm')}</span>
                      </div>
                      <p className="text-on-surface-variant mb-2">{hist.note}</p>
                      {hist.items && hist.items.length > 0 && (
                        <ul className="space-y-1 text-xs">
                          {hist.items.map((hi, i) => (
                            <li key={i} className="flex justify-between">
                              <span className="truncate pr-2">{getProductName(hi.productId)}</span>
                              <span className="font-bold">+{hi.quantity}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Estado de Productos */}
            <div className="space-y-4">
              <h4 className="text-sm font-bold text-on-surface flex items-center gap-2"><Package size={16} /> Estado de Artículos</h4>
              <div className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface-container-low border-b border-outline-variant">
                    <tr>
                      <th className="p-2 pl-4">Producto</th>
                      <th className="p-2 text-center">Ped.</th>
                      <th className="p-2 text-center">Recib.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {expandedOrderObj.items.map(item => {
                      const received = item.receivedQuantity || 0;
                      const pending = item.quantity - received;
                      return (
                        <tr key={item.productId} className="hover:bg-surface-container-low/50 transition-colors">
                          <td className="p-2 pl-4 truncate max-w-[120px]" title={getProductName(item.productId)}>{getProductName(item.productId)}</td>
                          <td className="p-2 text-center text-on-surface-variant">{item.quantity}</td>
                          <td className="p-2 text-center font-bold">
                            <span className={pending > 0 ? 'text-warning' : 'text-green-600'}>
                              {received}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        )}
      </Modal>

    </div>
  );
};
