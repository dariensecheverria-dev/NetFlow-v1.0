import React, { useState, useMemo, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { 
  DollarSign, Package, TrendingUp, AlertCircle, MapPin, 
  Calendar, ArrowUpRight, ArrowDownRight, ShoppingBag, 
  Users as UsersIcon, BarChart3, PieChart as PieChartIcon,
  Activity, Award
} from 'lucide-react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell, PieChart, Pie, Legend
} from 'recharts';
import { 
  format, subDays, startOfDay, endOfDay, startOfWeek, endOfWeek, 
  startOfMonth, endOfMonth, isWithinInterval, parseISO, subWeeks, subMonths 
} from 'date-fns';
import { es } from 'date-fns/locale';
import { db } from '../firebase';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { Branch } from '../types';

type DateRange = 'today' | 'yesterday' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'custom';

const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#06B6D4', '#F97316'];

export const Dashboard: React.FC = () => {
  const { products, sales, categories, customers } = useAppContext();
  const { user } = useAuth();
  
  const [dateRange, setDateRange] = useState<DateRange>('thisMonth');
  const [customStart, setCustomStart] = useState<string>(format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [customEnd, setCustomEnd] = useState<string>(format(endOfMonth(new Date()), 'yyyy-MM-dd'));
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [branches, setBranches] = useState<Branch[]>([]);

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

  // --- Date Range Logic ---
  const { currentStart, currentEnd, prevStart, prevEnd } = useMemo(() => {
    const now = new Date();
    let start, end, pStart, pEnd;

    switch (dateRange) {
      case 'today':
        start = startOfDay(now); end = endOfDay(now);
        pStart = subDays(start, 1); pEnd = subDays(end, 1);
        break;
      case 'yesterday':
        start = startOfDay(subDays(now, 1)); end = endOfDay(subDays(now, 1));
        pStart = subDays(start, 1); pEnd = subDays(end, 1);
        break;
      case 'thisWeek':
        start = startOfWeek(now, { weekStartsOn: 1 }); end = endOfWeek(now, { weekStartsOn: 1 });
        pStart = subWeeks(start, 1); pEnd = subWeeks(end, 1);
        break;
      case 'lastWeek':
        start = startOfWeek(subWeeks(now, 1), { weekStartsOn: 1 }); end = endOfWeek(subWeeks(now, 1), { weekStartsOn: 1 });
        pStart = subWeeks(start, 1); pEnd = subWeeks(end, 1);
        break;
      case 'thisMonth':
        start = startOfMonth(now); end = endOfMonth(now);
        pStart = subMonths(start, 1); pEnd = subMonths(end, 1);
        break;
      case 'lastMonth':
        start = startOfMonth(subMonths(now, 1)); end = endOfMonth(subMonths(now, 1));
        pStart = subMonths(start, 1); pEnd = subMonths(end, 1);
        break;
      case 'custom':
        start = startOfDay(parseISO(customStart)); end = endOfDay(parseISO(customEnd));
        const diffDays = Math.ceil(Math.abs(end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
        pStart = subDays(start, diffDays); pEnd = subDays(end, diffDays);
        break;
    }
    return { currentStart: start, currentEnd: end, prevStart: pStart, prevEnd: pEnd };
  }, [dateRange, customStart, customEnd]);

  // --- Data Filtering ---
  const filterSales = (start: Date, end: Date) => {
    return sales.filter(sale => {
      const saleDate = parseISO(sale.date);
      const inRange = isWithinInterval(saleDate, { start, end });
      const matchesBranch = selectedBranch === 'all' || sale.branchId === selectedBranch;
      return inRange && matchesBranch;
    });
  };

  const currentSales = useMemo(() => filterSales(currentStart, currentEnd), [sales, currentStart, currentEnd, selectedBranch]);
  const prevSales = useMemo(() => filterSales(prevStart, prevEnd), [sales, prevStart, prevEnd, selectedBranch]);

  // --- Calculations ---
  const totalRevenue = currentSales.reduce((sum, s) => sum + s.total, 0);
  const prevRevenue = prevSales.reduce((sum, s) => sum + s.total, 0);
  const revenueVariation = prevRevenue > 0 ? ((totalRevenue - prevRevenue) / prevRevenue) * 100 : 0;

  const totalSalesCount = currentSales.length;
  const prevSalesCount = prevSales.length;
  const salesVariation = prevSalesCount > 0 ? ((totalSalesCount - prevSalesCount) / prevSalesCount) * 100 : 0;

  const avgTicket = totalSalesCount > 0 ? totalRevenue / totalSalesCount : 0;
  const prevAvgTicket = prevSalesCount > 0 ? prevRevenue / prevSalesCount : 0;
  const avgTicketVariation = prevAvgTicket > 0 ? ((avgTicket - prevAvgTicket) / prevAvgTicket) * 100 : 0;

  const totalProducts = products.filter(p => selectedBranch === 'all' || p.branchId === selectedBranch).length;
  const lowStockCount = products.filter(p => (selectedBranch === 'all' || p.branchId === selectedBranch) && p.stock <= (p.minStock || 5)).length;

  // --- Chart Data ---
  const salesByDay = useMemo(() => {
    const data: Record<string, number> = {};
    currentSales.forEach(sale => {
      const day = format(parseISO(sale.date), 'dd/MM');
      data[day] = (data[day] || 0) + sale.total;
    });
    return Object.entries(data)
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [currentSales]);

  const topProducts = useMemo(() => {
    const data: Record<string, { name: string, total: number }> = {};
    currentSales.forEach(sale => {
      sale.items.forEach(item => {
        if (!data[item.productId]) {
          const p = products.find(prod => prod.id === item.productId);
          data[item.productId] = { name: p?.name || 'Desconocido', total: 0 };
        }
        data[item.productId].total += item.price * item.quantity;
      });
    });
    return Object.values(data)
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [currentSales, products]);

  const salesByCategory = useMemo(() => {
    const data: Record<string, number> = {};
    currentSales.forEach(sale => {
      sale.items.forEach(item => {
        const p = products.find(prod => prod.id === item.productId);
        const cat = p?.category || 'General';
        data[cat] = (data[cat] || 0) + (item.price * item.quantity);
      });
    });
    return Object.entries(data)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [currentSales, products]);

  return (
    <div className="space-y-6 pb-10">
      {/* Header & Filters */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-2xl font-headline font-bold text-on-surface">Panel de Control</h1>
          <p className="text-on-surface-variant text-sm">Resumen ejecutivo de tu negocio</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          {(user?.role === 'owner' || user?.role === 'master') && (
            <div className="flex items-center gap-2 bg-surface-container-lowest px-3 py-2 rounded-xl border border-outline-variant shadow-sm">
              <MapPin size={16} className="text-on-surface-variant" />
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

          <div className="flex items-center gap-2 bg-surface-container-lowest px-3 py-2 rounded-xl border border-outline-variant shadow-sm">
            <Calendar size={16} className="text-on-surface-variant" />
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as DateRange)}
              className="bg-transparent outline-none text-sm font-medium [&>option]:bg-surface-container-lowest [&>option]:text-on-surface"
            >
              <option value="today">Hoy</option>
              <option value="yesterday">Ayer</option>
              <option value="thisWeek">Esta Semana</option>
              <option value="lastWeek">Semana Pasada</option>
              <option value="thisMonth">Este Mes</option>
              <option value="lastMonth">Mes Pasado</option>
              <option value="custom">Personalizado</option>
            </select>
          </div>

          {dateRange === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="bg-surface-container-lowest px-3 py-2 rounded-xl border border-outline-variant text-sm"
              />
              <span className="text-on-surface-variant">al</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="bg-surface-container-lowest px-3 py-2 rounded-xl border border-outline-variant text-sm"
              />
            </div>
          )}
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard 
          title="Ingresos Totales" 
          value={`$${totalRevenue.toLocaleString('es-CL')}`} 
          icon={<DollarSign className="text-primary" />} 
          variation={revenueVariation}
        />
        <StatCard 
          title="Ventas Totales" 
          value={totalSalesCount.toString()} 
          icon={<ShoppingBag className="text-secondary" />} 
          variation={salesVariation}
        />
        <StatCard 
          title="Promedio de ventas" 
          value={`$${avgTicket.toLocaleString('es-CL')}`} 
          icon={<Activity className="text-tertiary" />} 
          variation={avgTicketVariation}
        />
        <StatCard 
          title="Alertas Stock Bajo" 
          value={lowStockCount.toString()} 
          icon={<AlertCircle className="text-error" />} 
          isAlert={lowStockCount > 0}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Sales Chart */}
        <div className="lg:col-span-2 bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              <BarChart3 className="text-primary" size={20} />
              <h3 className="text-lg font-headline font-bold">Tendencia de Ventas</h3>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={salesByDay}>
                <defs>
                  <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-outline-variant)" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10 }} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--color-surface-container-high)', borderRadius: '12px', border: 'none' }}
                  formatter={(value: number) => [`$${value.toLocaleString()}`, 'Ventas']}
                />
                <Area type="monotone" dataKey="total" stroke="var(--color-primary)" strokeWidth={3} fillOpacity={1} fill="url(#colorTotal)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Categories Pie */}
        <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <PieChartIcon className="text-secondary" size={20} />
            <h3 className="text-lg font-headline font-bold">Ventas por Categoría</h3>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={salesByCategory}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {salesByCategory.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                  formatter={(value: number) => `$${value.toLocaleString()}`}
                  contentStyle={{ backgroundColor: 'var(--color-surface-container-high)', borderRadius: '12px', border: 'none' }}
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Products */}
        <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <Award className="text-tertiary" size={20} />
            <h3 className="text-lg font-headline font-bold">Productos Más Vendidos</h3>
          </div>
          <div className="space-y-4">
            {topProducts.map((product, index) => (
              <div key={index} className="flex items-center justify-between p-3 bg-surface-container-low rounded-2xl">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-sm">
                    {index + 1}
                  </div>
                  <span className="font-medium text-sm">{product.name}</span>
                </div>
                <span className="font-bold text-primary">${product.total.toLocaleString()}</span>
              </div>
            ))}
            {topProducts.length === 0 && (
              <p className="text-center py-10 text-on-surface-variant italic">No hay ventas en este periodo</p>
            )}
          </div>
        </div>

        {/* Quick Actions / Summary */}
        <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <Activity className="text-primary" size={20} />
            <h3 className="text-lg font-headline font-bold">Resumen de Inventario</h3>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 bg-surface-container-low rounded-2xl border border-outline-variant">
              <p className="text-xs text-on-surface-variant uppercase font-bold tracking-wider mb-1">Total Productos</p>
              <p className="text-2xl font-bold">{totalProducts}</p>
            </div>
            <div className="p-4 bg-surface-container-low rounded-2xl border border-outline-variant">
              <p className="text-xs text-on-surface-variant uppercase font-bold tracking-wider mb-1">Stock Crítico</p>
              <p className={`text-2xl font-bold ${lowStockCount > 0 ? 'text-error' : 'text-green-600'}`}>{lowStockCount}</p>
            </div>
            <div className="p-4 bg-surface-container-low rounded-2xl border border-outline-variant">
              <p className="text-xs text-on-surface-variant uppercase font-bold tracking-wider mb-1">Clientes</p>
              <p className="text-2xl font-bold">{customers.length}</p>
            </div>
            <div className="p-4 bg-surface-container-low rounded-2xl border border-outline-variant">
              <p className="text-xs text-on-surface-variant uppercase font-bold tracking-wider mb-1">Categorías</p>
              <p className="text-2xl font-bold">{categories.length}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const StatCard = ({ 
  title, 
  value, 
  icon, 
  variation,
  isAlert
}: { 
  title: string, 
  value: string, 
  icon: React.ReactNode,
  variation?: number,
  isAlert?: boolean
}) => {
  const isPositive = variation && variation > 0;
  const isNegative = variation && variation < 0;
  
  return (
    <div className={`bg-surface-container-lowest p-5 rounded-3xl border shadow-sm flex flex-col ${isAlert ? 'border-error/30' : 'border-outline-variant'}`}>
      <div className="flex justify-between items-start mb-4">
        <div className={`p-3 rounded-2xl ${isAlert ? 'bg-error/10' : 'bg-surface-container'}`}>
          {icon}
        </div>
        {variation !== undefined && variation !== 0 && (
          <div className={`flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full ${
            isPositive ? 'bg-green-100 text-green-800' : 
            isNegative ? 'bg-red-100 text-red-800' : 
            'bg-surface-container-high text-on-surface-variant'
          }`}>
            {isPositive ? <ArrowUpRight size={14} /> : isNegative ? <ArrowDownRight size={14} /> : null}
            {Math.abs(variation).toFixed(1)}%
          </div>
        )}
      </div>
      <div>
        <h4 className={`text-2xl font-headline font-bold ${isAlert ? 'text-error' : 'text-on-surface'}`}>{value}</h4>
        <p className="text-sm font-medium text-on-surface-variant mt-1">{title}</p>
      </div>
    </div>
  );
};
