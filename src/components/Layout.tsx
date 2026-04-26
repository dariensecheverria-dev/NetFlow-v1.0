import React, { useState, useMemo } from 'react';
import { Outlet, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, ShoppingCart, Package, Receipt, Settings, LogOut, Users, Building, Truck, BarChart2, Menu, X, Users2, Moon, Sun, Wallet, Monitor, Bell, Activity, Wifi, WifiOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAppContext } from '../context/AppContext';
import { translateRole } from '../lib/translations';
import { PlaygroundToolbar } from './PlaygroundToolbar';

const companyNavItems = [
  { to: '/', icon: LayoutDashboard, label: 'Panel de Control', roles: ['owner', 'admin'] },
  { to: '/pos', icon: ShoppingCart, label: 'Punto de Venta', roles: ['owner', 'admin', 'cashier'] },
  { to: '/customers', icon: Users, label: 'Clientes', roles: ['owner', 'admin', 'cashier'] },
  { to: '/inventory', icon: Package, label: 'Inventario', roles: ['owner', 'admin'] },
  { to: '/purchase-orders', icon: Truck, label: 'Órdenes de Compra', roles: ['owner', 'admin'] },
  { to: '/suppliers', icon: Users2, label: 'Proveedores', roles: ['owner', 'admin'] },
  { to: '/sales', icon: Receipt, label: 'Ventas', roles: ['owner', 'admin', 'cashier'] },
  { to: '/reports', icon: BarChart2, label: 'Reportes', roles: ['owner', 'admin'] },
  { to: '/cash-management', icon: Wallet, label: 'Gestión de Cajas', roles: ['owner', 'admin'] },
  { to: '/users', icon: Users, label: 'Personal', roles: ['owner'] },
  { to: '/devices', icon: Monitor, label: 'Equipos', roles: ['owner'] },
];

const masterNavItems = [
  { to: '/', icon: LayoutDashboard, label: 'Panel Principal' },
  { to: '/companies', icon: Building, label: 'Empresas' },
  { to: '/users', icon: Users, label: 'Usuarios Globales' },
];

export interface AppNotification {
  id: string;
  type: 'inventory' | 'billing' | 'system' | 'info';
  title: string;
  message: string;
  actionLabel?: string;
  actionPath?: string;
  isRead: boolean;
  date: Date;
}

