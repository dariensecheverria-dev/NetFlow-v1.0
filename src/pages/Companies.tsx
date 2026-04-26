import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, doc, setDoc, deleteDoc, updateDoc, addDoc, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { Company, Branch } from '../types';
import { Plus, Trash2, Building, Edit2, X, Save, Calendar, CreditCard, Users, Monitor, FileText, Phone, Mail, MapPin, Briefcase, CheckCircle2, AlertCircle, MapPinned } from 'lucide-react';
import { handleFirestoreError, OperationType } from '../lib/firestore-utils';

export const Companies: React.FC = () => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [newCompany, setNewCompany] = useState<Partial<Company>>({ 
    name: '', 
    subscriptionStatus: 'active',
    plan: 'emprendedor',
    paymentStatus: 'up_to_date',
    maxTerminals: 1,
    maxBranches: 1,
    adminPin: '',
    isDemoCompany: false
  });

  const [companyToDelete, setCompanyToDelete] = useState<string | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isAddingBranch, setIsAddingBranch] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [newBranch, setNewBranch] = useState<Partial<Branch>>({
    name: '',
    address: '',
    phone: '',
    isActive: true
  });

  useEffect(() => {
    if (!selectedCompany) {
      setBranches([]);
      return;
    }

    const unsubscribe = onSnapshot(
      query(collection(db, 'branches'), where('companyId', '==', selectedCompany.id)),
      (snapshot) => {
        const branchesData = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Branch[];
        setBranches(branchesData);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'branches');
      }
    );

    return () => unsubscribe();
  }, [selectedCompany?.id]);

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'companies'), (snapshot) => {
      const companiesData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Company[];
      setCompanies(companiesData);
      
      // Update selected company if it was modified
      if (selectedCompany) {
        const updated = companiesData.find(c => c.id === selectedCompany.id);
        if (updated) setSelectedCompany(updated);
      }
      
      setLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'companies');
    });

    return () => unsubscribe();
  }, [selectedCompany?.id]);

  const handleAddOrUpdateCompany = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      const companyData = {
        name: newCompany.name || '',
        subscriptionStatus: newCompany.subscriptionStatus || 'active',
        plan: newCompany.plan || 'emprendedor',
        paymentStatus: newCompany.paymentStatus || 'up_to_date',
        maxTerminals: Number(newCompany.maxTerminals) || 1,
        maxBranches: Number(newCompany.maxBranches) || 1,
        rut: newCompany.rut || '',
        businessName: newCompany.businessName || '',
        commercialBusiness: newCompany.commercialBusiness || '',
        address: newCompany.address || '',
        ownerName: newCompany.ownerName || '',
        phone: newCompany.phone || '',
        billingEmail: newCompany.billingEmail || '',
        expirationDate: newCompany.expirationDate || '',
        notes: newCompany.notes || '',
        adminPin: newCompany.adminPin || null,
        isDemoCompany: newCompany.isDemoCompany || false,
      };

      if (editingCompany) {
        await updateDoc(doc(db, 'companies', editingCompany.id), companyData);
      } else {
        const newDocRef = doc(collection(db, 'companies'));
        await setDoc(newDocRef, {
          ...companyData,
          createdAt: new Date().toISOString()
        });

        // Create default branch for new company
        const defaultBranch: Omit<Branch, 'id'> = {
          name: 'Casa Matriz',
          companyId: newDocRef.id,
          isActive: true,
          createdAt: new Date().toISOString()
        };
        await addDoc(collection(db, 'branches'), defaultBranch);
      }
      setIsAdding(false);
      setEditingCompany(null);
      setNewCompany({ name: '', subscriptionStatus: 'active', plan: 'emprendedor', paymentStatus: 'up_to_date', maxTerminals: 1, adminPin: '', isDemoCompany: false });
    } catch (error) {
      handleFirestoreError(error, editingCompany ? OperationType.UPDATE : OperationType.CREATE, editingCompany ? `companies/${editingCompany.id}` : 'companies');
    }
  };

  const handleEditClick = (company: Company) => {
    setEditingCompany(company);
    setNewCompany({ ...company });
    setIsAdding(true);
  };

  const handleDelete = (id: string) => {
    setCompanyToDelete(id);
  };

  const confirmDelete = async () => {
    if (!companyToDelete) return;
    try {
      await deleteDoc(doc(db, 'companies', companyToDelete));
      if (selectedCompany?.id === companyToDelete) setSelectedCompany(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `companies/${companyToDelete}`);
    } finally {
      setCompanyToDelete(null);
    }
  };

  const handleAddOrUpdateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompany) return;

    try {
      const branchData = {
        name: newBranch.name || '',
        address: newBranch.address || '',
        phone: newBranch.phone || '',
        isActive: newBranch.isActive ?? true,
        companyId: selectedCompany.id,
      };

      if (editingBranch) {
        await updateDoc(doc(db, 'branches', editingBranch.id), branchData);
      } else {
        await addDoc(collection(db, 'branches'), {
          ...branchData,
          createdAt: new Date().toISOString()
        });
      }
      setIsAddingBranch(false);
      setEditingBranch(null);
      setNewBranch({ name: '', address: '', phone: '', isActive: true });
    } catch (error) {
      handleFirestoreError(error, editingBranch ? OperationType.UPDATE : OperationType.CREATE, editingBranch ? `branches/${editingBranch.id}` : 'branches');
    }
  };

  const handleDeleteBranch = async (id: string) => {
    if (!confirm('¿Estás seguro de que deseas eliminar esta sucursal?')) return;
    try {
      await deleteDoc(doc(db, 'branches', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `branches/${id}`);
    }
  };

  if (loading) {
    return <div className="flex justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-4 border-primary border-t-transparent"></div></div>;
  }

  // --- RENDER: LIST VIEW ---
  if (!selectedCompany && !isAdding) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="text-2xl font-headline font-bold text-on-surface">Directorio de Empresas</h2>
            <p className="text-on-surface-variant">CRM y gestión de suscripciones</p>
          </div>
          <button
            onClick={() => {
              setIsAdding(true);
              setEditingCompany(null);
              setNewCompany({ name: '', subscriptionStatus: 'active', plan: 'emprendedor', paymentStatus: 'up_to_date', maxTerminals: 1, adminPin: '', isDemoCompany: false });
            }}
            className="flex items-center gap-2 bg-primary text-on-primary px-4 py-2 rounded-xl font-medium hover:bg-primary/90 transition-colors"
          >
            <Plus size={20} />
            <span className="hidden sm:inline">Nueva Empresa</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {companies.map(company => (
            <div 
              key={company.id} 
              onClick={() => setSelectedCompany(company)}
              className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-5 hover:border-primary/50 hover:shadow-md transition-all cursor-pointer group"
            >
              <div className="flex justify-between items-start mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-primary-container text-on-primary-container rounded-xl flex items-center justify-center shrink-0">
                    <Building size={24} />
                  </div>
                  <div>
                    <h3 className="font-bold text-lg text-on-surface group-hover:text-primary transition-colors line-clamp-1">
                      {company.name}
                      {company.isDemoCompany && <span className="ml-2 inline-block px-2 py-0.5 bg-orange-100 text-orange-800 text-xs rounded-full align-middle">Playground</span>}
                    </h3>
                    <p className="text-sm text-on-surface-variant line-clamp-1">{company.businessName || 'Sin Razón Social'}</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 mb-4">
                <div className="bg-surface-container-low p-2.5 rounded-lg">
                  <p className="text-xs text-on-surface-variant mb-1 flex items-center gap-1"><Briefcase size={12}/> Plan</p>
                  <p className="font-medium text-sm capitalize">{company.plan || 'Básico'}</p>
                </div>
                <div className="bg-surface-container-low p-2.5 rounded-lg">
                  <p className="text-xs text-on-surface-variant mb-1 flex items-center gap-1"><Monitor size={12}/> Equipos</p>
                  <p className="font-medium text-sm">{company.maxTerminals || 1} permitidos</p>
                </div>
                <div className="bg-surface-container-low p-2.5 rounded-lg">
                  <p className="text-xs text-on-surface-variant mb-1 flex items-center gap-1"><Building size={12}/> Sucursales</p>
                  <p className="font-medium text-sm">{company.maxBranches || 1} permitidas</p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-outline-variant">
                <div className="flex items-center gap-2">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                    company.subscriptionStatus === 'active' ? 'bg-green-100 text-green-800' :
                    company.subscriptionStatus === 'trial' ? 'bg-blue-100 text-blue-800' :
                    'bg-red-100 text-red-800'
                  }`}>
                    {company.subscriptionStatus === 'active' ? 'Activa' : company.subscriptionStatus === 'trial' ? 'Prueba' : 'Inactiva'}
                  </span>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                    company.paymentStatus === 'up_to_date' ? 'bg-green-100 text-green-800' :
                    company.paymentStatus === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                    'bg-red-100 text-red-800'
                  }`}>
                    {company.paymentStatus === 'up_to_date' ? 'Al día' : company.paymentStatus === 'pending' ? 'Pendiente' : 'Moroso'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // --- RENDER: ADD/EDIT FORM ---
  if (isAdding) {
    return (
      <div className="max-w-4xl mx-auto pb-12">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-headline font-bold text-on-surface">
            {editingCompany ? 'Editar Empresa' : 'Nueva Empresa'}
          </h2>
          <button 
            onClick={() => setIsAdding(false)}
            className="p-2 text-on-surface-variant hover:bg-surface-container rounded-full transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        <form onSubmit={handleAddOrUpdateCompany} className="space-y-8">
          {/* Sección Comercial */}
          <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
            <h3 className="text-lg font-semibold mb-4 flex items-center gap-2"><Building size={20} className="text-primary"/> Datos Comerciales</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Nombre de Fantasía *</label>
                <input type="text" required value={newCompany.name || ''} onChange={e => setNewCompany({...newCompany, name: e.target.value})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Razón Social</label>
                <input type="text" value={newCompany.businessName || ''} onChange={e => setNewCompany({...newCompany, businessName: e.target.value})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">RUT Empresa</label>
                <input type="text" value={newCompany.rut || ''} onChange={e => setNewCompany({...newCompany, rut: e.target.value})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" placeholder="Ej: 76.123.456-7" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Giro Comercial</label>
                <input type="text" value={newCompany.commercialBusiness || ''} onChange={e => setNewCompany({...newCompany, commercialBusiness: e.target.value})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-1">Dirección</label>
                <input type="text" value={newCompany.address || ''} onChange={e => setNewCompany({...newCompany, address: e.target.value})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" />
              </div>
            </div>
          </div>

          {/* Sección Contacto */}
          <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
            <h3 className="text-lg font-semibold mb-4 flex items-center gap-2"><Users size={20} className="text-primary"/> Contacto Principal</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Nombre del Dueño/Representante</label>
                <input type="text" value={newCompany.ownerName || ''} onChange={e => setNewCompany({...newCompany, ownerName: e.target.value})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Teléfono / WhatsApp</label>
                <input type="text" value={newCompany.phone || ''} onChange={e => setNewCompany({...newCompany, phone: e.target.value})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-medium mb-1">Correo de Facturación</label>
                <input type="email" value={newCompany.billingEmail || ''} onChange={e => setNewCompany({...newCompany, billingEmail: e.target.value})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" />
              </div>
            </div>
          </div>

          {/* Sección Suscripción */}
          <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
            <h3 className="text-lg font-semibold mb-4 flex items-center gap-2"><CreditCard size={20} className="text-primary"/> Suscripción y Límites</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">Plan</label>
                <select value={newCompany.plan || 'emprendedor'} onChange={e => setNewCompany({...newCompany, plan: e.target.value as any})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none">
                  <option value="trial">Prueba (7 días)</option>
                  <option value="emprendedor">Emprendedor</option>
                  <option value="negocio">Negocio</option>
                  <option value="ilimitado">Ilimitado</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Estado de Cuenta</label>
                <select value={newCompany.subscriptionStatus || 'active'} onChange={e => setNewCompany({...newCompany, subscriptionStatus: e.target.value as any})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none">
                  <option value="active">Activa</option>
                  <option value="trial">En Prueba</option>
                  <option value="inactive">Inactiva / Suspendida</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Estado de Pago</label>
                <select value={newCompany.paymentStatus || 'up_to_date'} onChange={e => setNewCompany({...newCompany, paymentStatus: e.target.value as any})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none">
                  <option value="up_to_date">Al Día</option>
                  <option value="pending">Pendiente</option>
                  <option value="overdue">Moroso</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Límite de Equipos</label>
                <input type="number" min="1" value={newCompany.maxTerminals || 1} onChange={e => setNewCompany({...newCompany, maxTerminals: parseInt(e.target.value)})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Límite de Sucursales</label>
                <input type="number" min="1" value={newCompany.maxBranches || 1} onChange={e => setNewCompany({...newCompany, maxBranches: parseInt(e.target.value)})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Fecha de Vencimiento</label>
                <input type="date" value={newCompany.expirationDate ? newCompany.expirationDate.split('T')[0] : ''} onChange={e => setNewCompany({...newCompany, expirationDate: e.target.value ? new Date(e.target.value).toISOString() : ''})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">PIN Admin (4 dígitos)</label>
                <input type="text" maxLength={4} pattern="\d{4}" value={newCompany.adminPin || ''} onChange={e => setNewCompany({...newCompany, adminPin: e.target.value.replace(/\D/g, '')})} className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none" placeholder="Opcional" />
              </div>
            </div>
          </div>

          {/* Notas Internas */}
          <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
            <h3 className="text-lg font-semibold mb-4 flex items-center gap-2"><FileText size={20} className="text-primary"/> Notas Internas (Solo Super Admin)</h3>
            <textarea 
              value={newCompany.notes || ''} 
              onChange={e => setNewCompany({...newCompany, notes: e.target.value})} 
              className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none min-h-[100px]"
              placeholder="Ej: Cliente solicitó extensión de prueba por 3 días..."
            />
          </div>

          <div className="col-span-1 md:col-span-2 p-4 bg-orange-500/10 border border-orange-500/30 rounded-xl">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={newCompany.isDemoCompany || false}
                onChange={(e) => setNewCompany({...newCompany, isDemoCompany: e.target.checked})}
                className="w-5 h-5 text-orange-500 rounded focus:ring-orange-500 bg-surface-container-lowest border-outline"
              />
              <div>
                <span className="block text-sm font-bold text-orange-600 dark:text-orange-400">Modo Playground (Empresa de Pruebas)</span>
                <span className="block text-xs text-on-surface-variant mt-0.5">Activa la barra de herramientas de simulación (Viaje en el tiempo, roles, etc.) para esta empresa.</span>
              </div>
            </label>
          </div>

          <div className="flex justify-end gap-3 col-span-1 md:col-span-2">
            <button type="button" onClick={() => setIsAdding(false)} className="px-6 py-2.5 border border-outline text-on-surface rounded-xl font-medium hover:bg-surface-container transition-colors">
              Cancelar
            </button>
            <button type="submit" className="px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors flex items-center gap-2">
              <Save size={20} />
              {editingCompany ? 'Guardar Cambios' : 'Crear Empresa'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // --- RENDER: DETAILS VIEW ---
  if (selectedCompany) {
    const getDiagnostic = (company: Company) => {
      const now = new Date();
      const createdAt = new Date(company.createdAt);
      const trialEndDate = new Date(createdAt.getTime() + 7 * 24 * 60 * 60 * 1000);
      
      if (company.subscriptionStatus === 'inactive') return { type: 'error', text: 'ACCESO BLOQUEADO: La cuenta fue desactivada manualmente.' };
      if (company.paymentStatus === 'overdue') return { type: 'error', text: 'ACCESO BLOQUEADO: La cuenta registra pagos atrasados (Estado: Moroso).' };
      if (company.subscriptionStatus === 'trial' && now > trialEndDate) return { type: 'error', text: `ACCESO BLOQUEADO: El periodo de prueba de 7 días finalizó el ${trialEndDate.toLocaleDateString()}.` };
      if (company.subscriptionStatus === 'active' && company.expirationDate && now > new Date(company.expirationDate)) return { type: 'error', text: `ACCESO BLOQUEADO: El plan expiró el ${new Date(company.expirationDate).toLocaleDateString()}.` };
      
      if (company.subscriptionStatus === 'trial') {
        const daysLeft = Math.ceil((trialEndDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        return { type: 'warning', text: `ACCESO PERMITIDO (CON ALERTA): El cliente está en periodo de prueba. Le quedan ${daysLeft} días.` };
      }
      
      return { type: 'success', text: 'ACCESO PERMITIDO: Cuenta activa y pagos al día.' };
    };

    const diagnostic = getDiagnostic(selectedCompany);

    return (
      <div className="max-w-5xl mx-auto space-y-6 pb-12">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setSelectedCompany(null)}
              className="p-2 text-on-surface-variant hover:bg-surface-container rounded-full transition-colors"
            >
              <X size={24} />
            </button>
            <div>
              <h2 className="text-2xl font-headline font-bold text-on-surface flex items-center gap-2">
                {selectedCompany.name}
                {selectedCompany.isDemoCompany && <span className="px-2 py-1 bg-orange-100 text-orange-800 text-xs rounded-full">Playground</span>}
              </h2>
              <p className="text-on-surface-variant">{selectedCompany.businessName || 'Sin Razón Social'}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button 
              onClick={() => handleEditClick(selectedCompany)}
              className="flex items-center gap-2 px-4 py-2 bg-surface-container-high text-on-surface rounded-xl font-medium hover:bg-surface-container-highest transition-colors"
            >
              <Edit2 size={18} /> Editar
            </button>
            <button 
              onClick={() => handleDelete(selectedCompany.id)}
              className="flex items-center gap-2 px-4 py-2 bg-error-container text-on-error-container rounded-xl font-medium hover:bg-error-container/80 transition-colors"
            >
              <Trash2 size={18} /> Eliminar
            </button>
          </div>
        </div>

        {/* Panel de Diagnóstico en Vivo */}
        <div className={`p-4 rounded-2xl border flex items-start gap-3 ${
          diagnostic.type === 'error' ? 'bg-error-container/20 border-error-container text-error' :
          diagnostic.type === 'warning' ? 'bg-yellow-100 border-yellow-200 text-yellow-800' :
          'bg-green-100 border-green-200 text-green-800'
        }`}>
          {diagnostic.type === 'error' ? <AlertCircle size={24} className="shrink-0" /> : <CheckCircle2 size={24} className="shrink-0" />}
          <div>
            <h4 className="font-bold mb-1">Diagnóstico del Sistema</h4>
            <p className="text-sm font-medium">{diagnostic.text}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Columna Izquierda: Datos Comerciales y Contacto */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
              <h3 className="text-lg font-semibold mb-4 border-b border-outline-variant pb-2">Información Comercial</h3>
              <div className="grid grid-cols-2 gap-y-4 gap-x-6">
                <div>
                  <p className="text-sm text-on-surface-variant">RUT</p>
                  <p className="font-medium">{selectedCompany.rut || '-'}</p>
                </div>
                <div>
                  <p className="text-sm text-on-surface-variant">Giro Comercial</p>
                  <p className="font-medium">{selectedCompany.commercialBusiness || '-'}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-sm text-on-surface-variant">Dirección</p>
                  <p className="font-medium flex items-center gap-2">
                    <MapPin size={16} className="text-on-surface-variant" />
                    {selectedCompany.address || '-'}
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
              <h3 className="text-lg font-semibold mb-4 border-b border-outline-variant pb-2">Contacto</h3>
              <div className="grid grid-cols-2 gap-y-4 gap-x-6">
                <div className="col-span-2">
                  <p className="text-sm text-on-surface-variant">Dueño / Representante</p>
                  <p className="font-medium flex items-center gap-2">
                    <Users size={16} className="text-on-surface-variant" />
                    {selectedCompany.ownerName || '-'}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-on-surface-variant">Teléfono</p>
                  <p className="font-medium flex items-center gap-2">
                    <Phone size={16} className="text-on-surface-variant" />
                    {selectedCompany.phone || '-'}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-on-surface-variant">Correo Facturación</p>
                  <p className="font-medium flex items-center gap-2">
                    <Mail size={16} className="text-on-surface-variant" />
                    {selectedCompany.billingEmail || '-'}
                  </p>
                </div>
              </div>
            </div>
            
            {selectedCompany.notes && (
              <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm bg-yellow-50/30">
                <h3 className="text-lg font-semibold mb-2 flex items-center gap-2"><FileText size={18}/> Notas Internas</h3>
                <p className="text-sm whitespace-pre-wrap">{selectedCompany.notes}</p>
              </div>
            )}
          </div>

          {/* Columna Derecha: Suscripción y Estado */}
          <div className="space-y-6">
            <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
              <h3 className="text-lg font-semibold mb-4 border-b border-outline-variant pb-2">Estado de Suscripción</h3>
              
              <div className="space-y-4">
                <div>
                  <p className="text-sm text-on-surface-variant mb-1">Estado de Cuenta</p>
                  <span className={`px-3 py-1 rounded-full text-sm font-medium inline-block ${
                    selectedCompany.subscriptionStatus === 'active' ? 'bg-green-100 text-green-800' :
                    selectedCompany.subscriptionStatus === 'trial' ? 'bg-blue-100 text-blue-800' :
                    'bg-red-100 text-red-800'
                  }`}>
                    {selectedCompany.subscriptionStatus === 'active' ? 'Activa' : selectedCompany.subscriptionStatus === 'trial' ? 'En Prueba' : 'Inactiva'}
                  </span>
                </div>

                <div>
                  <p className="text-sm text-on-surface-variant mb-1">Plan Actual</p>
                  <p className="font-medium capitalize text-lg flex items-center gap-2">
                    <Briefcase size={18} className="text-primary"/> 
                    {selectedCompany.plan || 'Emprendedor'}
                  </p>
                </div>

                <div>
                  <p className="text-sm text-on-surface-variant mb-1">Estado de Pago</p>
                  <span className={`px-3 py-1 rounded-full text-sm font-medium inline-block ${
                    selectedCompany.paymentStatus === 'up_to_date' ? 'bg-green-100 text-green-800' :
                    selectedCompany.paymentStatus === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                    'bg-red-100 text-red-800'
                  }`}>
                    {selectedCompany.paymentStatus === 'up_to_date' ? 'Al Día' : selectedCompany.paymentStatus === 'pending' ? 'Pendiente' : 'Moroso'}
                  </span>
                </div>

                <div className="pt-4 border-t border-outline-variant">
                  <p className="text-sm text-on-surface-variant mb-1">Límite de Equipos</p>
                  <p className="font-medium flex items-center gap-2">
                    <Monitor size={18} className="text-on-surface-variant"/> 
                    {selectedCompany.maxTerminals || 1} terminales permitidos
                  </p>
                </div>

                <div className="pt-4 border-t border-outline-variant">
                  <p className="text-sm text-on-surface-variant mb-1">Límite de Sucursales</p>
                  <p className="font-medium flex items-center gap-2">
                    <Building size={18} className="text-on-surface-variant"/> 
                    {selectedCompany.maxBranches || 1} sucursales permitidas
                  </p>
                </div>

                <div className="pt-4 border-t border-outline-variant">
                  <p className="text-sm text-on-surface-variant mb-1">Vencimiento</p>
                  <p className="font-medium flex items-center gap-2">
                    <Calendar size={18} className="text-on-surface-variant"/> 
                    {selectedCompany.expirationDate ? new Date(selectedCompany.expirationDate).toLocaleDateString() : 'No definido'}
                  </p>
                </div>
              </div>
            </div>

            {/* Gestión de Sucursales (Solo Master) */}
            <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant shadow-sm">
              <div className="flex justify-between items-center mb-4 border-b border-outline-variant pb-2">
                <h3 className="text-lg font-semibold flex items-center gap-2">
                  <MapPinned size={20} className="text-primary"/> Sucursales
                </h3>
                <button
                  onClick={() => {
                    setIsAddingBranch(true);
                    setEditingBranch(null);
                    setNewBranch({ name: '', address: '', phone: '', isActive: true });
                  }}
                  className="p-1.5 bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-colors"
                  title="Agregar Sucursal"
                >
                  <Plus size={18} />
                </button>
              </div>

              {isAddingBranch ? (
                <form onSubmit={handleAddOrUpdateBranch} className="space-y-3 mb-4 p-4 bg-surface-container-low rounded-2xl border border-outline-variant">
                  <div className="flex justify-between items-center mb-2">
                    <h4 className="font-medium text-sm">{editingBranch ? 'Editar Sucursal' : 'Nueva Sucursal'}</h4>
                    <button type="button" onClick={() => setIsAddingBranch(false)} className="text-on-surface-variant hover:text-on-surface">
                      <X size={16} />
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Nombre de la sucursal *"
                    required
                    value={newBranch.name}
                    onChange={e => setNewBranch({...newBranch, name: e.target.value})}
                    className="w-full px-3 py-1.5 bg-surface-container-lowest border border-outline rounded-lg text-sm outline-none focus:ring-1 focus:ring-primary"
                  />
                  <input
                    type="text"
                    placeholder="Dirección"
                    value={newBranch.address}
                    onChange={e => setNewBranch({...newBranch, address: e.target.value})}
                    className="w-full px-3 py-1.5 bg-surface-container-lowest border border-outline rounded-lg text-sm outline-none focus:ring-1 focus:ring-primary"
                  />
                  <input
                    type="text"
                    placeholder="Teléfono"
                    value={newBranch.phone}
                    onChange={e => setNewBranch({...newBranch, phone: e.target.value})}
                    className="w-full px-3 py-1.5 bg-surface-container-lowest border border-outline rounded-lg text-sm outline-none focus:ring-1 focus:ring-primary"
                  />
                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setIsAddingBranch(false)} className="px-3 py-1 text-xs font-medium border border-outline rounded-lg">Cancelar</button>
                    <button type="submit" className="px-3 py-1 text-xs font-medium bg-primary text-on-primary rounded-lg">Guardar</button>
                  </div>
                </form>
              ) : null}

              <div className="space-y-2">
                {branches.length === 0 ? (
                  <p className="text-xs text-on-surface-variant text-center py-4 italic">No hay sucursales registradas.</p>
                ) : (
                  branches.map(branch => (
                    <div key={branch.id} className="flex items-center justify-between p-3 bg-surface-container-low rounded-xl border border-outline-variant group">
                      <div className="min-w-0">
                        <p className="font-medium text-sm truncate">{branch.name}</p>
                        <p className="text-[10px] text-on-surface-variant truncate">{branch.address || 'Sin dirección'}</p>
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => {
                            setEditingBranch(branch);
                            setNewBranch({ ...branch });
                            setIsAddingBranch(true);
                          }}
                          className="p-1 text-on-surface-variant hover:text-primary transition-colors"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          onClick={() => handleDeleteBranch(branch.id)}
                          className="p-1 text-on-surface-variant hover:text-error transition-colors"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Modal de Confirmación */}
        {companyToDelete && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-surface-container-lowest rounded-3xl p-6 max-w-md w-full shadow-xl">
              <div className="flex justify-between items-start mb-4">
                <h3 className="text-xl font-headline font-bold text-on-surface flex items-center gap-2">
                  <Trash2 className="text-error" />
                  Eliminar Empresa
                </h3>
                <button onClick={() => setCompanyToDelete(null)} className="text-on-surface-variant hover:bg-surface-container p-1 rounded-full transition-colors">
                  <X size={20} />
                </button>
              </div>
              <p className="text-on-surface-variant mb-6">
                ¿Estás seguro de que deseas eliminar esta empresa? Esto no se puede deshacer y se perderán todos los datos asociados.
              </p>
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setCompanyToDelete(null)}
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
  }

  return null;
};
