import React, { useState, useMemo, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { format, startOfDay, endOfDay, isWithinInterval, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { db } from '../firebase';
import { collection, getDocs, query, where, deleteDoc, doc } from 'firebase/firestore';
import { Branch, Terminal } from '../types';
import { ConfirmModal } from '../components/ConfirmModal';
import { 
  Banknote, 
  Calendar, 
  User, 
  AlertTriangle, 
  CheckCircle2, 
  Search, 
  Filter,
  ArrowUpRight,
  ArrowDownRight,
  Info,
  ChevronDown,
  ChevronUp,
  MapPin,
  Monitor,
  Trash2
} from 'lucide-react';

export const CashManagement: React.FC = () => {
  const { cashRegisters, cashMovements, users, currentCompany } = useAppContext();
  const { user: currentUser } = useAuth();
  
  const [dateRange, setDateRange] = useState({
    start: format(startOfDay(new Date()), 'yyyy-MM-dd'),
    end: format(endOfDay(new Date()), 'yyyy-MM-dd')
  });
  const [selectedCashier, setSelectedCashier] = useState('all');
  const [selectedBranch, setSelectedBranch] = useState('all');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [terminals, setTerminals] = useState<Terminal[]>([]);
  const [expandedRegister, setExpandedRegister] = useState<string | null>(null);
  const [registerToDelete, setRegisterToDelete] = useState<string | null>(null);
  const [movementToDelete, setMovementToDelete] = useState<{registerId: string, movementId: string} | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      if (currentUser?.companyId) {
        // Fetch Branches
        const bQuery = query(collection(db, 'branches'), where('companyId', '==', currentUser.companyId));
        const bSnap = await getDocs(bQuery);
        setBranches(bSnap.docs.map(d => ({ id: d.id, ...d.data() } as Branch)));

        // Fetch Terminals
        const tQuery = query(collection(db, 'terminals'), where('companyId', '==', currentUser.companyId));
        const tSnap = await getDocs(tQuery);
        setTerminals(tSnap.docs.map(d => ({ id: d.id, ...d.data() } as Terminal)));
      }
    };
    fetchData();
  }, [currentUser?.companyId]);

  const getTerminalName = (id: string) => {
    if (!id) return 'Caja Genérica';
    const terminal = terminals.find(t => t.id === id);
    return terminal ? terminal.name : `Caja ${id.slice(-4).toUpperCase()}`;
  };

  const filteredRegisters = useMemo(() => {
    return cashRegisters
      .filter(r => {
        const date = parseISO(r.openedAt);
        const inRange = isWithinInterval(date, {
          start: startOfDay(parseISO(dateRange.start)),
          end: endOfDay(parseISO(dateRange.end))
        });
        const matchesCashier = selectedCashier === 'all' || r.cashierId === selectedCashier;
        const matchesBranch = selectedBranch === 'all' || r.branchId === selectedBranch;
        return inRange && matchesCashier && matchesBranch;
      })
      .sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime());
  }, [cashRegisters, dateRange, selectedCashier, selectedBranch]);

  const stats = useMemo(() => {
    const closed = filteredRegisters.filter(r => r.status === 'closed');
    const totalExpected = closed.reduce((sum, r) => sum + (r.expectedAmount || 0), 0);
    const totalActual = closed.reduce((sum, r) => sum + (r.actualAmount || 0), 0);
    const totalDifference = totalActual - totalExpected;
    const registersWithDiff = closed.filter(r => Math.abs(r.difference || 0) > 0.01).length;

    return {
      totalExpected,
      totalActual,
      totalDifference,
      registersWithDiff,
      totalRegisters: filteredRegisters.length,
      openRegisters: filteredRegisters.filter(r => r.status === 'open').length
    };
  }, [filteredRegisters]);

  const getCashierName = (id: string) => {
    const cashier = users.find(u => u.id === id);
    return cashier ? cashier.name : id;
  };

  const getReasonLabel = (reason?: string) => {
    switch (reason) {
      case 'change_error': return 'Error de vuelto';
      case 'unregistered_sale': return 'Venta no registrada';
      case 'theft_loss': return 'Robo/pérdida';
      case 'other': return 'Otro';
      default: return 'No especificado';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-headline font-bold text-on-surface">Gestión de Cajas</h1>
          <p className="text-on-surface-variant">Control de turnos, arqueos y diferencias de efectivo</p>
        </div>
        
        <div className="flex flex-wrap gap-3">
          {(currentUser?.role === 'owner' || currentUser?.role === 'master') && (
            <div className="flex items-center gap-2 bg-surface-container-low px-3 py-2 rounded-xl border border-outline-variant">
              <MapPin size={18} className="text-on-surface-variant" />
              <select 
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="bg-transparent border-none text-sm focus:ring-0 outline-none font-medium [&>option]:bg-surface-container-low [&>option]:text-on-surface"
              >
                <option value="all">Todas las Sucursales</option>
                {branches.map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}
          <div className="flex items-center gap-2 bg-surface-container-low px-3 py-2 rounded-xl border border-outline-variant">
            <Calendar size={18} className="text-on-surface-variant" />
            <input 
              type="date" 
              value={dateRange.start}
              onChange={(e) => setDateRange(prev => ({ ...prev, start: e.target.value }))}
              className="bg-transparent border-none text-sm focus:ring-0 outline-none"
            />
            <span className="text-on-surface-variant">-</span>
            <input 
              type="date" 
              value={dateRange.end}
              onChange={(e) => setDateRange(prev => ({ ...prev, end: e.target.value }))}
              className="bg-transparent border-none text-sm focus:ring-0 outline-none"
            />
          </div>

          <div className="flex items-center gap-2 bg-surface-container-low px-3 py-2 rounded-xl border border-outline-variant">
            <User size={18} className="text-on-surface-variant" />
            <select
              value={selectedCashier}
              onChange={(e) => setSelectedCashier(e.target.value)}
              className="bg-transparent border-none text-sm focus:ring-0 outline-none min-w-[120px] [&>option]:bg-surface-container-low [&>option]:text-on-surface"
            >
              <option value="all">Todos los cajeros</option>
              {users.filter(u => u.role === 'cashier' || u.role === 'admin' || u.role === 'owner').map(u => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant shadow-sm">
          <div className="flex justify-between items-start mb-2">
            <div className="p-2 bg-primary/10 rounded-lg">
              <Banknote className="text-primary" size={20} />
            </div>
            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Efectivo Real</span>
          </div>
          <div className="text-2xl font-bold text-on-surface">${stats.totalActual.toLocaleString()}</div>
          <div className="text-xs text-on-surface-variant mt-1">Total contado en cierres</div>
        </div>

        <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant shadow-sm">
          <div className="flex justify-between items-start mb-2">
            <div className={`p-2 rounded-lg ${stats.totalDifference < 0 ? 'bg-error/10' : 'bg-green-100'}`}>
              <AlertTriangle className={stats.totalDifference < 0 ? 'text-error' : 'text-green-600'} size={20} />
            </div>
            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Diferencia Total</span>
          </div>
          <div className={`text-2xl font-bold ${stats.totalDifference < 0 ? 'text-error' : 'text-green-600'}`}>
            ${stats.totalDifference.toLocaleString()}
          </div>
          <div className="text-xs text-on-surface-variant mt-1">Sobrantes vs Faltantes</div>
        </div>

        <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant shadow-sm">
          <div className="flex justify-between items-start mb-2">
            <div className="p-2 bg-secondary/10 rounded-lg">
              <Info className="text-secondary" size={20} />
            </div>
            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Inconsistencias</span>
          </div>
          <div className="text-2xl font-bold text-on-surface">{stats.registersWithDiff}</div>
          <div className="text-xs text-on-surface-variant mt-1">Cierres con diferencias</div>
        </div>

        <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant shadow-sm">
          <div className="flex justify-between items-start mb-2">
            <div className="p-2 bg-tertiary/10 rounded-lg">
              <CheckCircle2 className="text-tertiary" size={20} />
            </div>
            <span className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Estado Turnos</span>
          </div>
          <div className="text-2xl font-bold text-on-surface">{stats.openRegisters} / {stats.totalRegisters}</div>
          <div className="text-xs text-on-surface-variant mt-1">Cajas abiertas actualmente</div>
        </div>
      </div>

      {/* History Table */}
      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant shadow-sm overflow-hidden">
        <div className="p-4 border-b border-outline-variant bg-surface-container-low flex justify-between items-center">
          <h3 className="font-bold text-on-surface">Historial de Turnos</h3>
          <div className="text-xs text-on-surface-variant font-medium">
            Mostrando {filteredRegisters.length} registros
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low/50 text-on-surface-variant text-xs uppercase tracking-wider">
                <th className="px-6 py-4 font-bold">Cajero / Terminal</th>
                <th className="px-6 py-4 font-bold">Apertura / Cierre</th>
                <th className="px-6 py-4 font-bold">Monto Inicial</th>
                <th className="px-6 py-4 font-bold">Esperado</th>
                <th className="px-6 py-4 font-bold">Real</th>
                <th className="px-6 py-4 font-bold">Diferencia</th>
                <th className="px-6 py-4 font-bold">Estado</th>
                <th className="px-6 py-4 font-bold"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {filteredRegisters.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-on-surface-variant">
                    No se encontraron registros de caja para este período.
                  </td>
                </tr>
              ) : (
                filteredRegisters.map(register => (
                  <React.Fragment key={register.id}>
                    <tr 
                      className={`hover:bg-surface-container-low transition-colors cursor-pointer ${expandedRegister === register.id ? 'bg-surface-container-low' : ''}`}
                      onClick={() => setExpandedRegister(expandedRegister === register.id ? null : register.id)}
                    >
                      <td className="px-6 py-4">
                        <div className="font-bold text-on-surface">{getCashierName(register.cashierId)}</div>
                        <div className="text-[10px] text-on-surface-variant uppercase tracking-tighter flex items-center gap-1">
                          <Monitor size={10} /> {getTerminalName(register.terminalId)}
                          {(currentUser?.role === 'owner' || currentUser?.role === 'master') && (
                            <> • {branches.find(b => b.id === register.branchId)?.name || 'N/A'}</>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm">
                          <span className="text-on-surface-variant">A:</span> {format(parseISO(register.openedAt), 'dd/MM HH:mm')}
                        </div>
                        {register.closedAt && (
                          <div className="text-sm">
                            <span className="text-on-surface-variant">C:</span> {format(parseISO(register.closedAt), 'dd/MM HH:mm')}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 font-medium">${register.initialAmount.toLocaleString()}</td>
                      <td className="px-6 py-4 text-on-surface-variant">
                        {register.status === 'closed' ? `$${register.expectedAmount?.toLocaleString()}` : '-'}
                      </td>
                      <td className="px-6 py-4 font-bold">
                        {register.status === 'closed' ? `$${register.actualAmount?.toLocaleString()}` : '-'}
                      </td>
                      <td className="px-6 py-4">
                        {register.status === 'closed' ? (
                          <span className={`font-bold ${Math.abs(register.difference || 0) < 0.01 ? 'text-on-surface-variant' : (register.difference! < 0 ? 'text-error' : 'text-green-600')}`}>
                            ${register.difference?.toLocaleString()}
                          </span>
                        ) : '-'}
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          register.status === 'open' 
                            ? 'bg-primary/10 text-primary' 
                            : 'bg-surface-container text-on-surface-variant'
                        }`}>
                          {register.status === 'open' ? 'Abierta' : 'Cerrada'}
                        </span>
                      </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {(currentUser?.role === 'owner' || currentUser?.role === 'master') && currentCompany?.isDemoCompany && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setRegisterToDelete(register.id);
                            }}
                            className="p-1 text-red-500 hover:bg-red-50 rounded-full transition-colors"
                            title="Eliminar Turno (Playground)"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                        {expandedRegister === register.id ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </div>
                    </td>
                    </tr>
                    
                    {expandedRegister === register.id && (
                      <tr className="bg-surface-container-low/30">
                        <td colSpan={8} className="px-6 py-6">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                            {/* Totals Summary */}
                            <div className="space-y-3">
                              <h4 className="text-xs font-bold text-on-surface-variant uppercase tracking-widest">Resumen de Totales</h4>
                              <div className="space-y-2 text-sm">
                                <div className="flex justify-between">
                                  <span className="text-on-surface-variant">Ventas Efectivo:</span>
                                  <span className="font-medium">${register.totals?.cash.toLocaleString() || '0'}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-on-surface-variant">Ventas Tarjeta:</span>
                                  <span className="font-medium">${register.totals?.card.toLocaleString() || '0'}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-on-surface-variant">Ventas Transferencia:</span>
                                  <span className="font-medium">${register.totals?.transfer.toLocaleString() || '0'}</span>
                                </div>
                                <div className="flex justify-between pt-2 border-t border-outline-variant">
                                  <span className="text-on-surface-variant">Entradas de Caja:</span>
                                  <span className="font-medium text-green-600">+${register.totals?.in.toLocaleString() || '0'}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-on-surface-variant">Salidas de Caja:</span>
                                  <span className="font-medium text-error">-${register.totals?.out.toLocaleString() || '0'}</span>
                                </div>
                              </div>
                            </div>

                            {/* Observations & Differences */}
                            <div className="space-y-3">
                              <h4 className="text-xs font-bold text-on-surface-variant uppercase tracking-widest">Movimientos de Caja</h4>
                              <div className="space-y-2 max-h-[200px] overflow-y-auto pr-2 custom-scrollbar">
                                {cashMovements.filter(m => m.registerId === register.id).length === 0 ? (
                                  <p className="text-sm text-on-surface-variant italic">No hay movimientos registrados.</p>
                                ) : (
                                  cashMovements.filter(m => m.registerId === register.id).map(m => (
                                    <div key={m.id} className="flex items-start gap-3 p-2 bg-surface-container-lowest rounded-lg border border-outline-variant">
                                      {m.type === 'in' ? (
                                        <ArrowUpRight size={16} className="text-green-600 mt-0.5 shrink-0" />
                                      ) : (
                                        <ArrowDownRight size={16} className="text-error mt-0.5 shrink-0" />
                                      )}
                                      <div className="flex-1 min-w-0">
                                        <div className="flex justify-between items-center mb-0.5">
                                          <span className={`text-xs font-bold ${m.type === 'in' ? 'text-green-600' : 'text-error'}`}>
                                            {m.type === 'in' ? 'Entrada' : 'Salida'}
                                          </span>
                                          <span className="text-[10px] text-on-surface-variant">
                                            {format(parseISO(m.date), 'HH:mm')}
                                          </span>
                                        </div>
                                        <p className="text-sm font-bold text-on-surface">${m.amount.toLocaleString()}</p>
                                        <p className="text-[11px] text-on-surface-variant truncate" title={m.reason}>
                                          {m.reason}
                                        </p>
                                      </div>
                                      {(currentUser?.role === 'owner' || currentUser?.role === 'master') && currentCompany?.isDemoCompany && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setMovementToDelete({ registerId: register.id, movementId: m.id });
                                          }}
                                          className="p-1 text-red-500 hover:bg-red-50 rounded-full transition-colors ml-1 opacity-50 hover:opacity-100"
                                          title="Eliminar movimiento (Playground)"
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      )}
                                    </div>
                                  ))
                                )}
                              </div>

                              <h4 className="text-xs font-bold text-on-surface-variant uppercase tracking-widest pt-4">Observaciones de Turno</h4>
                              <div className="space-y-4">
                                {register.openingObservation && (
                                  <div>
                                    <div className="text-[10px] font-bold text-primary uppercase mb-1">Apertura (Diferencia Inicial)</div>
                                    <p className="text-sm bg-surface-container-lowest p-3 rounded-lg border border-outline-variant">
                                      {register.openingObservation}
                                    </p>
                                  </div>
                                )}
                                {register.status === 'closed' && (
                                  <div>
                                    <div className="text-[10px] font-bold text-error uppercase mb-1">Cierre ({getReasonLabel(register.differenceReason)})</div>
                                    <p className="text-sm bg-surface-container-lowest p-3 rounded-lg border border-outline-variant">
                                      {register.differenceObservation || 'Sin observaciones adicionales.'}
                                    </p>
                                  </div>
                                )}
                                {!register.openingObservation && !register.differenceObservation && (
                                  <p className="text-sm text-on-surface-variant italic">No hay observaciones registradas.</p>
                                )}
                              </div>
                            </div>

                            {/* Actions / Audit */}
                            <div className="space-y-3">
                              <h4 className="text-xs font-bold text-on-surface-variant uppercase tracking-widest">Auditoría</h4>
                              <div className="space-y-2 text-xs">
                                <div className="flex justify-between">
                                  <span className="text-on-surface-variant">ID Registro:</span>
                                  <span className="font-mono">{register.id}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-on-surface-variant">Empresa:</span>
                                  <span>{currentCompany?.name || register.companyId}</span>
                                </div>
                                {register.branchId && (
                                  <div className="flex justify-between">
                                    <span className="text-on-surface-variant">Sucursal:</span>
                                    <span>{branches.find(b => b.id === register.branchId)?.name || register.branchId}</span>
                                  </div>
                                )}
                                <div className="pt-4">
                                  <button className="w-full py-2 bg-surface-container-lowest border border-outline rounded-lg font-bold hover:bg-surface-container transition-colors">
                                    Descargar Comprobante
                                  </button>
                                </div>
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
      </div>
      <ConfirmModal
        isOpen={!!registerToDelete}
        onClose={() => setRegisterToDelete(null)}
        onConfirm={async () => {
          if (registerToDelete) {
            try {
              await deleteDoc(doc(db, 'cashRegisters', registerToDelete));
              setRegisterToDelete(null);
            } catch (error) {
              console.error('Error al eliminar turno', error);
            }
          }
        }}
        title="Eliminar Turno"
        message="¿Estás seguro de eliminar este turno del entorno de pruebas? Esta acción no se puede deshacer."
      />

      <ConfirmModal
        isOpen={!!movementToDelete}
        onClose={() => setMovementToDelete(null)}
        onConfirm={async () => {
          if (movementToDelete) {
            try {
              await deleteDoc(doc(db, 'cashMovements', movementToDelete.movementId));
              setMovementToDelete(null);
            } catch (error) {
              console.error('Error al eliminar movimiento', error);
            }
          }
        }}
        title="Eliminar Movimiento"
        message="¿Eliminar este movimiento de caja del entorno de pruebas?"
      />

    </div>
  );
};
