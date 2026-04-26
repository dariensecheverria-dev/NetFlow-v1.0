import React, { useState, useMemo, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { 
  DollarSign, TrendingUp, TrendingDown, Package, Award, 
  AlertTriangle, Calendar, Download, FileText, ShoppingCart,
  ArrowUpRight, ArrowDownRight, Activity, MapPin
} from 'lucide-react';
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  BarChart, Bar, Legend, Cell, PieChart, Pie
} from 'recharts';
import { 
  format, subDays, startOfDay, endOfDay, startOfWeek, endOfWeek, 
  startOfMonth, endOfMonth, isWithinInterval, parseISO, subWeeks, subMonths 
} from 'date-fns';
import { es } from 'date-fns/locale';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { db } from '../firebase';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { Branch } from '../types';

type DateRange = 'today' | 'yesterday' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'custom';

export const Reports: React.FC = () => {
  const { products, sales, cashMovements, cashRegisters, suppliers } = useAppContext();
  const { user } = useAuth();
  
  const [dateRange, setDateRange] = useState<DateRange>('thisMonth');
  const [customStart, setCustomStart] = useState<string>(format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [customEnd, setCustomEnd] = useState<string>(format(endOfMonth(new Date()), 'yyyy-MM-dd'));
  const [selectedProduct, setSelectedProduct] = useState<string>('all');
  const [selectedPayment, setSelectedPayment] = useState<string>('all');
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

  const isCashier = user?.role === 'cashier';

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
      const matchProduct = selectedProduct === 'all' || sale.items.some(i => i.productId === selectedProduct);
      const matchPayment = selectedPayment === 'all' || sale.paymentMethod === selectedPayment;
      const matchBranch = selectedBranch === 'all' || sale.branchId === selectedBranch;
      return inRange && matchProduct && matchPayment && matchBranch;
    });
  };

  const currentSales = useMemo(() => filterSales(currentStart, currentEnd), [sales, currentStart, currentEnd, selectedProduct, selectedPayment, selectedBranch]);
  const prevSales = useMemo(() => filterSales(prevStart, prevEnd), [sales, prevStart, prevEnd, selectedProduct, selectedPayment, selectedBranch]);

  const currentCashMovements = useMemo(() => {
    return cashMovements.filter(m => {
      const inRange = isWithinInterval(parseISO(m.date), { start: currentStart, end: currentEnd });
      const matchBranch = selectedBranch === 'all' || m.branchId === selectedBranch;
      return inRange && matchBranch;
    });
  }, [cashMovements, currentStart, currentEnd, selectedBranch]);

  // --- Calculations ---
  const calcMetrics = (salesData: typeof sales) => {
    const revenue = salesData.reduce((sum, sale) => sum + sale.total, 0);
    const cost = salesData.reduce((sum, sale) => {
      return sum + sale.items.reduce((itemSum, item) => {
        const product = products.find(p => p.id === item.productId);
        // Use stored item cost (FIFO) if available, fallback to product.cost for legacy records
        const lineCost = item.cost !== undefined ? item.cost : ((product?.cost || 0) * item.quantity);
        return itemSum + lineCost;
      }, 0);
    }, 0);
    const profit = revenue - cost;
    const margin = revenue > 0 ? (profit / revenue) * 100 : 0;
    const ticket = salesData.length > 0 ? revenue / salesData.length : 0;
    const count = salesData.length;

    return { revenue, cost, profit, margin, ticket, count };
  };

  const currentMetrics = calcMetrics(currentSales);
  const prevMetrics = calcMetrics(prevSales);

  const getVariation = (current: number, prev: number) => {
    if (prev === 0) return current > 0 ? 100 : 0;
    return ((current - prev) / prev) * 100;
  };

  // --- Profitability Analysis ---
  const productStats = useMemo(() => {
    const stats: Record<string, { name: string, quantity: number, revenue: number, cost: number, profit: number, margin: number }> = {};
    
    currentSales.forEach(sale => {
      sale.items.forEach(item => {
        if (!stats[item.productId]) {
          const product = products.find(p => p.id === item.productId);
          stats[item.productId] = { 
            name: product?.name || 'Desconocido', 
            quantity: 0, revenue: 0, cost: 0, profit: 0, margin: 0 
          };
        }
        const product = products.find(p => p.id === item.productId);
        // Use stored item cost (FIFO) if available, fallback to product.cost for legacy records
        const itemCost = item.cost !== undefined ? item.cost : ((product?.cost || 0) * item.quantity);
        
        const originalRevenue = item.price * item.quantity;
        let discountAmt = 0;
        if (item.discount) {
          discountAmt = item.discountType === 'fixed' ? item.discount : originalRevenue * (item.discount / 100);
        }
        
        let finalItemRevenue = originalRevenue - discountAmt;
        
        if (sale.totalDiscount && sale.subtotal && sale.subtotal > 0 && sale.globalDiscountType) {
            let itemDiscountsTotal = sale.items.reduce((sum, i) => {
                let dAmt = 0;
                if (i.discount) {
                    dAmt = i.discountType === 'fixed' ? i.discount : (i.price * i.quantity) * (i.discount / 100);
                }
                return sum + dAmt;
            }, 0);
            const globalDiscountAmount = sale.totalDiscount - itemDiscountsTotal;
            if (globalDiscountAmount > 0) {
               const proportion = finalItemRevenue / (sale.subtotal - itemDiscountsTotal);
               finalItemRevenue -= (globalDiscountAmount * proportion);
            }
        }

        const itemRevenue = Math.max(0, finalItemRevenue);
        
        stats[item.productId].quantity += item.quantity;
        stats[item.productId].revenue += itemRevenue;
        stats[item.productId].cost += itemCost;
        stats[item.productId].profit += (itemRevenue - itemCost);
      });
    });

    return Object.values(stats).map(stat => ({
      ...stat,
      margin: stat.revenue > 0 ? (stat.profit / stat.revenue) * 100 : 0
    }));
  }, [currentSales, products]);

  const mostProfitableProducts = [...productStats].sort((a, b) => b.profit - a.profit).slice(0, 5);
  const mostSoldProducts = [...productStats].sort((a, b) => b.quantity - a.quantity).slice(0, 5);

  // --- Inventory Analysis ---
  const outOfStock = products.filter(p => p.stock === 0);
  const lowStock = products.filter(p => p.stock > 0 && p.stock <= (p.minStock || 5));

  // --- Smart Alerts ---
  const alerts = useMemo(() => {
    const newAlerts = [];
    if (!isCashier) {
      if (currentMetrics.profit < prevMetrics.profit && prevMetrics.profit > 0) {
        const drop = Math.abs(getVariation(currentMetrics.profit, prevMetrics.profit)).toFixed(1);
        newAlerts.push({ type: 'warning', msg: `Tus ganancias bajaron un ${drop}% respecto al período anterior.` });
      }
      if (currentMetrics.revenue > 0 && currentMetrics.margin < 20) {
        newAlerts.push({ type: 'danger', msg: `Estás vendiendo mucho pero tu margen es bajo (${currentMetrics.margin.toFixed(1)}%). Revisa tus costos.` });
      }
    }
    if (outOfStock.length > 0) {
      const names = outOfStock.slice(0, 3).map(p => p.name).join(', ');
      const msg = outOfStock.length > 3 
        ? `Tienes ${outOfStock.length} productos sin stock (ej: ${names}...).` 
        : `Tienes ${outOfStock.length} productos sin stock: ${names}.`;
      newAlerts.push({ type: 'danger', msg });
    }
    if (lowStock.length > 0) {
      const names = lowStock.slice(0, 3).map(p => p.name).join(', ');
      const msg = lowStock.length > 3 
        ? `Tienes ${lowStock.length} productos con bajo stock (ej: ${names}...).` 
        : `Tienes ${lowStock.length} productos con bajo stock: ${names}.`;
      newAlerts.push({ type: 'warning', msg });
    }
    
    // Fast moving products suggestion
    const fastMovers = mostSoldProducts.filter(p => {
      const prod = products.find(pr => pr.name === p.name);
      return prod && prod.stock < p.quantity; // Selling more than current stock
    });
    if (fastMovers.length > 0) {
      newAlerts.push({ type: 'info', msg: `El producto "${fastMovers[0].name}" se vende rápido, considera reponerlo pronto.` });
    }

    // Products without movement
    const soldProductIds = new Set(currentSales.flatMap(s => s.items.map(i => i.productId)));
    const noMovement = products.filter(p => !soldProductIds.has(p.id) && p.stock > 0);
    if (noMovement.length > 0 && currentSales.length > 0) {
      newAlerts.push({ type: 'warning', msg: `Tienes ${noMovement.length} productos con stock pero sin ventas en este período.` });
    }

    return newAlerts;
  }, [currentMetrics, prevMetrics, outOfStock, lowStock, mostSoldProducts, products, currentSales, isCashier]);

  // --- Cash Report Pro ---
  const currentRegisters = cashRegisters.filter(r => 
    isWithinInterval(parseISO(r.openedAt), { start: currentStart, end: currentEnd }) &&
    r.status === 'closed'
  );

  const totalExpectedCash = currentRegisters.reduce((sum, r) => sum + (r.expectedAmount || 0), 0);
  const totalActualCash = currentRegisters.reduce((sum, r) => sum + (r.actualAmount || 0), 0);
  const totalDifference = currentRegisters.reduce((sum, r) => sum + (r.difference || 0), 0);

  const cashSales = currentSales.filter(s => s.paymentMethod === 'cash').reduce((sum, s) => sum + s.total, 0);
  const manualEntries = currentCashMovements.filter(m => m.type === 'in').reduce((sum, m) => sum + m.amount, 0);
  const manualExits = currentCashMovements.filter(m => m.type === 'out').reduce((sum, m) => sum + m.amount, 0);
  const expectedCash = cashSales + manualEntries - manualExits;

  // --- Charts Data ---
  const chartData = useMemo(() => {
    const dataMap = new Map();
    
    currentSales.forEach(sale => {
      const dateStr = format(parseISO(sale.date), 'MMM dd');
      if (!dataMap.has(dateStr)) {
        dataMap.set(dateStr, { name: dateStr, Ingresos: 0, Costos: 0, Ganancia: 0 });
      }
      const dayData = dataMap.get(dateStr);
      dayData.Ingresos += sale.total;
      
      const saleCost = sale.items.reduce((sum, item) => {
        const p = products.find(prod => prod.id === item.productId);
        // Use stored item cost (FIFO) if available, fallback to product.cost for legacy records
        const lineCost = item.cost !== undefined ? item.cost : ((p?.cost || 0) * item.quantity);
        return sum + lineCost;
      }, 0);
      
      dayData.Costos += saleCost;
      dayData.Ganancia += (sale.total - saleCost);
    });

    const sortedData = Array.from(dataMap.values()).sort((a, b) => {
      const dateA = parseISO(currentSales.find(s => format(parseISO(s.date), 'MMM dd') === a.name)?.date || '');
      const dateB = parseISO(currentSales.find(s => format(parseISO(s.date), 'MMM dd') === b.name)?.date || '');
      return dateA.getTime() - dateB.getTime();
    });

    return sortedData;
  }, [currentSales, products]);

  const salesByCategory = useMemo(() => {
    const data: Record<string, number> = {};
    currentSales.forEach(sale => {
      sale.items.forEach(item => {
        const p = products.find(prod => prod.id === item.productId);
        const cat = p?.category || 'General';
        
        const originalRevenue = item.price * item.quantity;
        let discountAmt = 0;
        if (item.discount) {
          discountAmt = item.discountType === 'fixed' ? item.discount : originalRevenue * (item.discount / 100);
        }
        
        let finalItemRevenue = originalRevenue - discountAmt;
        
        // Apportion global discount to categories proportionally if it exists
        if (sale.totalDiscount && sale.subtotal && sale.subtotal > 0 && sale.globalDiscountType) {
            let itemDiscountsTotal = sale.items.reduce((sum, i) => {
                let dAmt = 0;
                if (i.discount) {
                    dAmt = i.discountType === 'fixed' ? i.discount : (i.price * i.quantity) * (i.discount / 100);
                }
                return sum + dAmt;
            }, 0);
            const globalDiscountAmount = sale.totalDiscount - itemDiscountsTotal;
            if (globalDiscountAmount > 0) {
               const proportion = finalItemRevenue / (sale.subtotal - itemDiscountsTotal);
               finalItemRevenue -= (globalDiscountAmount * proportion);
            }
        }

        data[cat] = (data[cat] || 0) + Math.max(0, finalItemRevenue);
      });
    });
    return Object.entries(data)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [currentSales, products]);

  const salesBySupplier = useMemo(() => {
    const data: Record<string, number> = {};
    currentSales.forEach(sale => {
      sale.items.forEach(item => {
        const p = products.find(prod => prod.id === item.productId);
        const supplierIds = p?.supplierIds || [];
        
        const originalRevenue = item.price * item.quantity;
        let discountAmt = 0;
        if (item.discount) {
          discountAmt = item.discountType === 'fixed' ? item.discount : originalRevenue * (item.discount / 100);
        }
        
        let finalItemRevenue = originalRevenue - discountAmt;
        
        // Apportion global discount proportion
        if (sale.totalDiscount && sale.subtotal && sale.subtotal > 0 && sale.globalDiscountType) {
            let itemDiscountsTotal = sale.items.reduce((sum, i) => {
                let dAmt = 0;
                if (i.discount) {
                    dAmt = i.discountType === 'fixed' ? i.discount : (i.price * i.quantity) * (i.discount / 100);
                }
                return sum + dAmt;
            }, 0);
            const globalDiscountAmount = sale.totalDiscount - itemDiscountsTotal;
            if (globalDiscountAmount > 0) {
               const proportion = finalItemRevenue / (sale.subtotal - itemDiscountsTotal);
               finalItemRevenue -= (globalDiscountAmount * proportion);
            }
        }
        
        let roundedRevenue = Math.max(0, finalItemRevenue);

        if (supplierIds.length === 0) {
          data['Sin Proveedor'] = (data['Sin Proveedor'] || 0) + roundedRevenue;
        } else {
          // Attribute to the first supplier
          const supplier = suppliers.find(s => s.id === supplierIds[0]);
          const name = supplier?.name || 'Proveedor Desconocido';
          data[name] = (data[name] || 0) + roundedRevenue;
        }
      });
    });
    return Object.entries(data)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [currentSales, products, suppliers]);

  const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#06B6D4', '#F97316'];

  // --- Exports ---
  const exportPDF = () => {
    const doc = new jsPDF();
    doc.text('Reporte de Negocio', 14, 15);
    doc.setFontSize(10);
    doc.text(`Período: ${format(currentStart, 'dd/MM/yyyy')} - ${format(currentEnd, 'dd/MM/yyyy')}`, 14, 22);
    
    let yPos = 30;
    
    if (!isCashier) {
      doc.text(`Ingresos Totales: $${currentMetrics.revenue.toFixed(0)}`, 14, yPos); yPos += 7;
      doc.text(`Costos Totales: $${currentMetrics.cost.toFixed(0)}`, 14, yPos); yPos += 7;
      doc.text(`Ganancia Neta: $${currentMetrics.profit.toFixed(0)}`, 14, yPos); yPos += 7;
      doc.text(`Margen Promedio: ${currentMetrics.margin.toFixed(1)}%`, 14, yPos); yPos += 10;
    }
    
    doc.text(`Ventas Realizadas: ${currentMetrics.count}`, 14, yPos); yPos += 7;
    doc.text(`Promedio de ventas: $${currentMetrics.ticket.toFixed(0)}`, 14, yPos); yPos += 15;

    doc.text('Productos Más Vendidos', 14, yPos); yPos += 5;
    const tableData = mostSoldProducts.map(p => [
      p.name, 
      p.quantity.toString(), 
      `$${p.revenue.toFixed(0)}`, 
      isCashier ? '-' : `$${p.profit.toFixed(0)}`
    ]);
    
    autoTable(doc, {
      startY: yPos,
      head: [['Producto', 'Cantidad', 'Ingresos', 'Ganancia']],
      body: tableData,
    });

    doc.save(`reporte_${format(new Date(), 'yyyyMMdd')}.pdf`);
  };

  const exportExcel = () => {
    const wsData = currentSales.map(s => ({
      Fecha: format(parseISO(s.date), 'dd/MM/yyyy HH:mm'),
      Cliente: s.customerName || 'Cliente Final',
      MetodoPago: s.paymentMethod,
      Total: s.total,
      Articulos: s.items.reduce((sum, i) => sum + i.quantity, 0)
    }));
    const ws = XLSX.utils.json_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Ventas");
    XLSX.writeFile(wb, `ventas_${format(new Date(), 'yyyyMMdd')}.xlsx`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-headline font-bold text-on-surface">Análisis de Negocio</h1>
          <p className="text-on-surface-variant mt-1">
            Entiende el estado real de tu empresa y toma mejores decisiones.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportPDF} className="flex items-center gap-2 px-4 py-2 bg-surface-container-high hover:bg-surface-container-highest text-on-surface rounded-xl transition-colors font-medium">
            <FileText size={18} /> PDF
          </button>
          <button onClick={exportExcel} className="flex items-center gap-2 px-4 py-2 bg-surface-container-high hover:bg-surface-container-highest text-on-surface rounded-xl transition-colors font-medium">
            <Download size={18} /> Excel
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant shadow-sm flex flex-wrap gap-4 items-end">
        <div>
          <label className="block text-xs font-medium text-on-surface-variant mb-1">Período</label>
          <select 
            value={dateRange} 
            onChange={(e) => setDateRange(e.target.value as DateRange)}
            className="px-3 py-2 bg-surface-container border border-outline rounded-xl text-sm focus:ring-2 focus:ring-primary outline-none"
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

        {(user?.role === 'owner' || user?.role === 'master') && (
          <div>
            <label className="block text-xs font-medium text-on-surface-variant mb-1">Sucursal</label>
            <select 
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="px-3 py-2 bg-surface-container border border-outline rounded-xl text-sm focus:ring-2 focus:ring-primary outline-none"
            >
              <option value="all">Todas</option>
              {branches.map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}
        
        {dateRange === 'custom' && (
          <>
            <div>
              <label className="block text-xs font-medium text-on-surface-variant mb-1">Desde</label>
              <input 
                type="date" 
                value={customStart} 
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-3 py-2 bg-surface-container border border-outline rounded-xl text-sm focus:ring-2 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-on-surface-variant mb-1">Hasta</label>
              <input 
                type="date" 
                value={customEnd} 
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-3 py-2 bg-surface-container border border-outline rounded-xl text-sm focus:ring-2 focus:ring-primary outline-none"
              />
            </div>
          </>
        )}

        <div>
          <label className="block text-xs font-medium text-on-surface-variant mb-1">Producto</label>
          <select 
            value={selectedProduct} 
            onChange={(e) => setSelectedProduct(e.target.value)}
            className="px-3 py-2 bg-surface-container border border-outline rounded-xl text-sm focus:ring-2 focus:ring-primary outline-none max-w-[150px]"
          >
            <option value="all">Todos</option>
            {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-on-surface-variant mb-1">Pago</label>
          <select 
            value={selectedPayment} 
            onChange={(e) => setSelectedPayment(e.target.value)}
            className="px-3 py-2 bg-surface-container border border-outline rounded-xl text-sm focus:ring-2 focus:ring-primary outline-none"
          >
            <option value="all">Todos</option>
            <option value="cash">Efectivo</option>
            <option value="card">Tarjeta</option>
            <option value="transfer">Transferencia</option>
          </select>
        </div>
      </div>

      {/* Smart Alerts */}
      {alerts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {alerts.map((alert, idx) => (
            <div key={idx} className={`p-4 rounded-2xl border flex gap-3 items-start ${
              alert.type === 'danger' ? 'bg-error-container/30 border-error/30 text-error' :
              alert.type === 'warning' ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400' :
              'bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-400'
            }`}>
              <AlertTriangle size={20} className="shrink-0 mt-0.5" />
              <p className="text-sm font-medium">{alert.msg}</p>
            </div>
          ))}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {!isCashier && (
          <>
            <StatCard 
              title="Ingresos Totales" 
              value={`$${currentMetrics.revenue.toFixed(0)}`} 
              variation={getVariation(currentMetrics.revenue, prevMetrics.revenue)}
              icon={<DollarSign className="text-primary" />} 
            />
            <StatCard 
              title="Ganancia Neta" 
              value={`$${currentMetrics.profit.toFixed(0)}`} 
              variation={getVariation(currentMetrics.profit, prevMetrics.profit)}
              icon={<TrendingUp className="text-green-600" />} 
            />
            <StatCard 
              title="Margen Promedio" 
              value={`${currentMetrics.margin.toFixed(1)}%`} 
              variation={currentMetrics.margin - prevMetrics.margin}
              isPercentageDiff
              icon={<Award className="text-tertiary" />} 
            />
          </>
        )}
        <StatCard 
          title="Ventas Realizadas" 
          value={currentMetrics.count.toString()} 
          variation={getVariation(currentMetrics.count, prevMetrics.count)}
          icon={<ShoppingCart className="text-blue-500" />} 
        />
        <StatCard 
          title="Promedio de ventas" 
          value={`$${currentMetrics.ticket.toFixed(0)}`} 
          variation={getVariation(currentMetrics.ticket, prevMetrics.ticket)}
          icon={<Activity className="text-purple-500" />} 
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Chart */}
        {!isCashier && (
          <div className="lg:col-span-2 bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant shadow-sm">
            <h3 className="text-lg font-headline font-semibold mb-6">Evolución del Negocio</h3>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorIngresos" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorGanancia" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#16a34a" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#16a34a" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorCostos" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-outline-variant)" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: 'var(--color-on-surface-variant)', fontSize: 12 }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--color-on-surface-variant)', fontSize: 12 }} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'var(--color-surface-container-high)', borderRadius: '8px', border: 'none', color: 'var(--color-on-surface)' }}
                  />
                  <Legend />
                  <Area type="monotone" dataKey="Ingresos" stroke="var(--color-primary)" strokeWidth={2} fillOpacity={1} fill="url(#colorIngresos)" />
                  <Area type="monotone" dataKey="Ganancia" stroke="#16a34a" strokeWidth={2} fillOpacity={1} fill="url(#colorGanancia)" />
                  <Area type="monotone" dataKey="Costos" stroke="#ef4444" strokeWidth={2} fillOpacity={1} fill="url(#colorCostos)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Profitability Ranking */}
        {!isCashier && (
          <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant shadow-sm">
            <h3 className="text-lg font-headline font-semibold mb-6">Productos Más Rentables</h3>
            <div className="h-72">
              {mostProfitableProducts.length === 0 ? (
                <p className="text-on-surface-variant text-sm">No hay datos suficientes.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={mostProfitableProducts} layout="vertical" margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="var(--color-outline-variant)" />
                    <XAxis type="number" hide />
                    <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} width={100} tick={{ fill: 'var(--color-on-surface-variant)', fontSize: 12 }} />
                    <Tooltip 
                      cursor={{ fill: 'var(--color-surface-container-high)', opacity: 0.4 }}
                      contentStyle={{ backgroundColor: 'var(--color-surface-container-high)', borderRadius: '8px', border: 'none', color: 'var(--color-on-surface)' }}
                      formatter={(value: number) => [`$${value.toFixed(0)}`, 'Ganancia']}
                    />
                    <Bar dataKey="profit" fill="#16a34a" radius={[0, 4, 4, 0]}>
                      {mostProfitableProducts.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={index === 0 ? '#15803d' : '#16a34a'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        )}

        {/* Sales by Category */}
        {!isCashier && (
          <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant shadow-sm">
            <h3 className="text-lg font-headline font-semibold mb-6">Ventas por Categoría</h3>
            <div className="h-72">
              {salesByCategory.length === 0 ? (
                <p className="text-on-surface-variant text-sm">No hay datos suficientes.</p>
              ) : (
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
              )}
            </div>
          </div>
        )}

        {/* Sales by Supplier */}
        {!isCashier && (
          <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant shadow-sm">
            <h3 className="text-lg font-headline font-semibold mb-6">Ventas por Proveedor</h3>
            <div className="h-72">
              {salesBySupplier.length === 0 ? (
                <p className="text-on-surface-variant text-sm">No hay datos suficientes.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={salesBySupplier}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {salesBySupplier.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[(index + 2) % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip 
                      formatter={(value: number) => `$${value.toLocaleString()}`}
                      contentStyle={{ backgroundColor: 'var(--color-surface-container-high)', borderRadius: '12px', border: 'none' }}
                    />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cash Report Pro */}
        <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant shadow-sm">
          <h3 className="text-lg font-headline font-semibold mb-6">Reporte de Caja (Efectivo)</h3>
          <div className="space-y-4">
            <div className="flex justify-between items-center p-3 border-b border-outline-variant">
              <span className="text-on-surface-variant">Ventas en Efectivo</span>
              <span className="font-medium">${cashSales.toFixed(0)}</span>
            </div>
            <div className="flex justify-between items-center p-3 border-b border-outline-variant">
              <span className="text-on-surface-variant">Entradas Manuales</span>
              <span className="font-medium text-green-600">+${manualEntries.toFixed(0)}</span>
            </div>
            <div className="flex justify-between items-center p-3 border-b border-outline-variant">
              <span className="text-on-surface-variant">Salidas Manuales</span>
              <span className="font-medium text-error">-${manualExits.toFixed(0)}</span>
            </div>
            <div className="flex justify-between items-center p-4 bg-surface-container-low rounded-xl mt-4">
              <span className="font-bold text-on-surface">Efectivo Esperado</span>
              <span className="text-xl font-bold text-primary">${totalExpectedCash.toFixed(0)}</span>
            </div>
            <div className="flex justify-between items-center p-4 bg-surface-container-low rounded-xl">
              <span className="font-bold text-on-surface">Efectivo Real (Reportado)</span>
              <span className="text-xl font-bold text-primary">${totalActualCash.toFixed(0)}</span>
            </div>
            <div className={`flex justify-between items-center p-4 rounded-xl ${totalDifference > 0 ? 'bg-green-100 text-green-800' : totalDifference < 0 ? 'bg-red-100 text-red-800' : 'bg-surface-container-low text-on-surface'}`}>
              <span className="font-bold">Diferencia (Sobrante/Faltante)</span>
              <span className="text-xl font-bold">${totalDifference.toFixed(0)}</span>
            </div>
          </div>
        </div>

        {/* Inventory Analysis */}
        <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant shadow-sm">
          <h3 className="text-lg font-headline font-semibold mb-6">Estado de Inventario</h3>
          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-error/30 bg-error-container/10">
              <div className="flex justify-between items-center mb-2">
                <span className="font-medium text-error">Sin Stock ({outOfStock.length})</span>
              </div>
              <div className="text-sm text-on-surface-variant truncate">
                {outOfStock.length > 0 ? outOfStock.map(p => p.name).join(', ') : 'Todo en orden'}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10">
              <div className="flex justify-between items-center mb-2">
                <span className="font-medium text-amber-700 dark:text-amber-400">Bajo Stock ({lowStock.length})</span>
              </div>
              <div className="text-sm text-on-surface-variant truncate">
                {lowStock.length > 0 ? lowStock.map(p => p.name).join(', ') : 'Todo en orden'}
              </div>
            </div>
            <div className="p-4 rounded-xl border border-outline-variant bg-surface-container-low">
              <div className="flex justify-between items-center mb-2">
                <span className="font-medium text-on-surface">Más Vendidos (Unidades)</span>
              </div>
              <div className="text-sm text-on-surface-variant truncate">
                {mostSoldProducts.length > 0 ? mostSoldProducts.map(p => `${p.name} (${p.quantity})`).join(', ') : 'Sin datos'}
              </div>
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
  isPercentageDiff = false
}: { 
  title: string, 
  value: string, 
  icon: React.ReactNode,
  variation?: number,
  isPercentageDiff?: boolean
}) => {
  const isPositive = variation && variation > 0;
  const isNegative = variation && variation < 0;
  
  return (
    <div className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant shadow-sm flex flex-col">
      <div className="flex justify-between items-start mb-4">
        <div className="p-3 bg-surface-container rounded-xl">
          {icon}
        </div>
        {variation !== undefined && (
          <div className={`flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full ${
            isPositive ? 'bg-green-100 text-green-800' : 
            isNegative ? 'bg-red-100 text-red-800' : 
            'bg-surface-container-high text-on-surface-variant'
          }`}>
            {isPositive ? <ArrowUpRight size={14} /> : isNegative ? <ArrowDownRight size={14} /> : null}
            {Math.abs(variation).toFixed(1)}{isPercentageDiff ? '' : '%'}
          </div>
        )}
      </div>
      <div>
        <h4 className="text-2xl font-headline font-bold text-on-surface">{value}</h4>
        <p className="text-sm font-medium text-on-surface-variant mt-1">{title}</p>
      </div>
    </div>
  );
};
