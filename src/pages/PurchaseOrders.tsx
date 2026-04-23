import React, { useState, useMemo, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { Plus, Search, FileText, CheckCircle, XCircle, Clock, Download, MapPin } from 'lucide-react';
import { PurchaseOrder, Branch } from '../types';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { Modal } from '../components/Modal';
import { ConfirmModal } from '../components/ConfirmModal';
import { db } from '../firebase';
import { collection, getDocs, query, where, deleteDoc, doc } from 'firebase/firestore';

  export const PurchaseOrders: React.FC = () => {
    const { purchaseOrders, products, suppliers, addPurchaseOrder, updatePurchaseOrder, showNotification, currentCompany } = useAppContext();
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState<string | null>(null);
  const [pendingStatusChange, setPendingStatusChange] = useState<{id: string, status: 'completed' | 'cancelled'} | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // New PO State
  const [customId, setCustomId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [newOrderBranchId, setNewOrderBranchId] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState(0);
  const [items, setItems] = useState<{productId: string, quantity: number, price: number}[]>([]);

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

  const handleStatusChange = (id: string, newStatus: 'completed' | 'cancelled') => {
    setPendingStatusChange({ id, status: newStatus });
    setIsConfirmModalOpen(true);
  };

  const confirmStatusChange = async () => {
    if (pendingStatusChange && !isSubmitting) {
      setIsSubmitting(true);
      try {
        await updatePurchaseOrder(pendingStatusChange.id, { status: pendingStatusChange.status });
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
                className="bg-transparent outline-none text-sm font-medium"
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
                  <tr key={order.id} className="border-b border-outline-variant last:border-0 hover:bg-surface-container-lowest/50 transition-colors">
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
                      {order.items.reduce((sum, item) => sum + item.quantity, 0)} items
                    </td>
                    <td className="p-4 font-bold text-on-surface">${order.total.toFixed(0)}</td>
                    <td className="p-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium
                        ${order.status === 'completed' ? 'bg-green-100 text-green-800' : 
                          order.status === 'cancelled' ? 'bg-red-100 text-red-800' : 
                          'bg-yellow-100 text-yellow-800'}`}>
                        {order.status === 'completed' && <CheckCircle size={14} />}
                        {order.status === 'cancelled' && <XCircle size={14} />}
                        {order.status === 'pending' && <Clock size={14} />}
                        {order.status === 'completed' ? 'Completada' : order.status === 'cancelled' ? 'Cancelada' : 'Pendiente'}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => exportPDF(order)}
                          className="p-2 text-primary hover:bg-primary-container/50 rounded-lg transition-colors"
                          title="Exportar a PDF"
                        >
                          <Download size={20} />
                        </button>
                        {order.status === 'pending' && (
                          <>
                            <button
                              onClick={() => handleStatusChange(order.id, 'completed')}
                              className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                              title="Marcar como Completada (Actualiza Inventario)"
                            >
                              <CheckCircle size={20} />
                            </button>
                            <button
                              onClick={() => handleStatusChange(order.id, 'cancelled')}
                              className="p-2 text-error hover:bg-error-container/50 rounded-lg transition-colors"
                              title="Cancelar Orden"
                            >
                              <XCircle size={20} />
                            </button>
                          </>
                        )}
                        {currentCompany?.isDemoCompany && (
                          <button
                            onClick={() => setOrderToDelete(order.id)}
                            className="p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                            title="Eliminar OC (Playground)"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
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
      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={!!orderToDelete}
        onClose={() => setOrderToDelete(null)}
        onConfirm={() => orderToDelete && handleDeletePO(orderToDelete)}
        title="Eliminar Orden de Compra"
        message="¿Estás seguro de eliminar esta orden del entorno de pruebas? Esta acción no se puede deshacer."
      />

    </div>
  );
};
