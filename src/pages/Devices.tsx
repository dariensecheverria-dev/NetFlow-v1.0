import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useAppContext } from '../context/AppContext';
import { db } from '../firebase';
import { collection, query, where, getDocs, deleteDoc, doc, getDoc, updateDoc } from 'firebase/firestore';
import { Terminal, Branch } from '../types';
import { Monitor, Trash2, AlertCircle, CheckCircle2, Info, X, MapPin, Edit2, Check, PowerOff } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { Modal } from '../components/Modal';

export const Devices: React.FC = () => {
  const { user } = useAuth();
  const { cashRegisters, users, closeCashRegister, showNotification } = useAppContext();
  const [terminals, setTerminals] = useState<Terminal[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [maxTerminals, setMaxTerminals] = useState(1);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [terminalToDelete, setTerminalToDelete] = useState<string | null>(null);
  
  // Renaming state
  const [editingTerminalId, setEditingTerminalId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  // Panic Button state
  const [panicTerminalId, setPanicTerminalId] = useState<string | null>(null);
  const [panicAmount, setPanicAmount] = useState('');
  const [panicReason, setPanicReason] = useState('Cierre forzado remoto (Botón de Pánico)');

  useEffect(() => {
    const fetchDevicesData = async () => {
      if (!user?.companyId) return;
      
      try {
        setLoading(true);
        // Fetch company limits
        const companyDoc = await getDoc(doc(db, 'companies', user.companyId));
        if (companyDoc.exists()) {
          setMaxTerminals(companyDoc.data().maxTerminals || 1);
        }

        // Fetch registered terminals
        const q = query(collection(db, 'terminals'), where('companyId', '==', user.companyId));
        const snapshot = await getDocs(q);
        const terminalsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Terminal));
        setTerminals(terminalsData);

        // Fetch branches
        const branchesQ = query(collection(db, 'branches'), where('companyId', '==', user.companyId));
        const branchesSnapshot = await getDocs(branchesQ);
        const branchesData = branchesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Branch));
        setBranches(branchesData);
      } catch (error) {
        console.error("Error fetching devices:", error);
        setMessage({ type: 'error', text: 'Error al cargar los equipos.' });
      } finally {
        setLoading(false);
      }
    };

    fetchDevicesData();
  }, [user]);

  const confirmDelete = async () => {
    if (!terminalToDelete) return;
    if (!user?.companyId) return;

    try {
      // Check if there is an open cash register for this terminal
      const q = query(
        collection(db, 'cashRegisters'),
        where('companyId', '==', user.companyId),
        where('terminalId', '==', terminalToDelete),
        where('status', '==', 'open')
      );
      const openRegistersSnapshot = await getDocs(q);

      if (!openRegistersSnapshot.empty) {
        setMessage({ type: 'error', text: 'No se puede eliminar este equipo porque tiene una caja abierta. Cierra la caja primero.' });
        setTerminalToDelete(null);
        return;
      }

      await deleteDoc(doc(db, 'terminals', terminalToDelete));
      setTerminals(terminals.filter(t => t.id !== terminalToDelete));
      setMessage({ type: 'success', text: 'Equipo eliminado correctamente.' });
    } catch (error) {
      console.error("Error deleting terminal:", error);
      setMessage({ type: 'error', text: 'Error al eliminar el equipo.' });
    } finally {
      setTerminalToDelete(null);
    }
  };

  const handleAssignBranch = async (terminalId: string, branchId: string) => {
    try {
      await updateDoc(doc(db, 'terminals', terminalId), {
        branchId: branchId || null
      });
      setTerminals(terminals.map(t => t.id === terminalId ? { ...t, branchId: branchId || undefined } : t));
      setMessage({ type: 'success', text: 'Sucursal asignada correctamente.' });
    } catch (error) {
      console.error("Error assigning branch:", error);
      setMessage({ type: 'error', text: 'Error al asignar la sucursal.' });
    }
  };

  const handleRenameTerminal = async (terminalId: string) => {
    if (!editName.trim()) return;
    try {
      await updateDoc(doc(db, 'terminals', terminalId), {
        name: editName.trim()
      });
      setTerminals(terminals.map(t => t.id === terminalId ? { ...t, name: editName.trim() } : t));
      setEditingTerminalId(null);
      showNotification('Nombre de equipo actualizado', 'success');
    } catch (error) {
      console.error("Error renaming terminal:", error);
      showNotification('Error al renombrar el equipo', 'error');
    }
  };

  const handlePanicClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!panicTerminalId) return;

    const openRegister = cashRegisters.find(r => r.terminalId === panicTerminalId && r.status === 'open');
    if (!openRegister) {
      showNotification('No hay caja abierta en este equipo', 'error');
      setPanicTerminalId(null);
      return;
    }

    const amount = Number(panicAmount);
    if (isNaN(amount) || amount < 0) {
      showNotification('Monto inválido', 'error');
      return;
    }

    try {
      await closeCashRegister(openRegister.id, amount, 'other', panicReason);
      showNotification('Caja cerrada remotamente con éxito', 'success');
      setPanicTerminalId(null);
      setPanicAmount('');
    } catch (error) {
      // Error notification handled by AppContext
      console.error("Error closing register remotely:", error);
    }
  };

  if (loading) {
    return <div className="p-8 text-center">Cargando equipos...</div>;
  }

  const isAtLimit = terminals.length >= maxTerminals;

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-headline font-bold text-on-surface">Equipos Autorizados</h1>
        <p className="text-on-surface-variant mt-1">
          Administra los computadores y dispositivos que tienen acceso al Punto de Venta.
        </p>
      </div>

      {message.text && (
        <div className={`p-4 rounded-xl flex items-start gap-3 ${
          message.type === 'error' ? 'bg-error-container/20 text-error border border-error-container' : 'bg-green-100 text-green-800 border border-green-200'
        }`}>
          {message.type === 'error' ? <AlertCircle size={20} /> : <CheckCircle2 size={20} />}
          <p className="text-sm font-medium">{message.text}</p>
        </div>
      )}

      <div className="bg-surface-container-low p-6 rounded-3xl border border-outline-variant shadow-sm">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
          <div>
            <h2 className="text-xl font-headline font-semibold">Uso de Licencia</h2>
            <p className="text-sm text-on-surface-variant mt-1">
              Tienes {terminals.length} de {maxTerminals} equipos registrados.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-48 h-3 bg-surface-container-highest rounded-full overflow-hidden">
              <div 
                className={`h-full rounded-full ${isAtLimit ? 'bg-error' : 'bg-primary'}`}
                style={{ width: `${Math.min(100, (terminals.length / maxTerminals) * 100)}%` }}
              ></div>
            </div>
            <span className="text-sm font-medium">{terminals.length}/{maxTerminals}</span>
          </div>
        </div>

        {isAtLimit && (
          <div className="mb-6 p-4 bg-secondary-container/30 text-on-secondary-container rounded-xl flex items-start gap-3 border border-secondary-container">
            <Info size={20} className="shrink-0 mt-0.5" />
            <p className="text-sm">
              Has alcanzado el límite de equipos de tu plan actual. Para conectar un nuevo dispositivo, debes eliminar uno existente o contactar a soporte para mejorar tu plan.
            </p>
          </div>
        )}

        <div className="space-y-4">
          {terminals.length === 0 ? (
            <p className="text-center text-on-surface-variant py-8">No hay equipos registrados aún. El primer equipo se registrará automáticamente al abrir el Punto de Venta.</p>
          ) : (
            terminals.map(terminal => {
              const openRegister = cashRegisters.find(r => r.terminalId === terminal.id && r.status === 'open');
              const lastUser = openRegister ? users.find(u => u.id === openRegister.openedBy) : null;

              return (
              <div key={terminal.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant rounded-2xl gap-4">
                <div className="flex items-start sm:items-center gap-4 flex-1">
                  <div className="w-12 h-12 bg-primary-container text-on-primary-container rounded-full flex items-center justify-center shrink-0">
                    <Monitor size={24} />
                  </div>
                  <div className="flex-1">
                    {editingTerminalId === terminal.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="px-2 py-1 border border-outline rounded bg-surface-container-lowest text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameTerminal(terminal.id);
                            if (e.key === 'Escape') setEditingTerminalId(null);
                          }}
                        />
                        <button onClick={() => handleRenameTerminal(terminal.id)} className="p-1 text-green-600 hover:bg-green-50 rounded">
                          <Check size={16} />
                        </button>
                        <button onClick={() => setEditingTerminalId(null)} className="p-1 text-error hover:bg-error-container/20 rounded">
                          <X size={16} />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium text-on-surface">{terminal.name}</h3>
                        <button 
                          onClick={() => {
                            setEditingTerminalId(terminal.id);
                            setEditName(terminal.name);
                          }}
                          className="p-1 text-on-surface-variant hover:text-primary hover:bg-surface-container rounded transition-colors"
                          title="Renombrar equipo"
                        >
                          <Edit2 size={14} />
                        </button>
                      </div>
                    )}
                    <p className="text-xs text-on-surface-variant font-mono mt-1">ID: {terminal.id}</p>
                    
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2">
                        <MapPin size={14} className="text-on-surface-variant" />
                        <select
                          value={terminal.branchId || ''}
                          onChange={(e) => handleAssignBranch(terminal.id, e.target.value)}
                          className="text-xs bg-surface-container-low border border-outline rounded px-2 py-1 outline-none focus:ring-1 focus:ring-primary"
                        >
                          <option value="">Sin sucursal asignada</option>
                          {branches.map(branch => (
                            <option key={branch.id} value={branch.id}>{branch.name}</option>
                          ))}
                        </select>
                      </div>
                      
                      <div className="w-px h-4 bg-outline-variant hidden sm:block"></div>
                      
                      <div className="flex items-center gap-2 text-xs">
                        <div className={`w-2 h-2 rounded-full ${openRegister ? 'bg-green-500 animate-pulse' : 'bg-on-surface-variant'}`}></div>
                        <span className={openRegister ? 'text-green-600 font-medium' : 'text-on-surface-variant'}>
                          {openRegister ? `Caja Abierta por ${lastUser?.name || 'Usuario'}` : 'Caja Cerrada'}
                        </span>
                        {openRegister && (
                          <span className="text-on-surface-variant text-[10px]">
                            ({format(parseISO(openRegister.openedAt), 'HH:mm', { locale: es })})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center gap-2 self-end sm:self-auto">
                  {openRegister && (
                    <button
                      onClick={() => setPanicTerminalId(terminal.id)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-error-container text-on-error-container hover:bg-error hover:text-on-error rounded-lg text-xs font-bold transition-colors"
                      title="Cierre Remoto (Botón de Pánico)"
                    >
                      <PowerOff size={14} />
                      Forzar Cierre
                    </button>
                  )}
                  <button
                    onClick={() => setTerminalToDelete(terminal.id)}
                    className="p-2 text-error hover:bg-error-container/20 rounded-xl transition-colors"
                    title="Eliminar equipo"
                  >
                    <Trash2 size={20} />
                  </button>
                </div>
              </div>
            )})
          )}
        </div>
      </div>

      {/* Modal de Confirmación Eliminar */}
      {terminalToDelete && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-surface-container-lowest rounded-3xl p-6 max-w-md w-full shadow-xl">
            <div className="flex justify-between items-start mb-4">
              <h3 className="text-xl font-headline font-bold text-on-surface flex items-center gap-2">
                <AlertCircle className="text-error" />
                Eliminar Equipo
              </h3>
              <button onClick={() => setTerminalToDelete(null)} className="text-on-surface-variant hover:bg-surface-container p-1 rounded-full transition-colors">
                <X size={20} />
              </button>
            </div>
            <p className="text-on-surface-variant mb-6">
              ¿Estás seguro de que deseas eliminar este equipo? Si el equipo sigue en uso, no podrá acceder al sistema hasta que se libere un cupo.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setTerminalToDelete(null)}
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

      {/* Modal Botón de Pánico */}
      <Modal
        isOpen={!!panicTerminalId}
        onClose={() => {
          setPanicTerminalId(null);
          setPanicAmount('');
        }}
        title="Cierre Remoto (Botón de Pánico)"
      >
        <form onSubmit={handlePanicClose} className="space-y-4">
          <div className="bg-error-container/20 p-4 rounded-2xl flex items-start gap-3 mb-4 border border-error/30">
            <AlertCircle className="text-error shrink-0 mt-0.5" size={20} />
            <div>
              <p className="text-sm font-bold text-error mb-1">¡Atención!</p>
              <p className="text-sm text-on-surface">
                Estás a punto de forzar el cierre de una caja que está siendo operada en otro equipo. 
                Esto desconectará al cajero y liberará el cupo del equipo.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 text-on-surface">Efectivo Físico Contado</label>
            <p className="text-xs text-on-surface-variant mb-2">
              Ingresa el monto de efectivo que hay físicamente en la caja (o 0 si no tienes acceso a ella).
            </p>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant font-bold">$</span>
              <input
                type="number"
                value={panicAmount}
                onChange={(e) => setPanicAmount(e.target.value)}
                className="w-full pl-8 pr-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-error outline-none text-lg font-bold"
                placeholder="0"
                required
                min="0"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 text-on-surface">Motivo del Cierre Forzado</label>
            <textarea
              value={panicReason}
              onChange={(e) => setPanicReason(e.target.value)}
              className="w-full px-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-error outline-none min-h-[80px]"
              required
            />
          </div>

          <div className="pt-4 flex gap-3">
            <button
              type="button"
              onClick={() => {
                setPanicTerminalId(null);
                setPanicAmount('');
              }}
              className="flex-1 py-3 bg-surface-container-low text-on-surface rounded-xl font-medium hover:bg-surface-container transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 py-3 bg-error text-on-error rounded-xl font-bold hover:bg-error/90 transition-colors shadow-lg flex items-center justify-center gap-2"
            >
              <PowerOff size={18} />
              Forzar Cierre
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
