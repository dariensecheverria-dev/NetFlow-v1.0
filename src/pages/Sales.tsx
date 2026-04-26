import React, { useState, useMemo, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { format, parseISO, isWithinInterval, startOfDay, endOfDay } from 'date-fns';
import { es } from 'date-fns/locale';
import { Receipt, Download, MapPin, Calendar, User, ChevronDown, ChevronUp, DollarSign, ShoppingBag, TrendingUp, Filter, FileText } from 'lucide-react';
import { Sale, Branch } from '../types';
import { ConfirmModal } from '../components/ConfirmModal';
import { db } from '../firebase';
import { generateReceiptPDF } from '../lib/receipt-utils';
import { collection, getDocs, query, where, deleteDoc, doc } from 'firebase/firestore';

  export const Sales: React.FC = () => {
  const { sales, products, users, currentCompany } = useAppContext();
  const { user } = useAuth();
  
  // Filters
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [selectedCashier, setSelectedCashier] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  
  // State
  const [branches, setBranches] = useState<Branch[]>([]);
  const [expandedSaleId, setExpandedSaleId] = useState<string | null>(null);
  const [saleToDelete, setSaleToDelete] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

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

  const handleDownloadReceipt = async (sale: Sale) => {
    const branch = branches.find(b => b.id === sale.branchId);
    const pdf = await generateReceiptPDF(sale, currentCompany, branch);
    pdf.save(`comprobante_${sale.id.slice(-6)}.pdf`);
  };

  const filteredSales = useMemo(() => {
    return sales.filter(s => {
      const matchBranch = selectedBranch === 'all' || s.branchId === selectedBranch;
      
      let matchCashier = true;
      if (user?.role === 'master') {
        matchCashier = selectedCashier === 'all' || s.cashierId === selectedCashier;
      } else if (user?.role === 'owner') {
        const saleUser = users.find(u => u.id === s.cashierId);
        const isAllowed = saleUser ? ['owner', 'admin', 'cashier'].includes(saleUser.role) : true;
        matchCashier = isAllowed && (selectedCashier === 'all' || s.cashierId === selectedCashier);
      } else if (user?.role === 'admin') {
        const saleUser = users.find(u => u.id === s.cashierId);
        const isAllowed = saleUser ? ['admin', 'cashier'].includes(saleUser.role) : true;
        matchCashier = isAllowed && (selectedCashier === 'all' || s.cashierId === selectedCashier);
      } else {
        // Cashiers only see their own sales
        matchCashier = s.cashierId === user?.id;
      }
      
      let matchDate = true;
      if (startDate && endDate) {
        const saleDate = parseISO(s.date);
        matchDate = isWithinInterval(saleDate, {
          start: startOfDay(new Date(`${startDate}T00:00:00`)),
          end: endOfDay(new Date(`${endDate}T00:00:00`))
        });
      } else if (startDate) {
        const saleDate = parseISO(s.date);
        matchDate = saleDate >= startOfDay(new Date(`${startDate}T00:00:00`));
      } else if (endDate) {
        const saleDate = parseISO(s.date);
        matchDate = saleDate <= endOfDay(new Date(`${endDate}T00:00:00`));
      }

      return matchBranch && matchCashier && matchDate;
    });
  }, [sales, selectedBranch, selectedCashier, startDate, endDate, user, users]);

  // Sort sales by date descending
  const sortedSales = useMemo(() => 
    [...filteredSales].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [filteredSales]
  );

  // Pagination
  const totalPages = Math.ceil(sortedSales.length / itemsPerPage);
  const paginatedSales = sortedSales.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  // Summaries
  const totalRevenue = sortedSales.reduce((sum, sale) => sum + sale.total, 0);
  const totalItemsSold = sortedSales.reduce((sum, sale) => sum + sale.items.reduce((iSum, item) => iSum + item.quantity, 0), 0);
  const averageTicket = sortedSales.length > 0 ? totalRevenue / sortedSales.length : 0;

  const getProductName = (id: string) => {
    return products.find(p => p.id === id)?.name || 'Producto Desconocido';
  };

  const getCashierName = (id: string) => {
    return users.find(u => u.id === id)?.name || 'Usuario Desconocido';
  };

  const getPaymentMethodLabel = (method: string, multiPayments?: any[]) => {
    if (method === 'multipago' && multiPayments) {
      return 'Multipago';
    }
    switch (method) {
      case 'cash': return 'Efectivo';
      case 'card': return 'Tarjeta';
      case 'transfer': return 'Transferencia';
      case 'fiado': return 'Fiado';
      default: return method;
    }
  };

  const handleExportCSV = () => {
    const headers = ['ID;Fecha;Sucursal;Cajero;Total Bruto;Descuento Total;Total Neto;Metodo de Pago;Cliente;Articulos'];
    const csvData = sortedSales.map(sale => {
      const itemsStr = sale.items.map(item => `${item.quantity}x ${getProductName(item.productId)}`).join(' | ');
      const branchName = branches.find(b => b.id === sale.branchId)?.name || '';
      const cashierName = getCashierName(sale.cashierId);
      const ticketId = `#${(sale.id || '').slice(-6).toUpperCase()}`;
      return `"${ticketId}";"${format(parseISO(sale.date), 'yyyy-MM-dd HH:mm:ss')}";"${branchName}";"${cashierName}";"${sale.subtotal || sale.total}";"${sale.totalDiscount || 0}";"${sale.total}";"${getPaymentMethodLabel(sale.paymentMethod, sale.multiPayments)}";"${sale.customerName || ''}";"${itemsStr}"`;
    });
    const csv = [...headers, ...csvData].join('\n');
    // Usar BOM para que Excel reconozca UTF-8 correctamente
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `ventas_${format(new Date(), 'yyyyMMdd')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDeleteSale = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'sales', id));
      setSaleToDelete(null);
    } catch (error) {
      console.error('Error al eliminar venta', error);
    }
  };

  const toggleRow = (id: string) => {
    setExpandedSaleId(expandedSaleId === id ? null : id);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-headline font-bold text-on-surface">Historial de Ventas</h1>
        <p className="text-on-surface-variant mt-1">
          Analiza y filtra todas las transacciones realizadas en tus sucursales.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
            <DollarSign size={24} />
          </div>
          <div>
            <p className="text-sm text-on-surface-variant font-medium">Ingresos Totales</p>
            <p className="text-2xl font-bold text-on-surface">${totalRevenue.toLocaleString('es-CL')}</p>
          </div>
        </div>
        <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
            <ShoppingBag size={24} />
          </div>
          <div>
            <p className="text-sm text-on-surface-variant font-medium">Ventas Realizadas</p>
            <p className="text-2xl font-bold text-on-surface">{sortedSales.length}</p>
          </div>
        </div>
        <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center shrink-0">
            <TrendingUp size={24} />
          </div>
          <div>
            <p className="text-sm text-on-surface-variant font-medium">Venta Promedio</p>
            <p className="text-2xl font-bold text-on-surface">${Math.round(averageTicket).toLocaleString('es-CL')}</p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-surface-container-low p-4 rounded-2xl border border-outline-variant shadow-sm flex flex-col lg:flex-row gap-4 items-end">
        <div className="flex-1 grid grid-cols-1 md:grid-cols-4 gap-4 w-full">
          {(user?.role === 'owner' || user?.role === 'master') && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-on-surface-variant flex items-center gap-1"><MapPin size={14}/> Sucursal</label>
              <select
                value={selectedBranch}
                onChange={(e) => { setSelectedBranch(e.target.value); setCurrentPage(1); }}
                className="w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="all">Todas las Sucursales</option>
                {branches.map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}
          
          {user?.role !== 'cashier' && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-on-surface-variant flex items-center gap-1"><User size={14}/> Cajero / Usuario</label>
              <select
                value={selectedCashier}
                onChange={(e) => { setSelectedCashier(e.target.value); setCurrentPage(1); }}
                className="w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="all">Todos los Usuarios</option>
                {users
                  .filter(u => {
                    if (user?.role === 'master') return true;
                    if (user?.role === 'owner') return ['owner', 'admin', 'cashier'].includes(u.role);
                    if (user?.role === 'admin') return ['admin', 'cashier'].includes(u.role);
                    return false;
                  })
                  .map(u => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-medium text-on-surface-variant flex items-center gap-1"><Calendar size={14}/> Desde</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => { setStartDate(e.target.value); setCurrentPage(1); }}
              onClick={(e) => 'showPicker' in HTMLInputElement.prototype && (e.target as HTMLInputElement).showPicker()}
              className="w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-on-surface-variant flex items-center gap-1"><Calendar size={14}/> Hasta</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => { setEndDate(e.target.value); setCurrentPage(1); }}
              onClick={(e) => 'showPicker' in HTMLInputElement.prototype && (e.target as HTMLInputElement).showPicker()}
              className="w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary cursor-pointer"
            />
          </div>
        </div>

        <button 
          onClick={handleExportCSV}
          className="flex items-center justify-center gap-2 bg-primary text-on-primary px-5 py-2.5 rounded-xl font-medium hover:bg-primary/90 transition-colors shadow-sm whitespace-nowrap w-full lg:w-auto"
          title="Exportar a Excel/CSV"
        >
          <Download size={18} />
          Exportar
        </button>
      </div>

      {/* Table */}
      <div className="bg-surface-container-lowest rounded-3xl border border-outline-variant overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low border-b border-outline-variant">
                <th className="px-6 py-4 text-sm font-semibold text-on-surface-variant">ID / Fecha</th>
                {(user?.role === 'owner' || user?.role === 'master') && (
                  <th className="px-6 py-4 text-sm font-semibold text-on-surface-variant">Sucursal</th>
                )}
                <th className="px-6 py-4 text-sm font-semibold text-on-surface-variant">Cajero</th>
                <th className="px-6 py-4 text-sm font-semibold text-on-surface-variant">Pago</th>
                <th className="px-6 py-4 text-sm font-semibold text-on-surface-variant text-right">Total</th>
                <th className="px-6 py-4 text-sm font-semibold text-on-surface-variant text-center">Detalles</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {paginatedSales.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-on-surface-variant">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Filter size={32} className="opacity-50" />
                      <p>No se encontraron ventas con los filtros actuales.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedSales.map(sale => (
                  <React.Fragment key={sale.id}>
                    <tr 
                      className={`hover:bg-surface-container-lowest/50 transition-colors cursor-pointer ${expandedSaleId === sale.id ? 'bg-surface-container-low/30' : ''}`}
                      onClick={() => toggleRow(sale.id)}
                    >
                      <td className="px-6 py-4">
                        <div className="font-medium text-on-surface">#{sale.id ? sale.id.slice(-6).toUpperCase() : '------'}</div>
                        <div className="text-xs text-on-surface-variant mt-1">
                          {format(parseISO(sale.date), "d MMM, HH:mm", { locale: es })}
                        </div>
                      </td>
                      {(user?.role === 'owner' || user?.role === 'master') && (
                        <td className="px-6 py-4 text-sm text-on-surface-variant">
                          {branches.find(b => b.id === sale.branchId)?.name || 'N/A'}
                        </td>
                      )}
                      <td className="px-6 py-4 text-sm text-on-surface-variant">
                        {getCashierName(sale.cashierId)}
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-secondary-container text-on-secondary-container">
                          {getPaymentMethodLabel(sale.paymentMethod, sale.multiPayments)}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right font-bold text-primary">
                        ${sale.total.toLocaleString('es-CL')}
                      </td>
                      <td className="px-6 py-4 text-center text-on-surface-variant">
                        <div className="flex items-center justify-center gap-2">
                          <button className="p-1 hover:bg-surface-container rounded-full transition-colors">
                            {expandedSaleId === sale.id ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                          </button>
                          {(user?.role === 'owner' || user?.role === 'master') && currentCompany?.isDemoCompany && (
                            <button
                              onClick={(e) => { e.stopPropagation(); setSaleToDelete(sale.id); }}
                              className="p-1 text-red-500 hover:bg-red-50 rounded-full transition-colors"
                              title="Eliminar venta (Playground)"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    
                    {/* Expanded Details */}
                    {expandedSaleId === sale.id && (
                      <tr className="bg-surface-container-lowest border-b border-outline-variant">
                        <td colSpan={user?.role === 'owner' || user?.role === 'master' ? 6 : 5} className="px-6 py-4">
                          <div className="bg-surface-container-low rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div>
                              <h4 className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-3 flex items-center gap-2">
                                <ShoppingBag size={14} /> Artículos Vendidos
                              </h4>
                              <ul className="space-y-2">
                                {sale.items.map((item, idx) => {
                                  const originalTotal = item.price * item.quantity;
                                  let discountAmt = 0;
                                  if (item.discount) {
                                    discountAmt = item.discountType === 'fixed' ? item.discount : originalTotal * (item.discount / 100);
                                  }
                                  
                                  return (
                                  <li key={idx} className="flex justify-between text-sm items-center">
                                    <span className="flex items-center gap-2">
                                      <span className="bg-surface-container-high px-2 py-0.5 rounded text-xs font-medium">{item.quantity}x</span>
                                      <span className="font-medium text-on-surface">{getProductName(item.productId)}</span>
                                      {item.discount && (
                                        <span className="text-[10px] bg-tertiary-container text-on-tertiary-container px-1 py-0.5 rounded ml-1">
                                          -{item.discountType === 'percentage' ? `${item.discount}%` : `$${item.discount.toLocaleString('es-CL')}`}
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-on-surface-variant flex gap-2">
                                      {item.discount && <span className="line-through opacity-50">${originalTotal.toLocaleString('es-CL')}</span>}
                                      <span>${(originalTotal - discountAmt).toLocaleString('es-CL')}</span>
                                    </span>
                                  </li>
                                )})}
                              </ul>
                              
                              <button
                                onClick={() => handleDownloadReceipt(sale)}
                                className="mt-6 flex items-center justify-center gap-2 w-full py-2.5 bg-surface-container-high text-primary rounded-xl font-bold hover:bg-primary hover:text-on-primary transition-all border border-primary/20"
                              >
                                <FileText size={18} />
                                Generar Comprobante PDF
                              </button>
                            </div>
                            
                            <div>
                              <h4 className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-3 flex items-center gap-2">
                                <Receipt size={14} /> Detalles de la Transacción
                              </h4>
                              <div className="space-y-2 text-sm">
                                {sale.customerName && (
                                  <div className="flex justify-between">
                                    <span className="text-on-surface-variant">Cliente:</span>
                                    <span className="font-medium">{sale.customerName}</span>
                                  </div>
                                )}
                                <div className="flex justify-between">
                                  <span className="text-on-surface-variant">ID Completo:</span>
                                  <span className="font-mono text-xs">{sale.id}</span>
                                </div>
                                
                                {sale.subtotal !== undefined && sale.totalDiscount !== undefined && sale.totalDiscount > 0 && (
                                  <div className="mt-4 pt-4 border-t border-outline-variant">
                                    <div className="flex justify-between text-sm">
                                      <span className="text-on-surface-variant">Subtotal:</span>
                                      <span className="font-medium">${sale.subtotal.toLocaleString('es-CL')}</span>
                                    </div>
                                    <div className="flex justify-between text-sm text-tertiary font-bold mt-1">
                                      <span className="">Descuento Total:</span>
                                      <span className="">-${sale.totalDiscount.toLocaleString('es-CL')}</span>
                                    </div>
                                  </div>
                                )}

                                {sale.paymentMethod === 'multipago' && sale.multiPayments && (
                                  <div className="mt-4 pt-4 border-t border-outline-variant">
                                    <p className="text-xs font-bold text-on-surface-variant mb-2">Desglose Multipago:</p>
                                    {sale.multiPayments.map((mp, idx) => (
                                      <div key={idx} className="flex justify-between text-sm mt-1">
                                        <span className="text-on-surface-variant">{getPaymentMethodLabel(mp.method)}</span>
                                        <span className="font-medium">${mp.amount.toLocaleString('es-CL')}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
        
        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="px-6 py-4 border-t border-outline-variant flex items-center justify-between bg-surface-container-low">
            <p className="text-sm text-on-surface-variant">
              Mostrando <span className="font-medium">{(currentPage - 1) * itemsPerPage + 1}</span> a <span className="font-medium">{Math.min(currentPage * itemsPerPage, sortedSales.length)}</span> de <span className="font-medium">{sortedSales.length}</span> ventas
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 text-sm font-medium rounded-lg border border-outline-variant hover:bg-surface-container disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Anterior
              </button>
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 text-sm font-medium rounded-lg border border-outline-variant hover:bg-surface-container disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>
      <ConfirmModal
        isOpen={!!saleToDelete}
        onClose={() => setSaleToDelete(null)}
        onConfirm={() => saleToDelete && handleDeleteSale(saleToDelete)}
        title="Eliminar Venta"
        message="¿Estás seguro de eliminar esta venta del entorno de pruebas? Esta acción no se puede deshacer."
      />
    </div>
  );
};

