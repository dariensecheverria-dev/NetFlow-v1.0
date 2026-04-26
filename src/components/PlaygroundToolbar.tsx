import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useAppContext } from '../context/AppContext';
import { translateRole } from '../lib/translations';
import { Settings, User, Calendar, CreditCard, Database, Trash2, ChevronDown } from 'lucide-react';
import { Role } from '../types';

export const PlaygroundToolbar = () => {
  const [isMinimized, setIsMinimized] = useState(false);
  const { user, simulatedRole, setSimulatedRole } = useAuth();
  const { 
    currentCompany, 
    simulatedDate, 
    setSimulatedDate, 
    simulatedSubscription, 
    setSimulatedSubscription,
    showNotification,
    resetDemoData,
    injectDemoData
  } = useAppContext();

  const [injectionType, setInjectionType] = useState<'all' | 'products' | 'sales' | 'suppliers' | 'orders'>('all');

  if (!currentCompany?.isDemoCompany) return null;

  const handleStressTest = async () => {
    await injectDemoData(injectionType);
  };

  if (isMinimized) {
    return (
      <button
        onClick={() => setIsMinimized(false)}
        className="fixed bottom-20 right-4 lg:bottom-4 lg:right-4 bg-orange-500 text-white p-3 rounded-full shadow-lg z-[100] flex items-center justify-center hover:bg-orange-600 transition-colors border-2 border-gray-900"
        title="Abrir Playground"
      >
        <Settings size={24} className="animate-spin-slow" />
      </button>
    );
  }

  return (
    <div className="fixed bottom-16 lg:bottom-0 left-0 right-0 bg-gray-900 text-white z-[100] shadow-[0_-10px_40px_rgba(0,0,0,0.3)] border-t-4 border-orange-500 flex flex-col lg:flex-row lg:items-center justify-between">
      
      {/* Header / Title */}
      <div className="flex items-center justify-between p-2 lg:p-3 bg-gray-950 lg:bg-transparent border-b border-gray-800 lg:border-none">
        <div className="flex items-center gap-3">
          <div className="bg-orange-500 text-white px-2 py-1 lg:px-3 lg:py-1.5 rounded-lg font-bold flex items-center gap-2 text-xs lg:text-sm">
            <Settings size={16} className="animate-spin-slow shrink-0" />
            PLAYGROUND
          </div>
          <span className="text-gray-400 text-xs hidden xl:inline">
            Los datos generados aquí no afectan métricas reales.
          </span>
        </div>
        <button
          onClick={() => setIsMinimized(true)}
          className="text-gray-400 hover:text-white p-1 lg:hidden"
        >
          <ChevronDown size={20} />
        </button>
      </div>

      {/* Controls - Scrollable horizontally on mobile */}
      <div className="flex items-center gap-3 p-2 lg:p-3 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        
        {/* Simulador de Rol */}
        <div className="flex items-center gap-2 bg-gray-800 px-3 py-1.5 rounded-lg border border-gray-700 shrink-0">
          <User size={16} className="text-blue-400" />
          <select 
            className="bg-transparent border-none text-white outline-none cursor-pointer text-sm"
            value={simulatedRole || ''}
            onChange={(e) => setSimulatedRole(e.target.value ? e.target.value as Role : null)}
          >
            <option value="" className="text-black">Rol Real ({translateRole(user?.role)})</option>
            <option value="owner" className="text-black">Simular Dueño</option>
            <option value="admin" className="text-black">Simular Administrador</option>
            <option value="cashier" className="text-black">Simular Cajero</option>
          </select>
        </div>

        {/* Simulador de Suscripción */}
        <div className="flex items-center gap-2 bg-gray-800 px-3 py-1.5 rounded-lg border border-gray-700 shrink-0">
          <CreditCard size={16} className="text-green-400" />
          <select 
            className="bg-transparent border-none text-white outline-none cursor-pointer text-sm"
            value={simulatedSubscription || ''}
            onChange={(e) => setSimulatedSubscription(e.target.value ? e.target.value as any : null)}
          >
            <option value="" className="text-black">Suscripción Real</option>
            <option value="active" className="text-black">Forzar Activa</option>
            <option value="trial" className="text-black">Forzar Trial</option>
            <option value="overdue" className="text-black">Forzar Vencida</option>
            <option value="inactive" className="text-black">Forzar Inactiva</option>
          </select>
        </div>

        {/* Máquina del Tiempo */}
        <div className="flex items-center gap-2 bg-gray-800 px-3 py-1.5 rounded-lg border border-gray-700 shrink-0">
          <Calendar size={16} className="text-purple-400" />
          <input 
            type="date" 
            className="bg-transparent border-none text-white outline-none cursor-pointer text-sm"
            value={simulatedDate || ''}
            onChange={(e) => setSimulatedDate(e.target.value || null)}
          />
          {simulatedDate && (
            <button onClick={() => setSimulatedDate(null)} className="text-xs text-red-400 hover:text-red-300 ml-2">
              Reset
            </button>
          )}
        </div>

        <div className="h-6 w-px bg-gray-700 mx-1 shrink-0 hidden lg:block"></div>

        {/* Inyección de Datos con Selector */}
        <div className="flex items-center gap-2 bg-gray-800 px-3 py-1.5 rounded-lg border border-gray-700 shrink-0">
          <Database size={16} className="text-indigo-400" />
          <select 
            className="bg-transparent border-none text-white outline-none cursor-pointer text-sm"
            value={injectionType}
            onChange={(e) => setInjectionType(e.target.value as any)}
          >
            <option value="all" className="text-black">Todo el Ecosistema</option>
            <option value="products" className="text-black">Solo Productos</option>
            <option value="sales" className="text-black">Solo Ventas</option>
            <option value="suppliers" className="text-black">Solo Proveedores</option>
            <option value="orders" className="text-black">Solo Órdenes</option>
          </select>
          <button 
            onClick={handleStressTest}
            className="ml-2 bg-indigo-600 hover:bg-indigo-500 px-2 py-0.5 rounded text-xs transition-colors font-bold"
          >
            INYECTAR
          </button>
        </div>

        {/* Reset Button */}
        <button
          onClick={() => {
            if (window.confirm('¿Estás seguro de que deseas borrar TODOS los datos de esta empresa playground? Esta acción no se puede deshacer.')) {
              resetDemoData();
            }
          }}
          className="flex items-center gap-2 bg-red-900/50 hover:bg-red-800 border border-red-500/50 text-red-200 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors shrink-0"
        >
          <Trash2 size={14} />
          BORRAR TODO
        </button>

        <button
          onClick={() => setIsMinimized(true)}
          className="text-gray-400 hover:text-white p-1.5 ml-2 hidden lg:block bg-gray-800 rounded-lg shrink-0"
          title="Minimizar"
        >
          <ChevronDown size={18} />
        </button>

      </div>
    </div>
  );
};
