import React, { useState, useMemo } from 'react';
import { useAppContext } from '../context/AppContext';
import { Plus, Search, Edit2, Trash2, X } from 'lucide-react';
import { Supplier } from '../types';
import { differenceInDays, parseISO } from 'date-fns';
import { Modal } from '../components/Modal';

export const Suppliers: React.FC = () => {
  const { suppliers, purchaseOrders, addSupplier, updateSupplier, deleteSupplier, showNotification } = useAppContext();
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    contact: '',
    phone: '',
    email: ''
  });

  const suppliersWithMetrics = useMemo(() => {
    return suppliers.map(supplier => {
      const allSupplierOrders = purchaseOrders.filter(po => po.supplier === supplier.id);
      
      if (allSupplierOrders.length === 0) {
        return supplier;
      }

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

      const avgDeliveryDays = validDeliveryCount > 0 ? totalDays / validDeliveryCount : 0;
      const avgFulfillment = supplierOrders.length > 0 ? totalFulfillment / supplierOrders.length : 0;
      let rating: 'excellent' | 'good' | 'poor' = 'good';
      
      if (avgFulfillment >= 0.95 && avgDeliveryDays <= 3 && cancellationRate < 10) rating = 'excellent';
      else if (avgFulfillment < 0.7 || avgDeliveryDays > 7 || cancellationRate > 30) rating = 'poor';

      return {
        ...supplier,
        metrics: {
          avgDeliveryDays: Number(avgDeliveryDays.toFixed(1)),
          fulfillmentRate: Number((avgFulfillment * 100).toFixed(0)),
          cancellationRate: Number(cancellationRate.toFixed(0)),
          totalOrders,
          rating
        }
      };
    });
  }, [suppliers, purchaseOrders]);

  const filteredSuppliers = suppliersWithMetrics.filter(s => {
    const search = (searchTerm || '').toLowerCase();
    return (s.name || '').toLowerCase().includes(search) ||
           (s.contact || '').toLowerCase().includes(search) ||
           (s.email || '').toLowerCase().includes(search);
  });

  const [supplierToDelete, setSupplierToDelete] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (editingSupplier) {
      updateSupplier(editingSupplier.id, formData);
      showNotification('Proveedor actualizado');
    } else {
      addSupplier(formData);
      showNotification('Proveedor agregado');
    }
    
    setIsModalOpen(false);
    setEditingSupplier(null);
    setFormData({ name: '', contact: '', phone: '', email: '' });
  };

  const openEditModal = (supplier: Supplier) => {
    setEditingSupplier(supplier);
    setFormData({
      name: supplier.name,
      contact: supplier.contact || '',
      phone: supplier.phone || '',
      email: supplier.email || ''
    });
    setIsModalOpen(true);
  };

  const handleDelete = (id: string) => {
    setSupplierToDelete(id);
  };

  const confirmDelete = async () => {
    if (supplierToDelete) {
      await deleteSupplier(supplierToDelete);
      setSupplierToDelete(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="relative flex-1 w-full max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" size={20} />
          <input
            type="text"
            placeholder="Buscar proveedores..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
          />
        </div>
        <button
          onClick={() => {
            setEditingSupplier(null);
            setFormData({ name: '', contact: '', phone: '', email: '' });
            setIsModalOpen(true);
          }}
          className="flex items-center gap-2 px-4 py-2 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors w-full sm:w-auto justify-center"
        >
          <Plus size={20} />
          Nuevo Proveedor
        </button>
      </div>

      <div className="bg-surface-container-lowest rounded-3xl border border-outline-variant overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low border-b border-outline-variant">
                <th className="p-4 font-semibold text-on-surface-variant">Nombre</th>
                <th className="p-4 font-semibold text-on-surface-variant">Contacto</th>
                <th className="p-4 font-semibold text-on-surface-variant">Teléfono / Email</th>
                <th className="p-4 font-semibold text-on-surface-variant">Eficiencia</th>
                <th className="p-4 font-semibold text-on-surface-variant text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {filteredSuppliers.map(supplier => (
                <tr key={supplier.id} className="hover:bg-surface-container-lowest/50 transition-colors">
                  <td className="p-4 font-medium">{supplier.name}</td>
                  <td className="p-4 text-on-surface-variant">{supplier.contact || '-'}</td>
                  <td className="p-4 text-on-surface-variant">
                    <div>{supplier.phone || '-'}</div>
                    <div className="text-xs">{supplier.email || ''}</div>
                  </td>
                  <td className="p-4">
                    {supplier.metrics ? (
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium w-fit
                            ${supplier.metrics.rating === 'excellent' ? 'bg-green-100 text-green-800' : 
                              supplier.metrics.rating === 'good' ? 'bg-blue-100 text-blue-800' : 
                              'bg-red-100 text-red-800'}`}>
                            {supplier.metrics.rating === 'excellent' ? 'Excelente' : supplier.metrics.rating === 'good' ? 'Medio' : 'Deficiente'}
                          </span>
                          <span className="text-xs text-on-surface-variant font-medium">
                            {supplier.metrics.totalOrders} órdenes
                          </span>
                        </div>
                        <span className="text-xs text-on-surface-variant">
                          {supplier.metrics.fulfillmentRate}% cumpl. | {supplier.metrics.avgDeliveryDays} días prom. | {supplier.metrics.cancellationRate}% cancel.
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-on-surface-variant italic">Sin datos</span>
                    )}
                  </td>
                  <td className="p-4">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => openEditModal(supplier)}
                        className="p-2 text-primary hover:bg-primary-container rounded-lg transition-colors"
                        title="Editar"
                      >
                        <Edit2 size={18} />
                      </button>
                      <button
                        onClick={() => handleDelete(supplier.id)}
                        className="p-2 text-error hover:bg-error-container rounded-lg transition-colors"
                        title="Eliminar"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredSuppliers.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-on-surface-variant">
                    No se encontraron proveedores
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingSupplier ? 'Editar Proveedor' : 'Nuevo Proveedor'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Nombre de la Empresa *</label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={e => setFormData({...formData, name: e.target.value})}
              className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium mb-1">Nombre del Contacto</label>
            <input
              type="text"
              value={formData.contact}
              onChange={e => setFormData({...formData, contact: e.target.value})}
              className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium mb-1">Teléfono</label>
            <input
              type="tel"
              value={formData.phone}
              onChange={e => setFormData({...formData, phone: e.target.value})}
              className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium mb-1">Email</label>
            <input
              type="email"
              value={formData.email}
              onChange={e => setFormData({...formData, email: e.target.value})}
              className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
            />
          </div>

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="flex-1 px-4 py-2 border border-outline text-on-surface rounded-xl font-medium hover:bg-surface-container transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 px-4 py-2 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors"
            >
              {editingSupplier ? 'Actualizar' : 'Guardar'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal de Confirmación */}
      {supplierToDelete && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-surface-container-lowest rounded-3xl p-6 max-w-md w-full shadow-xl">
            <div className="flex justify-between items-start mb-4">
              <h3 className="text-xl font-headline font-bold text-on-surface flex items-center gap-2">
                <Trash2 className="text-error" />
                Eliminar Proveedor
              </h3>
              <button onClick={() => setSupplierToDelete(null)} className="text-on-surface-variant hover:bg-surface-container p-1 rounded-full transition-colors">
                <X size={20} />
              </button>
            </div>
            <p className="text-on-surface-variant mb-6">
              ¿Estás seguro de que deseas eliminar este proveedor? Esta acción no se puede deshacer.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setSupplierToDelete(null)}
                className="px-4 py-2 text-on-surface font-medium hover:bg-surface-container rounded-xl transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={confirmDelete}
                className="px-4 py-2 bg-error text-on-error font-medium rounded-xl hover:bg-error/90 transition-colors"
              >
                Sí, Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
