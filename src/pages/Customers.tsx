import React, { useState, useMemo } from 'react';
import { useAppContext } from '../context/AppContext';
import { Customer, DebtPayment } from '../types';
import { Search, Plus, Edit, Trash2, Users, AlertCircle, Phone, Mail, MapPin, Wallet, History, ArrowDownCircle } from 'lucide-react';
import { Modal } from '../components/Modal';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

export const Customers: React.FC = () => {
  const { 
    customers, addCustomer, updateCustomer, deleteCustomer, 
    debtPayments, addDebtPayment, showNotification, getSystemDate 
  } = useAppContext();
  
  const [searchQuery, setSearchQuery] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    rut: '',
    email: '',
    phone: '',
    address: '',
    notes: '',
    creditLimit: 0
  });

  const [paymentData, setPaymentData] = useState({
    amount: 0,
    paymentMethod: 'cash' as 'cash' | 'card' | 'transfer',
    notes: ''
  });

  const filteredCustomers = useMemo(() => {
    return customers.filter(customer => 
      customer.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      customer.rut?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      customer.email?.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [customers, searchQuery]);

  const handleOpenModal = (customer?: Customer) => {
    if (customer) {
      setEditingCustomer(customer);
      setFormData({
        name: customer.name,
        rut: customer.rut || '',
        email: customer.email || '',
        phone: customer.phone || '',
        address: customer.address || '',
        notes: customer.notes || '',
        creditLimit: customer.creditLimit || 0
      });
    } else {
      setEditingCustomer(null);
      setFormData({
        name: '',
        rut: '',
        email: '',
        phone: '',
        address: '',
        notes: '',
        creditLimit: 0
      });
    }
    setShowModal(true);
  };

  const handleOpenPaymentModal = (customer: Customer) => {
    setSelectedCustomer(customer);
    setPaymentData({
      amount: 0,
      paymentMethod: 'cash',
      notes: ''
    });
    setShowPaymentModal(true);
  };

  const handleOpenHistoryModal = (customer: Customer) => {
    setSelectedCustomer(customer);
    setShowHistoryModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    try {
      if (editingCustomer) {
        updateCustomer(editingCustomer.id, formData);
        showNotification('Cliente actualizado exitosamente');
      } else {
        addCustomer({ ...formData, currentBalance: 0 });
        showNotification('Cliente agregado exitosamente');
      }
      setShowModal(false);
    } catch (error) {
      console.error("Error saving customer:", error);
    }
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;

    try {
      await addDebtPayment({
        customerId: selectedCustomer.id,
        amount: paymentData.amount,
        paymentMethod: paymentData.paymentMethod,
        notes: paymentData.notes
      });
      setShowPaymentModal(false);
    } catch (error) {
      console.error("Error registering payment:", error);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCustomer(id);
      showNotification('Cliente eliminado exitosamente');
      setShowDeleteConfirm(null);
    } catch (error) {
      console.error("Error deleting customer:", error);
    }
  };

  const customerPayments = useMemo(() => {
    if (!selectedCustomer) return [];
    return debtPayments
      .filter(p => p.customerId === selectedCustomer.id)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [debtPayments, selectedCustomer]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h1 className="text-2xl font-bold text-on-surface flex items-center gap-2">
          <Users className="text-primary" />
          Directorio de Clientes
        </h1>
        <button
          onClick={() => handleOpenModal()}
          className="bg-primary text-on-primary px-4 py-2 rounded-xl font-medium hover:bg-primary/90 transition-colors flex items-center gap-2"
        >
          <Plus size={20} />
          Nuevo Cliente
        </button>
      </div>

      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant overflow-hidden shadow-sm">
        <div className="p-4 border-b border-outline-variant bg-surface-container-low">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" size={20} />
            <input
              type="text"
              placeholder="Buscar por nombre, RUT o email..."
              className="w-full pl-10 pr-4 py-2 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-surface-container-low text-on-surface-variant">
              <tr>
                <th className="text-left py-3 px-4 font-medium">Nombre / RUT</th>
                <th className="text-left py-3 px-4 font-medium">Contacto</th>
                <th className="text-left py-3 px-4 font-medium text-center">Crédito / Saldo</th>
                <th className="text-right py-3 px-4 font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-on-surface-variant">
                    No se encontraron clientes.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((customer) => (
                  <tr key={customer.id} className="hover:bg-surface-container-low/50 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-on-surface">{customer.name}</div>
                      {customer.rut && <div className="text-sm text-on-surface-variant">{customer.rut}</div>}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-col gap-1">
                        {customer.email && (
                          <div className="flex items-center gap-2 text-sm text-on-surface-variant">
                            <Mail size={14} />
                            {customer.email}
                          </div>
                        )}
                        {customer.phone && (
                          <div className="flex items-center gap-2 text-sm text-on-surface-variant">
                            <Phone size={14} />
                            {customer.phone}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-col items-center gap-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-on-surface-variant">Límite:</span>
                          <span className="font-medium text-sm">
                            {customer.creditLimit ? `$${customer.creditLimit.toLocaleString()}` : 'Sin límite'}
                          </span>
                        </div>
                        { (customer.currentBalance || 0) > 0 ? (
                          <div className="px-3 py-1 rounded-full text-xs font-bold bg-error-container text-on-error-container">
                            Deuda: ${(customer.currentBalance || 0).toLocaleString()}
                          </div>
                        ) : (
                          <div className="px-3 py-1 rounded-full text-xs font-bold bg-green-100 text-green-800">
                            { (customer.currentBalance || 0) < 0 
                              ? `Saldo a favor: $${Math.abs(customer.currentBalance || 0).toLocaleString()}`
                              : 'Al día'
                            }
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => handleOpenPaymentModal(customer)}
                          className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                          title="Registrar Abono"
                        >
                          <ArrowDownCircle size={18} />
                        </button>
                        <button
                          onClick={() => handleOpenHistoryModal(customer)}
                          className="p-2 text-on-surface-variant hover:bg-surface-container rounded-lg transition-colors"
                          title="Ver Historial de Pagos"
                        >
                          <History size={18} />
                        </button>
                        <button
                          onClick={() => handleOpenModal(customer)}
                          className="p-2 text-primary hover:bg-primary/10 rounded-lg transition-colors"
                          title="Editar cliente"
                        >
                          <Edit size={18} />
                        </button>
                        <button
                          onClick={() => setShowDeleteConfirm(customer.id)}
                          className="p-2 text-error hover:bg-error/10 rounded-lg transition-colors"
                          title="Eliminar cliente"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add/Edit */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editingCustomer ? 'Editar Cliente' : 'Nuevo Cliente'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-on-surface mb-1">Nombre Completo *</label>
              <input
                type="text"
                required
                className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-on-surface mb-1">RUT</label>
              <input
                type="text"
                className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
                value={formData.rut}
                onChange={(e) => setFormData({ ...formData, rut: e.target.value })}
                placeholder="12.345.678-9"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-on-surface mb-1">Límite de Crédito ($)</label>
              <input
                type="number"
                min="0"
                className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
                value={formData.creditLimit}
                onChange={(e) => setFormData({ ...formData, creditLimit: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-on-surface mb-1">Teléfono</label>
              <input
                type="tel"
                className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="+56 9 1234 5678"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-on-surface mb-1">Email</label>
              <input
                type="email"
                className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="correo@ejemplo.com"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-on-surface mb-1">Dirección</label>
              <input
                type="text"
                className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-on-surface mb-1">Notas (Opcional)</label>
              <textarea
                className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none resize-none"
                rows={2}
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="px-4 py-2 text-on-surface-variant hover:bg-surface-container rounded-xl transition-colors font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="bg-primary text-on-primary px-6 py-2 rounded-xl font-medium hover:bg-primary/90 transition-colors"
            >
              {editingCustomer ? 'Guardar Cambios' : 'Agregar Cliente'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Payment Modal */}
      <Modal
        isOpen={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        title={`Registrar Abono - ${selectedCustomer?.name}`}
      >
        <form onSubmit={handlePaymentSubmit} className="space-y-4">
          <div className="bg-primary/10 p-4 rounded-xl mb-4">
            <div className="flex justify-between items-center">
              <span className="text-sm font-medium text-primary">
                {(selectedCustomer?.currentBalance || 0) >= 0 ? 'Deuda Actual:' : 'Saldo a Favor:'}
              </span>
              <span className="text-xl font-bold text-primary">
                ${Math.abs(selectedCustomer?.currentBalance || 0).toLocaleString()}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-on-surface mb-1">Monto del Abono ($) *</label>
            <input
              type="number"
              required
              min="1"
              className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none text-lg font-bold"
              value={paymentData.amount || ''}
              onChange={(e) => setPaymentData({ ...paymentData, amount: Number(e.target.value) })}
            />
            {selectedCustomer && (selectedCustomer.currentBalance || 0) > 0 && paymentData.amount > selectedCustomer.currentBalance && (
              <p className="text-[10px] text-primary font-medium mt-1">
                * El monto excede la deuda. El excedente quedará como saldo a favor.
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-on-surface mb-1">Método de Pago</label>
            <select
              className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
              value={paymentData.paymentMethod}
              onChange={(e) => setPaymentData({ ...paymentData, paymentMethod: e.target.value as any })}
            >
              <option value="cash">Efectivo</option>
              <option value="card">Tarjeta</option>
              <option value="transfer">Transferencia</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-on-surface mb-1">Notas / Referencia</label>
            <input
              type="text"
              className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
              value={paymentData.notes}
              onChange={(e) => setPaymentData({ ...paymentData, notes: e.target.value })}
              placeholder="Ej: Pago parcial, transferencia #123"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={() => setShowPaymentModal(false)}
              className="px-4 py-2 text-on-surface-variant hover:bg-surface-container rounded-xl transition-colors font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="bg-green-600 text-white px-6 py-2 rounded-xl font-medium hover:bg-green-700 transition-colors flex items-center gap-2"
            >
              <Wallet size={18} />
              Confirmar Abono
            </button>
          </div>
        </form>
      </Modal>

      {/* History Modal */}
      <Modal
        isOpen={showHistoryModal}
        onClose={() => setShowHistoryModal(false)}
        title={`Historial de Pagos - ${selectedCustomer?.name}`}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="max-h-[400px] overflow-y-auto">
            <table className="w-full">
              <thead className="sticky top-0 bg-surface-container-lowest border-b border-outline-variant">
                <tr className="text-xs text-on-surface-variant uppercase tracking-wider">
                  <th className="text-left py-2 px-4 font-bold">Fecha</th>
                  <th className="text-left py-2 px-4 font-bold">Método</th>
                  <th className="text-left py-2 px-4 font-bold">Notas</th>
                  <th className="text-right py-2 px-4 font-bold">Monto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {customerPayments.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-on-surface-variant italic">
                      No se registran abonos para este cliente.
                    </td>
                  </tr>
                ) : (
                  customerPayments.map((payment) => (
                    <tr key={payment.id} className="text-sm">
                      <td className="py-3 px-4">
                        {format(new Date(payment.date), 'dd/MM/yy HH:mm', { locale: es })}
                      </td>
                      <td className="py-3 px-4">
                        <span className="capitalize">{payment.paymentMethod === 'cash' ? 'Efectivo' : payment.paymentMethod === 'card' ? 'Tarjeta' : 'Transf.'}</span>
                      </td>
                      <td className="py-3 px-4 text-on-surface-variant italic">
                        {payment.notes || '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-green-600">
                        ${payment.amount.toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end pt-4">
            <button
              onClick={() => setShowHistoryModal(false)}
              className="px-6 py-2 bg-surface-container text-on-surface rounded-xl font-medium hover:bg-surface-container-high transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(null)}
        title="Eliminar Cliente"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 text-error bg-error/10 p-4 rounded-xl">
            <AlertCircle size={24} />
            <p className="font-medium">¿Estás seguro de que deseas eliminar este cliente?</p>
          </div>
          <p className="text-on-surface-variant text-sm">
            Esta acción no se puede deshacer. El historial de ventas y pagos asociado a este cliente se mantendrá, pero el perfil será eliminado.
          </p>
          <div className="flex justify-end gap-3 pt-4">
            <button
              onClick={() => setShowDeleteConfirm(null)}
              className="px-4 py-2 text-on-surface-variant hover:bg-surface-container rounded-xl transition-colors font-medium"
            >
              Cancelar
            </button>
            <button
              onClick={() => showDeleteConfirm && handleDelete(showDeleteConfirm)}
              className="bg-error text-on-error px-6 py-2 rounded-xl font-medium hover:bg-error/90 transition-colors"
            >
              Eliminar
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