export const Layout: React.FC = () => {
  const location = useLocation();
  const { user, logout } = useAuth();
  const { theme, toggleTheme, products, currentCompany, branches, isOnline } = useAppContext();
  const navigate = useNavigate();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);

  // Generic Notification Architecture
  const notifications = useMemo<AppNotification[]>(() => {
    const notifs: AppNotification[] = [];

    // 1. Inventory Notifications (Stock Crítico)
    const criticalStockProducts = products.filter(p => p.stock <= (p.minStock ?? 5));
    criticalStockProducts.forEach(product => {
      notifs.push({
        id: `stock-${product.id}`,
        type: 'inventory',
        title: `Stock crítico: ${product.name}`,
        message: `Quedan: ${product.stock} (Mín: ${product.minStock ?? 5})`,
        actionLabel: 'Reponer',
        actionPath: '/purchase-orders',
        isRead: false,
        date: new Date()
      });
    });

    // 2. Future Notifications (Billing, System, Trial Ending, etc.)
    // Example placeholder architecture:
    // if (user?.plan === 'trial' && daysLeft <= 3) {
    //   notifs.push({
    //     id: 'trial-ending',
    //     type: 'billing',
    //     title: 'Período de prueba por terminar',
    //     message: 'Tu prueba gratis termina en 3 días.',
    //     actionLabel: 'Ver Planes',
    //     actionPath: '/billing',
    //     isRead: false,
    //     date: new Date()
    //   });
    // }

    // Sort by date descending (newest first)
    return notifs.sort((a, b) => b.date.getTime() - a.date.getTime());
  }, [products, user]);

  const unreadCount = notifications.filter(n => !n.isRead).length;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItemsToUse = user?.role === 'master' ? masterNavItems : companyNavItems;
  
  const filteredNavItems = user?.role === 'master' 
    ? masterNavItems 
    : companyNavItems.filter(item => user && item.roles.includes(user.role));

  const currentTitle = filteredNavItems.find(item => item.to === location.pathname)?.label || 'Resumen';

  const isChangePasswordRoute = location.pathname === '/change-password';

  if (isChangePasswordRoute) {
    return (
      <div className="min-h-screen bg-surface-container-lowest">
        <main className="h-screen overflow-y-auto">
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-surface-container-lowest text-on-surface overflow-hidden">
      {/* Mobile Sidebar Overlay */}
      {isMobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-50 w-64 bg-surface-container-low border-r border-outline-variant flex flex-col transform transition-transform duration-300 ease-in-out lg:relative lg:translate-x-0 ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="p-6 flex items-center justify-between">
          <div className="flex flex-col">
            <h1 className="text-2xl font-headline font-bold text-primary flex items-center gap-2">
              <Activity size={24} className="text-primary" />
              NetFlow
            </h1>
            <p className="text-[10px] text-on-surface-variant font-bold tracking-[0.2em] uppercase mt-1 pl-1 opacity-70">by net-ce</p>
          </div>
          <button 
            className="lg:hidden p-2 text-on-surface-variant hover:bg-surface-container rounded-lg"
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <X size={24} />
          </button>
        </div>
        
        <nav className="flex-1 px-4 space-y-2 mt-4 overflow-y-auto">
          {filteredNavItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setIsMobileMenuOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 rounded-xl transition-colors font-medium ${
                  isActive
                    ? 'bg-primary-container text-on-primary-container'
                    : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                }`
              }
            >
              <item.icon size={20} />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-16 bg-surface-container-lowest border-b border-outline-variant flex items-center justify-between px-4 lg:px-8 shrink-0 relative z-30">
          <div className="flex items-center gap-3">
            <button 
              className="lg:hidden p-2 -ml-2 text-on-surface-variant hover:bg-surface-container rounded-lg"
              onClick={() => setIsMobileMenuOpen(true)}
            >
              <Menu size={24} />
            </button>
            <div className="flex flex-col">
              <h2 className="text-lg font-headline font-bold truncate leading-tight">
                {currentCompany?.name || 'SaaS POS'}
              </h2>
              <p className="text-[10px] text-on-surface-variant font-medium uppercase tracking-wider">{currentTitle}</p>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 px-4 py-1.5 bg-surface-container-low rounded-full border border-outline-variant">
            <Building size={14} className="text-primary" />
            <span className="text-xs font-bold text-on-surface">
              {branches.find(b => b.id === user?.branchId)?.name || 'Sucursal Principal'}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <div className={`hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
              isOnline ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700 animate-pulse'
            }`}>
              {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
              {isOnline ? 'En línea' : 'Sin conexión'}
            </div>

            <div className="relative">
              <button
                onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
                className="p-2 text-on-surface-variant hover:bg-surface-container rounded-full transition-colors relative"
                aria-label="Notificaciones"
              >
                <Bell size={20} />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1.5 w-2.5 h-2.5 bg-error rounded-full border-2 border-surface-container-lowest"></span>
                )}
              </button>

              {isNotificationsOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsNotificationsOpen(false)} />
                  <div className="absolute right-0 top-full mt-2 w-80 bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-xl z-50 py-2 animate-in fade-in zoom-in-95 duration-100">
                    <div className="px-4 py-3 border-b border-outline-variant flex justify-between items-center">
                      <h3 className="font-bold text-sm">Notificaciones</h3>
                      {unreadCount > 0 && (
                        <span className="bg-error-container text-on-error-container text-xs font-bold px-2 py-0.5 rounded-full">
                          {unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="max-h-96 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="p-4 text-center text-sm text-on-surface-variant">
                          ¡Todo al día! No tienes notificaciones nuevas.
                        </div>
                      ) : (
                        notifications.map(notif => (
                          <div key={notif.id} className="px-4 py-3 border-b border-outline-variant last:border-0 hover:bg-surface-container-low transition-colors">
                            <div className="flex justify-between items-start mb-2">
                              <div className="pr-2">
                                <p className="text-sm font-bold truncate">{notif.title}</p>
                                <p className={`text-xs font-medium ${notif.type === 'inventory' ? 'text-error' : 'text-on-surface-variant'}`}>
                                  {notif.message}
                                </p>
                              </div>
                            </div>
                            {notif.actionLabel && notif.actionPath && (
                              <button
                                onClick={() => {
                                  setIsNotificationsOpen(false);
                                  navigate(notif.actionPath!);
                                }}
                                className="w-full py-1.5 bg-primary-container text-on-primary-container text-xs font-bold rounded-lg hover:bg-primary hover:text-on-primary transition-colors"
                              >
                                {notif.actionLabel}
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              onClick={toggleTheme}
              className="p-2 text-on-surface-variant hover:bg-surface-container rounded-full transition-colors"
              aria-label="Toggle dark mode"
            >
              {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            
            <div className="flex items-center gap-3 pl-2 sm:pl-4 border-l border-outline-variant relative">
              <div className="hidden sm:block text-right">
                <p className="text-sm font-bold text-on-surface truncate max-w-[120px]">{user?.name}</p>
                <p className="text-[10px] text-on-surface-variant font-medium uppercase tracking-wider">{translateRole(user?.role)}</p>
              </div>
              
              <button 
                onClick={() => setIsUserDropdownOpen(!isUserDropdownOpen)}
                className="w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold uppercase shadow-sm hover:ring-4 hover:ring-primary/10 transition-all"
              >
                {user?.name?.charAt(0) || 'U'}
              </button>

              {/* User Dropdown Menu */}
              {isUserDropdownOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40"
                    onClick={() => setIsUserDropdownOpen(false)}
                  />
                  <div className="absolute right-0 top-full mt-2 w-48 bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-xl z-50 py-2 animate-in fade-in zoom-in-95 duration-100">
                    <div className="px-4 py-2 border-b border-outline-variant sm:hidden">
                      <p className="text-sm font-bold text-on-surface truncate">{user?.name}</p>
                      <p className="text-[10px] text-on-surface-variant font-medium uppercase tracking-wider">{translateRole(user?.role)}</p>
                    </div>
                    <button 
                      onClick={() => {
                        setIsUserDropdownOpen(false);
                        navigate('/settings');
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-on-surface-variant hover:bg-surface-container-high transition-colors"
                    >
                      <Settings size={18} />
                      Configuración
                    </button>
                    <button 
                      onClick={() => {
                        setIsUserDropdownOpen(false);
                        handleLogout();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-error hover:bg-error-container/50 hover:text-on-error-container transition-colors"
                    >
                      <LogOut size={18} />
                      Cerrar Sesión
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
        <div className={`flex-1 flex flex-col bg-background ${location.pathname === '/pos' ? 'overflow-hidden p-2 lg:p-4' : 'overflow-auto p-4 lg:p-8 pb-20'}`}>
          <Outlet />
        </div>
      </main>
      <PlaygroundToolbar />
    </div>
  );
};
