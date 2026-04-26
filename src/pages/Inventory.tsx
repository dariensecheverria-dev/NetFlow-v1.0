import React, { useState, useRef, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { Plus, Search, Edit2, Trash2, X, Download, Upload, Settings, MapPin, Camera } from 'lucide-react';
import { Product, Category, Branch } from '../types';
import { Modal } from '../components/Modal';
import { BarcodeScannerModal } from '../components/BarcodeScannerModal';
import { db } from '../firebase';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { adjustProductBatches } from '../lib/fifo-utils';

function parseCSV(str: string) {
    const arr: string[][] = [];
    let quote = false;
    let row = 0, col = 0;
    for (let c = 0; c < str.length; c++) {
        let cc = str[c], nc = str[c+1];
        arr[row] = arr[row] || [];
        arr[row][col] = arr[row][col] || '';
        if (cc === '"' && quote && nc === '"') { arr[row][col] += cc; ++c; continue; }
        if (cc === '"') { quote = !quote; continue; }
        if (cc === ',' && !quote) { ++col; continue; }
        if (cc === '\r' && nc === '\n' && !quote) { ++row; col = 0; ++c; continue; }
        if (cc === '\n' && !quote) { ++row; col = 0; continue; }
        if (cc === '\r' && !quote) { ++row; col = 0; continue; }
        arr[row][col] += cc;
    }
    return arr;
}

const CATEGORY_PRESET_COLORS = [
  '#3B82F6', '#2563EB', '#1D4ED8', '#10B981', '#059669', '#047857', '#EF4444', '#DC2626', '#B91C1C', '#F59E0B', 
  '#D97706', '#B45309', '#F97316', '#EA580C', '#8B5CF6', '#7C3AED', '#6D28D9', '#EC4899', '#DB2777', '#6B7280'
];

export const Inventory: React.FC = () => {
  const { products, categories, suppliers, addProduct, updateProduct, deleteProduct, addCategory, updateCategory, deleteCategory, showNotification } = useAppContext();
  const { user } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('all');
  const [branches, setBranches] = useState<Branch[]>([]);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Import State
  const [importStep, setImportStep] = useState<'upload' | 'mapping' | 'preview'>('upload');
  const [rawCsvData, setRawCsvData] = useState<string[][]>([]);
  const [hasHeaders, setHasHeaders] = useState(true);
  const [columnMapping, setColumnMapping] = useState<Record<string, number>>({});
  const [stockRule, setStockRule] = useState<'set' | 'add'>('set');

  // Category Form State
  const [categoryFormData, setCategoryFormData] = useState({
    name: '',
    color: '#3B82F6',
    icon: 'Package'
  });

  const [formData, setFormData] = useState({
    name: '',
    sku: '',
    barcode: '',
    price: '',
    cost: '',
    stock: '',
    category: '',
    supplierIds: [] as string[],
    isVariablePrice: false,
    branchId: ''
  });

  const [showScanner, setShowScanner] = useState(false);
  const [scannerTarget, setScannerTarget] = useState<'search' | 'form'>('search');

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

  const filteredProducts = products.filter(p => {
    const matchesSearch = (p.name || '').toLowerCase().includes((searchQuery || '').toLowerCase()) || 
      (p.sku || '').toLowerCase().includes((searchQuery || '').toLowerCase()) ||
      (p.barcode || '').toLowerCase().includes((searchQuery || '').toLowerCase()) ||
      (p.category || '').toLowerCase().includes((searchQuery || '').toLowerCase());
    
    const matchesBranch = selectedBranchFilter === 'all' || p.branchId === selectedBranchFilter;
    
    return matchesSearch && matchesBranch;
  });

  const handleOpenModal = (product?: Product) => {
    if (product) {
      setEditingProduct(product);
      setFormData({
        name: product.name,
        sku: product.sku,
        barcode: product.barcode || '',
        price: product.price.toString(),
        cost: (product.cost || 0).toString(),
        stock: product.stock.toString(),
        category: product.category,
        supplierIds: product.supplierIds || [],
        isVariablePrice: product.isVariablePrice || false,
        branchId: product.branchId || ''
      });
    } else {
      setEditingProduct(null);
      setFormData({
        name: '',
        sku: '',
        barcode: '',
        price: '',
        cost: '',
        stock: '',
        category: '',
        supplierIds: [],
        isVariablePrice: false,
        branchId: user?.branchId || (branches.length > 0 ? branches[0].id : '')
      });
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    const productData = {
      name: formData.name,
      sku: formData.sku,
      ...(formData.barcode ? { barcode: formData.barcode } : {}),
      price: parseFloat(formData.price),
      cost: parseFloat(formData.cost),
      stock: parseInt(formData.stock, 10),
      category: formData.category,
      isVariablePrice: formData.isVariablePrice || false,
      branchId: formData.branchId,
      ...(formData.supplierIds && formData.supplierIds.length > 0 ? { supplierIds: formData.supplierIds } : { supplierIds: [] })
    };

    if (editingProduct) {
      const newBatches = adjustProductBatches(
        editingProduct.batches || [],
        editingProduct.stock,
        productData.stock,
        productData.cost,
        'manual_update'
      );
      updateProduct(editingProduct.id, { ...productData, batches: newBatches });
      showNotification('Producto actualizado');
    } else {
      const initialBatches = adjustProductBatches(
        [],
        0,
        productData.stock,
        productData.cost,
        'manual_initial'
      );
      addProduct({ ...productData, batches: initialBatches });
      showNotification('Producto agregado');
    }
    setIsModalOpen(false);
  };

  const handleExportCSV = () => {
    const headers = ['Nombre,SKU (Cod. Interno),Código de Barras,Categoría,Costo,Precio,Stock'];
    const csvData = products.map(p => 
      `"${p.name}","${p.sku}","${p.barcode || ''}","${p.category}",${p.cost || 0},${p.price},${p.stock}`
    );
    const csv = [...headers, ...csvData].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'inventario.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleImportCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.csv') && !file.name.toLowerCase().endsWith('.txt')) {
      showNotification('Formato no válido. Por favor, sube un archivo .csv', 'error');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (!text) return;

      const rows = parseCSV(text).filter(row => row.some(cell => cell.trim() !== ''));
      if (rows.length < 2) {
        showNotification('El archivo está vacío o no tiene suficientes datos.', 'error');
        return;
      }

      // Security Barrier 1: Check if it looks like an inventory
      const firstRowStr = rows[0].join(' ').toLowerCase();
      
      // Require at least one product identifier AND one value/stock indicator
      const hasProductIdentifier = ['nombre', 'producto', 'articulo', 'descrip', 'item'].some(kw => firstRowStr.includes(kw));
      const hasValueOrStock = ['precio', 'valor', 'costo', 'stock', 'cantidad', 'existencia', 'sku', 'codigo', 'cod.'].some(kw => firstRowStr.includes(kw));

      if (!(hasProductIdentifier && hasValueOrStock)) {
        showNotification('Este archivo no parece ser un inventario válido. Asegúrate de que tenga encabezados como "Nombre" y "Precio" o "Stock".', 'error');
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      setRawCsvData(rows);
      setHasHeaders(true);
      setColumnMapping(guessMapping(rows[0]));
      setImportStep('mapping');
      
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const guessMapping = (header: string[]) => {
    const mapping: Record<string, number> = {};
    header.forEach((col, idx) => {
      const c = col.toLowerCase();
      if (c.includes('nombre') || c.includes('producto') || c.includes('item') || c.includes('descrip')) mapping.name = idx;
      if (c.includes('sku') || c === 'codigo' || c === 'cod.' || c.includes('interno')) mapping.sku = idx;
      if (c.includes('barras') || c.includes('ean') || c.includes('upc') || c.includes('código de barras')) mapping.barcode = idx;
      if (c.includes('precio') || c.includes('venta') || c.includes('valor')) mapping.price = idx;
      if (c.includes('costo') || c.includes('compra')) mapping.cost = idx;
      if (c.includes('stock') || c.includes('cantidad') || c.includes('existencia')) mapping.stock = idx;
      if (c.includes('categoria') || c.includes('rubro') || c.includes('familia')) mapping.category = idx;
    });
    return mapping;
  };

  const processImport = () => {
    if (columnMapping.name === undefined || columnMapping.price === undefined) {
      showNotification('Debes mapear al menos el Nombre y el Precio.', 'error');
      return;
    }

    const startIndex = hasHeaders ? 1 : 0;
    let successCount = 0;
    let errorCount = 0;

    for (let i = startIndex; i < rawCsvData.length; i++) {
      const row = rawCsvData[i];
      const name = row[columnMapping.name]?.trim();
      let priceStr = row[columnMapping.price]?.trim() || '0';
      
      if (!name) {
        errorCount++;
        continue;
      }

      // Clean price
      priceStr = priceStr.replace(/[^0-9.,-]/g, '').replace(',', '.');
      let price = parseFloat(priceStr);
      
      if (isNaN(price)) {
        errorCount++;
        continue;
      }

      let cost = 0;
      if (columnMapping.cost !== undefined) {
        let costStr = row[columnMapping.cost]?.trim() || '0';
        costStr = costStr.replace(/[^0-9.,-]/g, '').replace(',', '.');
        cost = parseFloat(costStr) || 0;
      }

      let stock = 0;
      if (columnMapping.stock !== undefined) {
        let stockStr = row[columnMapping.stock]?.trim() || '0';
        stockStr = stockStr.replace(/[^0-9.-]/g, '');
        stock = parseInt(stockStr, 10) || 0;
      }

      const sku = columnMapping.sku !== undefined ? row[columnMapping.sku]?.trim() : '';
      const barcode = columnMapping.barcode !== undefined ? row[columnMapping.barcode]?.trim() : '';
      const category = columnMapping.category !== undefined ? row[columnMapping.category]?.trim() : 'General';

      // SKU-based Update Logic
      const existingProduct = sku ? products.find(p => p.sku === sku) : null;

      if (existingProduct) {
        let finalStock = existingProduct.stock;
        if (stockRule === 'overwrite') {
          finalStock = stock;
        } else if (stockRule === 'sum') {
          finalStock = existingProduct.stock + stock;
        }

        const newBatches = adjustProductBatches(
          existingProduct.batches || [],
          existingProduct.stock,
          finalStock,
          cost, // use updated cost for new batch
          'csv_import'
        );

        updateProduct(existingProduct.id, {
          name,
          sku,
          ...(barcode ? { barcode } : {}),
          category,
          cost,
          price,
          stock: finalStock,
          batches: newBatches
        });
      } else {
        const initialBatches = adjustProductBatches(
          [],
          0,
          stock,
          cost,
          'csv_import'
        );

        addProduct({
          name,
          sku,
          ...(barcode ? { barcode } : {}),
          category,
          cost,
          price,
          stock,
          batches: initialBatches
        });
      }
      successCount++;
    }

    showNotification(`Importación completada: ${successCount} productos procesados. ${errorCount > 0 ? `(${errorCount} omitidos por errores)` : ''}`);
    setImportStep('idle');
    setRawCsvData([]);
    setColumnMapping({});
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="relative w-full md:w-96 flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" size={20} />
            <input
              type="text"
              placeholder="Buscar inventario..."
              className="w-full pl-10 pr-12 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary outline-none"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button 
              onClick={() => {
                setScannerTarget('search');
                setShowScanner(true);
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-primary hover:bg-primary/10 rounded-lg transition-colors"
              title="Escanear Código"
            >
              <Camera size={20} />
            </button>
          </div>
          {(user?.role === 'owner' || user?.role === 'master') && (
            <select
              value={selectedBranchFilter}
              onChange={(e) => setSelectedBranchFilter(e.target.value)}
              className="px-4 py-2.5 bg-surface-container-low border border-outline-variant rounded-xl outline-none focus:ring-2 focus:ring-primary text-sm font-medium"
            >
              <option value="all">Todas las Sucursales</option>
              {branches.map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}
        </div>
        <div className="flex items-center gap-3 w-full md:w-auto">
          <button 
            onClick={() => setIsCategoryModalOpen(true)}
            className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-surface-container-low text-on-surface px-4 py-2.5 rounded-xl font-medium hover:bg-surface-container transition-colors border border-outline-variant"
            title="Gestionar Categorías"
          >
            <Settings size={20} />
            <span className="hidden md:inline">Categorías</span>
          </button>
          <input 
            type="file" 
            accept=".csv, text/csv, application/vnd.ms-excel, text/plain" 
            className="hidden" 
            ref={fileInputRef}
            onChange={handleImportCSV}
          />
          <button 
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-surface-container-low text-on-surface px-4 py-2.5 rounded-xl font-medium hover:bg-surface-container transition-colors border border-outline-variant"
            title="Importar CSV"
          >
            <Upload size={20} />
            <span className="hidden md:inline">Importar</span>
          </button>
          <button 
            onClick={handleExportCSV}
            className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-surface-container-low text-on-surface px-4 py-2.5 rounded-xl font-medium hover:bg-surface-container transition-colors border border-outline-variant"
            title="Exportar CSV"
          >
            <Download size={20} />
            <span className="hidden md:inline">Exportar</span>
          </button>
          <button 
            onClick={() => handleOpenModal()}
            className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-primary text-on-primary px-4 py-2.5 rounded-xl font-medium hover:bg-primary/90 transition-colors"
          >
            <Plus size={20} />
            <span className="hidden md:inline">Agregar Producto</span>
          </button>
        </div>
      </div>

      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="bg-surface-container-low border-b border-outline-variant text-sm text-on-surface-variant">
              <th className="p-4 font-medium">Nombre</th>
              <th className="p-4 font-medium">SKU Interno</th>
              <th className="p-4 font-medium">Código Barras</th>
              <th className="p-4 font-medium">Categoría</th>
              {(user?.role === 'owner' || user?.role === 'master') && <th className="p-4 font-medium">Sucursal</th>}
              <th className="p-4 font-medium text-right">Costo</th>
              <th className="p-4 font-medium text-right">Precio</th>
              <th className="p-4 font-medium text-right">Stock</th>
              <th className="p-4 font-medium text-center">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {filteredProducts.map(product => (
              <tr key={product.id} className="hover:bg-surface-container-low/50 transition-colors">
                <td className="p-4 font-medium">{product.name}</td>
                <td className="p-4 text-on-surface-variant text-sm font-mono">{product.sku}</td>
                <td className="p-4 text-on-surface-variant text-sm font-mono">{product.barcode || '-'}</td>
                <td className="p-4">
                  {(() => {
                    const cat = categories.find(c => c.name === product.category);
                    return (
                      <span 
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold"
                        style={cat ? { backgroundColor: cat.color + '20', color: cat.color } : { backgroundColor: 'var(--md-sys-color-secondary-container)', color: 'var(--md-sys-color-on-secondary-container)' }}
                      >
                        {product.category}
                      </span>
                    );
                  })()}
                </td>
                {(user?.role === 'owner' || user?.role === 'master') && (
                  <td className="p-4 text-sm text-on-surface-variant">
                    <div className="flex items-center gap-1">
                      <MapPin size={12} />
                      {branches.find(b => b.id === product.branchId)?.name || 'N/A'}
                    </div>
                  </td>
                )}
                <td className="p-4 text-right font-medium">${(product.cost || 0).toFixed(0)}</td>
                <td className="p-4 text-right font-medium">${product.price.toFixed(0)}</td>
                <td className="p-4 text-right">
                  <span className={`font-medium ${product.stock <= 10 ? 'text-error' : 'text-on-surface'}`}>
                    {product.stock}
                  </span>
                </td>
                <td className="p-4">
                  <div className="flex items-center justify-center gap-2">
                    <button 
                      onClick={() => handleOpenModal(product)}
                      className="p-2 text-on-surface-variant hover:text-primary hover:bg-primary-container/20 rounded-lg transition-colors"
                    >
                      <Edit2 size={16} />
                    </button>
                    <button 
                      onClick={() => {
                        setProductToDelete(product.id);
                        setIsDeleteModalOpen(true);
                      }}
                      className="p-2 text-on-surface-variant hover:text-error hover:bg-error-container/20 rounded-lg transition-colors"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {filteredProducts.length === 0 && (
              <tr>
                <td colSpan={7} className="p-8 text-center text-on-surface-variant">
                  No se encontraron productos.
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
        title={editingProduct ? 'Editar Producto' : 'Nuevo Producto'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Nombre</label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={e => setFormData({...formData, name: e.target.value})}
              className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
            />
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">SKU (Cod. Interno)</label>
              <input
                type="text"
                required
                value={formData.sku}
                onChange={e => setFormData({...formData, sku: e.target.value})}
                className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                placeholder="Ej. BEB-COCA-LATA"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Código de Barras</label>
              <div className="relative">
                <input
                  type="text"
                  value={formData.barcode}
                  onChange={e => setFormData({...formData, barcode: e.target.value})}
                  className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none font-mono pr-12"
                  placeholder="Escanear aquí (Opcional)"
                />
                <button 
                  type="button"
                  onClick={() => {
                    setScannerTarget('form');
                    setShowScanner(true);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-primary hover:bg-primary/10 rounded-lg transition-colors"
                  title="Escanear con Cámara"
                >
                  <Camera size={20} />
                </button>
              </div>
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Categoría</label>
              <select
                required
                value={formData.category}
                onChange={e => setFormData({...formData, category: e.target.value})}
                className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
              >
                <option value="">-- Seleccionar --</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.name}>{cat.name}</option>
                ))}
                {!categories.some(c => c.name === 'General') && <option value="General">General</option>}
              </select>
            </div>
            {(user?.role === 'owner' || user?.role === 'master') && (
              <div>
                <label className="block text-sm font-medium mb-1">Sucursal</label>
                <select
                  required
                  value={formData.branchId}
                  onChange={e => setFormData({...formData, branchId: e.target.value})}
                  className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                >
                  <option value="">-- Seleccionar --</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Proveedores (Opcional)</label>
            <select
              multiple
              value={formData.supplierIds || []}
              onChange={e => {
                const selected = Array.from((e.target as HTMLSelectElement).selectedOptions, (option: HTMLOptionElement) => option.value);
                setFormData({...formData, supplierIds: selected});
              }}
              className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none h-24"
            >
              {suppliers.map(supplier => (
                <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
              ))}
            </select>
            <p className="text-xs text-on-surface-variant mt-1">Mantén presionado Ctrl/Cmd para seleccionar varios</p>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Costo</label>
              <input
                type="number"
                required
                min="0"
                step="1"
                value={formData.cost}
                onChange={e => setFormData({...formData, cost: e.target.value})}
                className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Precio</label>
              <input
                type="number"
                required
                min="0"
                step="1"
                value={formData.price}
                onChange={e => setFormData({...formData, price: e.target.value})}
                className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Stock</label>
              <input
                type="number"
                required
                min="0"
                value={formData.stock}
                onChange={e => setFormData({...formData, stock: e.target.value})}
                className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 mt-4 p-3 bg-surface-container-low rounded-xl border border-outline-variant">
            <input
              type="checkbox"
              id="isVariablePrice"
              checked={formData.isVariablePrice || false}
              onChange={e => setFormData({...formData, isVariablePrice: e.target.checked})}
              className="w-5 h-5 text-primary rounded border-outline focus:ring-primary"
            />
            <label htmlFor="isVariablePrice" className="text-sm font-medium cursor-pointer flex-1">
              Precio Libre (Ingresar monto en caja)
              <p className="text-xs text-on-surface-variant font-normal">Ideal para pan, fiambrería o productos a granel.</p>
            </label>
          </div>

          <div className="pt-4 flex gap-3">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="flex-1 py-2.5 bg-surface-container-low text-on-surface rounded-xl font-medium hover:bg-surface-container transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors"
            >
              {editingProduct ? 'Actualizar' : 'Guardar'}
            </button>
          </div>
        </form>
      </Modal>

      <BarcodeScannerModal 
        isOpen={showScanner}
        onClose={() => setShowScanner(false)}
        onScan={(code) => {
          if (scannerTarget === 'search') {
            setSearchQuery(code);
          } else {
            setFormData(prev => ({ ...prev, barcode: code }));
          }
          setShowScanner(false);
          showNotification('Código escaneado: ' + code, 'success');
        }}
      />


      <Modal
        isOpen={isCategoryModalOpen}
        onClose={() => {
          setIsCategoryModalOpen(false);
          setEditingCategory(null);
          setCategoryFormData({ name: '', color: CATEGORY_PRESET_COLORS[0] });
        }}
        title="Gestionar Categorías"
      >
        <div className="space-y-6">
          <form 
            onSubmit={(e) => {
              e.preventDefault();
              
              // Check for duplicates
              const isDuplicate = categories.some(c => 
                c.name.toLowerCase() === categoryFormData.name.toLowerCase() && 
                c.id !== editingCategory?.id
              );

              if (isDuplicate) {
                showNotification('Ya existe una categoría con este nombre', 'error');
                return;
              }

              if (editingCategory) {
                updateCategory(editingCategory.id, categoryFormData);
                showNotification('Categoría actualizada');
              } else {
                addCategory(categoryFormData);
                showNotification('Categoría agregada');
              }
              setCategoryFormData({ name: '', color: CATEGORY_PRESET_COLORS[0] });
              setEditingCategory(null);
            }}
            className="p-4 bg-surface-container-low rounded-xl space-y-4"
          >
            <h4 className="font-bold text-sm uppercase tracking-wider text-on-surface-variant">
              {editingCategory ? 'Editar Categoría' : 'Nueva Categoría'}
            </h4>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Nombre</label>
                <input
                  type="text"
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg outline-none focus:ring-2 focus:ring-primary"
                  value={categoryFormData.name}
                  onChange={(e) => setCategoryFormData({ ...categoryFormData, name: e.target.value })}
                  placeholder="Ej: Lácteos, Bebidas..."
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-2">Seleccionar Color</label>
                <div className="grid grid-cols-10 gap-2">
                  {CATEGORY_PRESET_COLORS.map(color => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setCategoryFormData({ ...categoryFormData, color })}
                      className={`w-6 h-6 rounded-full border-2 transition-all ${
                        categoryFormData.color === color 
                          ? 'border-primary scale-125 shadow-sm' 
                          : 'border-transparent hover:scale-110'
                      }`}
                      style={{ backgroundColor: color }}
                      title={color}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              {editingCategory && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCategory(null);
                    setCategoryFormData({ name: '', color: '#3B82F6' });
                  }}
                  className="px-4 py-2 text-sm font-bold hover:bg-surface-container rounded-lg transition-colors"
                >
                  Cancelar
                </button>
              )}
              <button
                type="submit"
                className="bg-primary text-on-primary px-6 py-2 rounded-lg font-bold hover:bg-primary/90 transition-all text-sm"
              >
                {editingCategory ? 'Guardar Cambios' : 'Agregar Categoría'}
              </button>
            </div>
          </form>

          <div className="space-y-2">
            <h4 className="font-bold text-sm uppercase tracking-wider text-on-surface-variant px-1">
              Categorías Existentes
            </h4>
            <div className="max-h-60 overflow-y-auto space-y-2 pr-2">
              {categories.map((cat) => (
                <div key={cat.id} className="flex items-center justify-between p-3 bg-surface-container-lowest border border-outline-variant rounded-xl">
                  <div className="flex items-center gap-3">
                    <div className="w-4 h-4 rounded-full" style={{ backgroundColor: cat.color }} />
                    <span className="font-medium">{cat.name}</span>
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={() => {
                        setEditingCategory(cat);
                        setCategoryFormData({ name: cat.name, color: cat.color });
                      }}
                      className="p-2 text-primary hover:bg-primary-container/20 rounded-lg transition-colors"
                    >
                      <Edit2 size={16} />
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(`¿Eliminar categoría "${cat.name}"?`)) {
                          deleteCategory(cat.id);
                          showNotification('Categoría eliminada');
                        }
                      }}
                      className="p-2 text-error hover:bg-error-container/20 rounded-lg transition-colors"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
              {categories.length === 0 && (
                <p className="text-center py-4 text-on-surface-variant text-sm italic">
                  No hay categorías personalizadas.
                </p>
              )}
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={importStep === 'mapping'}
        onClose={() => {
          setImportStep('idle');
          setRawCsvData([]);
          setColumnMapping({});
        }}
        title="Importación Inteligente"
        maxWidth="max-w-4xl"
      >
        <div className="space-y-6">
          {/* Config */}
          <div className="bg-surface-container-low p-4 rounded-xl space-y-4">
            <div className="flex items-center gap-2">
              <input 
                type="checkbox" 
                id="hasHeaders" 
                checked={hasHeaders}
                onChange={(e) => {
                  setHasHeaders(e.target.checked);
                  if (e.target.checked) setColumnMapping(guessMapping(rawCsvData[0] || []));
                  else setColumnMapping({});
                }}
                className="w-4 h-4 text-primary bg-surface-container-lowest border-outline-variant rounded focus:ring-primary"
              />
              <label htmlFor="hasHeaders" className="text-sm font-medium">La primera fila contiene los títulos de las columnas</label>
            </div>
            
            <div className="pt-2 border-t border-outline-variant">
              <label className="block text-xs font-medium mb-2">¿Qué hacer con el Stock de productos existentes (mismo Código)?</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { id: 'overwrite', label: 'Sobrescribir', desc: 'El Excel manda' },
                  { id: 'sum', label: 'Sumar', desc: 'Agregar al actual' },
                  { id: 'ignore', label: 'No tocar', desc: 'Mantener actual' }
                ].map(rule => (
                  <button
                    key={rule.id}
                    type="button"
                    onClick={() => setStockRule(rule.id as any)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      stockRule === rule.id 
                        ? 'border-primary bg-primary/5 ring-1 ring-primary' 
                        : 'border-outline-variant hover:bg-surface-container'
                    }`}
                  >
                    <div className="text-sm font-bold">{rule.label}</div>
                    <div className="text-[10px] text-on-surface-variant">{rule.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Mapping */}
          <div>
            <h4 className="font-bold text-sm uppercase tracking-wider text-on-surface-variant mb-2">Emparejar Columnas</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-surface-container-lowest p-4 rounded-xl border border-outline-variant">
              {[
                { key: 'name', label: 'Nombre *' },
                { key: 'price', label: 'Precio *' },
                { key: 'sku', label: 'SKU (Interno)' },
                { key: 'barcode', label: 'Cód. Barras' },
                { key: 'stock', label: 'Stock' },
                { key: 'category', label: 'Categoría' },
                { key: 'cost', label: 'Costo' }
              ].map(field => (
                <div key={field.key} className="flex flex-col">
                  <label className="text-xs font-medium mb-1">{field.label}</label>
                  <select
                    value={columnMapping[field.key] ?? ''}
                    onChange={(e) => setColumnMapping({ ...columnMapping, [field.key]: e.target.value === '' ? undefined : Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-lg outline-none focus:ring-2 focus:ring-primary text-sm"
                  >
                    <option value="">-- Ignorar --</option>
                    {rawCsvData[0]?.map((col, idx) => (
                      <option key={idx} value={idx}>
                        {hasHeaders ? col : `Columna ${idx + 1} (Ej: ${rawCsvData[0][idx]})`}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Preview */}
          <div>
            <h4 className="font-bold text-sm uppercase tracking-wider text-on-surface-variant mb-2">Vista Previa (Primeros 3)</h4>
            <div className="overflow-x-auto border border-outline-variant rounded-xl">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-container-low text-on-surface-variant">
                  <tr>
                    <th className="p-2 font-medium">Nombre</th>
                    <th className="p-2 font-medium">Precio</th>
                    <th className="p-2 font-medium">SKU (Interno)</th>
                    <th className="p-2 font-medium">Cód. Barras</th>
                    <th className="p-2 font-medium">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant bg-surface-container-lowest">
                  {rawCsvData.slice(hasHeaders ? 1 : 0, (hasHeaders ? 1 : 0) + 3).map((row, idx) => (
                    <tr key={idx}>
                      <td className="p-2">{columnMapping.name !== undefined ? row[columnMapping.name] : '-'}</td>
                      <td className="p-2">{columnMapping.price !== undefined ? row[columnMapping.price] : '-'}</td>
                      <td className="p-2">{columnMapping.sku !== undefined ? row[columnMapping.sku] : '-'}</td>
                      <td className="p-2">{columnMapping.barcode !== undefined ? row[columnMapping.barcode] : '-'}</td>
                      <td className="p-2">{columnMapping.stock !== undefined ? row[columnMapping.stock] : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-4 border-t border-outline-variant">
            <button
              onClick={() => {
                setImportStep('idle');
                setRawCsvData([]);
                setColumnMapping({});
              }}
              className="px-4 py-2 text-sm font-bold hover:bg-surface-container rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={processImport}
              disabled={columnMapping.name === undefined || columnMapping.price === undefined}
              className="bg-primary text-on-primary px-6 py-2 rounded-lg font-bold hover:bg-primary/90 transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Importar Productos
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        title="Confirmar Eliminación"
        maxWidth="max-w-sm"
      >
        <p className="text-on-surface-variant mb-6">
          ¿Estás seguro de que deseas eliminar este producto? Esta acción no se puede deshacer.
        </p>
        <div className="flex gap-3">
          <button
            onClick={() => setIsDeleteModalOpen(false)}
            className="flex-1 py-2.5 bg-surface-container-low text-on-surface rounded-xl font-medium hover:bg-surface-container transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={() => {
              if (productToDelete) {
                deleteProduct(productToDelete);
                showNotification('Producto eliminado');
              }
              setIsDeleteModalOpen(false);
            }}
            className="flex-1 py-2.5 bg-error text-on-error rounded-xl font-medium hover:bg-error/90 transition-colors"
          >
            Eliminar
          </button>
        </div>
      </Modal>
    </div>
  );
};
