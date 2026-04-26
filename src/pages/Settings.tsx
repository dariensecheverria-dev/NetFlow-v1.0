import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { auth, db } from '../firebase';
import { updatePassword } from 'firebase/auth';
import { doc, updateDoc, getDoc, collection, query, where, onSnapshot, addDoc } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Building, MapPin, Phone, Plus, Power, PowerOff, User as UserIcon, Shield, Settings as SettingsIcon, Upload, X } from 'lucide-react';
import { Branch, Company } from '../types';
import { useAppContext, OperationType } from '../context/AppContext';

export const Settings: React.FC = () => {
  const { user } = useAuth();
  const { handleFirestoreError, showNotification } = useAppContext();
  
  const [activeTab, setActiveTab] = useState<'profile' | 'company' | 'branches'>('profile');
  
  // Profile state
  const [name, setName] = useState(user?.name || '');
  const [profileMessage, setProfileMessage] = useState({ type: '', text: '' });
  
  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState({ type: '', text: '' });
  const [loading, setLoading] = useState(false);

  // Company state
  const [companyName, setCompanyName] = useState('');
  const [adminPin, setAdminPin] = useState('');
  const [isDemoCompany, setIsDemoCompany] = useState(false);
  const [companyRut, setCompanyRut] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [companyPhone, setCompanyPhone] = useState('');
  const [companyLogoUrl, setCompanyLogoUrl] = useState('');
  const [ticketFooter, setTicketFooter] = useState('');
  const [companyMessage, setCompanyMessage] = useState({ type: '', text: '' });
  const [loadingCompany, setLoadingCompany] = useState(false);
  const [company, setCompany] = useState<Company | null>(null);

  // Branches state
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loadingBranches, setLoadingBranches] = useState(true);
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [newBranch, setNewBranch] = useState({ name: '', address: '', phone: '' });

  useEffect(() => {
    const fetchCompany = async () => {
      if ((user?.role === 'owner' || user?.role === 'master') && user.companyId) {
        try {
          const companyDoc = await getDoc(doc(db, 'companies', user.companyId));
          if (companyDoc.exists()) {
            const data = companyDoc.data() as Company;
            setCompany({ id: companyDoc.id, ...data });
            setCompanyName(data.name);
            setAdminPin(data.adminPin || '');
            setIsDemoCompany(data.isDemoCompany || false);
            setCompanyRut(data.rut || '');
            setCompanyAddress(data.address || '');
            setCompanyPhone(data.phone || '');
            setCompanyLogoUrl(data.logoUrl || '');
            setTicketFooter(data.ticketFooter || '');
          }
        } catch (error) {
          console.error("Error fetching company details:", error);
        }
      }
    };
    fetchCompany();

    // Fetch branches
    if (user?.companyId) {
      const q = query(collection(db, 'branches'), where('companyId', '==', user.companyId));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const branchesData = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Branch[];
        setBranches(branchesData);
        setLoadingBranches(false);
      }, (error) => {
        handleFirestoreError(error, OperationType.LIST, 'branches');
      });
      return () => unsubscribe();
    }
  }, [user, handleFirestoreError]);

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.companyId || !company) return;

    const maxBranches = company.maxBranches || 1;
    if (branches.length >= maxBranches) {
      showNotification(`Has alcanzado el límite de sucursales (${maxBranches}).`);
      return;
    }

    try {
      const branchData: Omit<Branch, 'id'> = {
        name: newBranch.name,
        address: newBranch.address,
        phone: newBranch.phone,
        companyId: user.companyId,
        isActive: true,
        createdAt: new Date().toISOString()
      };
      await addDoc(collection(db, 'branches'), branchData);
      setShowBranchModal(false);
      setNewBranch({ name: '', address: '', phone: '' });
      showNotification('Sucursal creada correctamente.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'branches');
    }
  };

  const handleToggleBranch = async (branch: Branch) => {
    try {
      await updateDoc(doc(db, 'branches', branch.id), {
        isActive: !branch.isActive
      });
      showNotification(`Sucursal ${branch.isActive ? 'desactivada' : 'activada'}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `branches/${branch.id}`);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMessage({ type: '', text: '' });
    
    try {
      if (!user) return;
      await updateDoc(doc(db, 'users', user.id), {
        name
      });
      setProfileMessage({ type: 'success', text: 'Perfil actualizado correctamente.' });
    } catch (error) {
      console.error(error);
      setProfileMessage({ type: 'error', text: 'Error al actualizar el perfil.' });
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage({ type: '', text: '' });

    if (!currentPassword) {
      setPasswordMessage({ type: 'error', text: 'Debes ingresar tu contraseña actual.' });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: 'error', text: 'Las contraseñas no coinciden.' });
      return;
    }

    if (newPassword.length < 6) {
      setPasswordMessage({ type: 'error', text: 'La contraseña debe tener al menos 6 caracteres.' });
      return;
    }

    setLoading(true);
    try {
      if (!auth.currentUser || !user) throw new Error("No hay sesión activa");
      
      // Re-authenticate first to avoid requires-recent-login
      const { EmailAuthProvider, reauthenticateWithCredential } = await import('firebase/auth');
      const credential = EmailAuthProvider.credential(auth.currentUser.email!, currentPassword);
      await reauthenticateWithCredential(auth.currentUser, credential);

      await updatePassword(auth.currentUser, newPassword);
      setPasswordMessage({ type: 'success', text: 'Contraseña actualizada correctamente.' });
      setNewPassword('');
      setConfirmPassword('');
      setCurrentPassword('');
    } catch (error: any) {
      console.error(error);
      if (error.code === 'auth/requires-recent-login') {
        setPasswordMessage({ type: 'error', text: 'Por seguridad, debes cerrar sesión y volver a entrar para cambiar tu contraseña.' });
      } else if (error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        setPasswordMessage({ type: 'error', text: 'La contraseña actual es incorrecta.' });
      } else {
        setPasswordMessage({ type: 'error', text: 'Error al actualizar la contraseña.' });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check size (Base64 adds overhead, keep it small for rules limit)
    if (file.size > 500 * 1024) { 
      setCompanyMessage({ type: 'error', text: 'La imagen es demasiado grande. Máximo 500KB para asegurar el correcto guardado.' });
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setCompanyLogoUrl(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleUpdateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setCompanyMessage({ type: '', text: '' });
    
    if (!user?.companyId) return;

    if (adminPin && adminPin.length < 4) {
      setCompanyMessage({ type: 'error', text: 'El PIN de administrador debe tener al menos 4 caracteres.' });
      return;
    }

    setLoadingCompany(true);
    try {
      const updateData: any = {
        name: companyName,
        adminPin: adminPin || null,
        rut: companyRut,
        address: companyAddress,
        phone: companyPhone,
        logoUrl: companyLogoUrl,
        ticketFooter: ticketFooter,
      };

      if (user?.role === 'master') {
        updateData.isDemoCompany = isDemoCompany;
      }

      await updateDoc(doc(db, 'companies', user.companyId), updateData);
      setCompanyMessage({ type: 'success', text: 'Datos de la empresa actualizados.' });
    } catch (error) {
      console.error(error);
      setCompanyMessage({ type: 'error', text: 'Error al actualizar la empresa.' });
    } finally {
      setLoadingCompany(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-headline font-bold text-on-surface">Configuración</h1>
          <p className="text-on-surface-variant mt-1">
            Administra tu información personal, empresa y sucursales.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-outline-variant overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab('profile')}
          className={`px-6 py-3 font-medium text-sm transition-colors relative whitespace-nowrap ${
            activeTab === 'profile' ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <div className="flex items-center gap-2">
            <UserIcon size={18} />
            Perfil y Seguridad
          </div>
          {activeTab === 'profile' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-full" />}
        </button>
        
        {(user?.role === 'owner' || user?.role === 'master') && (
          <>
            <button
              onClick={() => setActiveTab('company')}
              className={`px-6 py-3 font-medium text-sm transition-colors relative whitespace-nowrap ${
                activeTab === 'company' ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <div className="flex items-center gap-2">
                <Building size={18} />
                Empresa
              </div>
              {activeTab === 'company' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-full" />}
            </button>
            <button
              onClick={() => setActiveTab('branches')}
              className={`px-6 py-3 font-medium text-sm transition-colors relative whitespace-nowrap ${
                activeTab === 'branches' ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <div className="flex items-center gap-2">
                <MapPin size={18} />
                Sucursales
              </div>
              {activeTab === 'branches' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-full" />}
            </button>
          </>
        )}
      </div>

      <div className="mt-6">
        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Profile Section */}
            <div className="bg-surface-container-low p-6 rounded-3xl border border-outline-variant shadow-sm">
              <h2 className="text-xl font-headline font-semibold mb-6 flex items-center gap-2">
                <UserIcon className="text-primary" size={24} />
                Datos Personales
              </h2>
              
              {profileMessage.text && (
                <div className={`mb-6 p-4 rounded-xl flex items-start gap-3 ${
                  profileMessage.type === 'error' ? 'bg-error-container/20 text-error border border-error-container' : 'bg-green-100 text-green-800 border border-green-200'
                }`}>
                  {profileMessage.type === 'error' ? <AlertCircle size={20} /> : <CheckCircle2 size={20} />}
                  <p className="text-sm font-medium">{profileMessage.text}</p>
                </div>
              )}

              <form onSubmit={handleUpdateProfile} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Usuario</label>
                  <input
                    type="text"
                    value={user?.username || ''}
                    disabled
                    className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl text-on-surface-variant opacity-70"
                  />
                  <p className="text-xs text-on-surface-variant mt-1">El nombre de usuario no se puede cambiar.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Nombre Completo</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="mt-4 px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors"
                >
                  Guardar Cambios
                </button>
              </form>
            </div>

            {/* Security Section */}
            <div className="bg-surface-container-low p-6 rounded-3xl border border-outline-variant shadow-sm">
              <h2 className="text-xl font-headline font-semibold mb-6 flex items-center gap-2">
                <Shield className="text-primary" size={24} />
                Seguridad
              </h2>
              
              {passwordMessage.text && (
                <div className={`mb-6 p-4 rounded-xl flex items-start gap-3 ${
                  passwordMessage.type === 'error' ? 'bg-error-container/20 text-error border border-error-container' : 'bg-green-100 text-green-800 border border-green-200'
                }`}>
                  {passwordMessage.type === 'error' ? <AlertCircle size={20} /> : <CheckCircle2 size={20} />}
                  <p className="text-sm font-medium">{passwordMessage.text}</p>
                </div>
              )}

              <form onSubmit={handleUpdatePassword} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Contraseña Actual</label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                    placeholder="••••••••"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Nueva Contraseña</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                    placeholder="••••••••"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Confirmar Contraseña</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                    placeholder="••••••••"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="mt-4 px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {loading ? 'Actualizando...' : 'Cambiar Contraseña'}
                </button>
              </form>
            </div>
          </div>
        )}

        {activeTab === 'company' && (user?.role === 'owner' || user?.role === 'master') && (
          <div className="bg-surface-container-low p-6 rounded-3xl border border-outline-variant shadow-sm">
            <h2 className="text-xl font-headline font-semibold mb-6 flex items-center gap-2">
              <Building className="text-primary" size={24} />
              Ajustes de la Empresa
            </h2>
            
            {companyMessage.text && (
              <div className={`mb-6 p-4 rounded-xl flex items-start gap-3 ${
                companyMessage.type === 'error' ? 'bg-error-container/20 text-error border border-error-container' : 'bg-green-100 text-green-800 border border-green-200'
              }`}>
                {companyMessage.type === 'error' ? <AlertCircle size={20} /> : <CheckCircle2 size={20} />}
                <p className="text-sm font-medium">{companyMessage.text}</p>
              </div>
            )}

            <form onSubmit={handleUpdateCompany} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1 tracking-tight">Nombre de la Empresa</label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1 tracking-tight">RUT Empresa (Opcional)</label>
                  <input
                    type="text"
                    value={companyRut}
                    onChange={(e) => setCompanyRut(e.target.value)}
                    className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                    placeholder="Ej: 12.345.678-9"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1 tracking-tight">Dirección Comercial</label>
                  <input
                    type="text"
                    value={companyAddress}
                    onChange={(e) => setCompanyAddress(e.target.value)}
                    className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                    placeholder="Ej: Av. Las Condes 1234, Santiago"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1 tracking-tight">Teléfono de Contacto</label>
                  <input
                    type="text"
                    value={companyPhone}
                    onChange={(e) => setCompanyPhone(e.target.value)}
                    className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                    placeholder="Ej: +56 9 1234 5678"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-outline-variant">
                <h3 className="text-sm font-bold text-primary uppercase tracking-wider mb-4">Personalización de Ticket (PDF)</h3>
                
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium mb-1 tracking-tight">Logo de la Empresa (Opcional)</label>
                    <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center bg-surface-container-low/50 p-4 rounded-xl border border-dashed border-outline">
                      <div className="flex-1 space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="url"
                            value={companyLogoUrl}
                            onChange={(e) => setCompanyLogoUrl(e.target.value)}
                            className="flex-1 px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none text-sm"
                            placeholder="https://ejemplo.com/logo.png"
                          />
                          <button
                            type="button"
                            onClick={() => document.getElementById('logo-upload')?.click()}
                            className="px-4 py-2 bg-primary text-on-primary rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-primary/90 transition-colors"
                          >
                            <Upload size={16} />
                            Subir
                          </button>
                          <input
                            id="logo-upload"
                            type="file"
                            accept="image/*"
                            onChange={handleLogoUpload}
                            className="hidden"
                          />
                        </div>
                        <p className="text-[10px] text-on-surface-variant italic">Puedes pegar una URL o subir un archivo directamente desde tu equipo (Máx 500KB).</p>
                      </div>
                      
                      {companyLogoUrl && (
                        <div className="relative group shrink-0">
                          <div className="w-20 h-20 rounded-xl bg-white border border-outline p-2 flex items-center justify-center overflow-hidden shadow-sm">
                            <img src={companyLogoUrl} alt="Logo preview" className="max-w-full max-h-full object-contain" />
                          </div>
                          <button
                            type="button"
                            onClick={() => setCompanyLogoUrl('')}
                            className="absolute -top-2 -right-2 w-6 h-6 bg-error text-on-error rounded-full flex items-center justify-center shadow-lg hover:scale-110 transition-transform"
                            title="Quitar logo"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-1 tracking-tight">Mensaje al Pie del Ticket</label>
                    <textarea
                      value={ticketFooter}
                      onChange={(e) => setTicketFooter(e.target.value)}
                      className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none text-sm min-h-[80px]"
                      placeholder="Ej: ¡Gracias por su compra! Visite nuestro sitio web."
                    />
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-outline-variant">
                <div>
                  <label className="block text-sm font-medium mb-1 tracking-tight">PIN de Administrador (Seguridad POS)</label>
                  <input
                    type="password"
                    value={adminPin}
                    onChange={(e) => setAdminPin(e.target.value)}
                    className="w-full px-4 py-2 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                    placeholder="••••"
                  />
                  <p className="text-xs text-on-surface-variant mt-1">Requerido para eliminar líneas del carrito en el punto de venta.</p>
                </div>
              </div>

              {user?.role === 'master' && (
                <div className="mt-6 p-4 bg-orange-500/10 border border-orange-500/30 rounded-xl">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isDemoCompany}
                      onChange={(e) => setIsDemoCompany(e.target.checked)}
                      className="w-5 h-5 text-orange-500 rounded focus:ring-orange-500 bg-surface-container-lowest border-outline"
                    />
                    <div>
                      <span className="block text-sm font-bold text-orange-600 dark:text-orange-400">Modo Playground (Empresa de Pruebas)</span>
                      <span className="block text-xs text-on-surface-variant mt-0.5">Activa la barra de herramientas de simulación (Viaje en el tiempo, roles, etc.)</span>
                    </div>
                  </label>
                </div>
              )}

              <button
                type="submit"
                disabled={loadingCompany}
                className="mt-4 px-6 py-2.5 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
              >
                {loadingCompany ? 'Guardando...' : 'Guardar Datos de Empresa'}
              </button>
            </form>
          </div>
        )}

        {activeTab === 'branches' && (user?.role === 'owner' || user?.role === 'master') && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-headline font-semibold flex items-center gap-2">
                <MapPin className="text-primary" size={24} />
                Gestión de Sucursales
              </h2>
              <button
                onClick={() => setShowBranchModal(true)}
                disabled={branches.length >= (company?.maxBranches || 1)}
                className="flex items-center gap-2 bg-primary text-on-primary px-4 py-2 rounded-xl font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
              >
                <Plus size={20} />
                Nueva Sucursal
              </button>
            </div>

            <div className="bg-surface-container-low p-4 rounded-xl border border-outline-variant flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-primary/10 rounded-lg">
                  <Building className="text-primary" size={20} />
                </div>
                <div>
                  <p className="text-sm font-medium">Plan Actual</p>
                  <p className="text-xs text-on-surface-variant">Límite: {company?.maxBranches || 1} sucursales</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold">{branches.length} / {company?.maxBranches || 1}</p>
                <div className="w-32 h-1.5 bg-surface-container-highest rounded-full mt-1 overflow-hidden">
                  <div 
                    className="h-full bg-primary" 
                    style={{ width: `${Math.min(100, (branches.length / (company?.maxBranches || 1)) * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {branches.map(branch => (
                <div key={branch.id} className="bg-surface-container-low p-5 rounded-2xl border border-outline-variant shadow-sm hover:border-primary/30 transition-colors">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <h3 className="font-bold text-lg">{branch.name}</h3>
                      <p className="text-xs text-on-surface-variant">ID: {branch.id}</p>
                    </div>
                    <button
                      onClick={() => handleToggleBranch(branch)}
                      className={`p-2 rounded-xl transition-colors ${
                        branch.isActive ? 'text-amber-600 hover:bg-amber-100' : 'text-green-600 hover:bg-green-100'
                      }`}
                      title={branch.isActive ? 'Desactivar' : 'Activar'}
                    >
                      {branch.isActive ? <PowerOff size={20} /> : <Power size={20} />}
                    </button>
                  </div>
                  
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm text-on-surface-variant">
                      <MapPin size={16} />
                      {branch.address || 'Sin dirección'}
                    </div>
                    <div className="flex items-center gap-2 text-sm text-on-surface-variant">
                      <Phone size={16} />
                      {branch.phone || 'Sin teléfono'}
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-outline-variant flex justify-between items-center">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      branch.isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                    }`}>
                      {branch.isActive ? 'Activa' : 'Inactiva'}
                    </span>
                    <span className="text-[10px] text-on-surface-variant">
                      Creada: {new Date(branch.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {branches.length === 0 && !loadingBranches && (
              <div className="text-center py-12 bg-surface-container-low rounded-3xl border border-dashed border-outline">
                <Building className="mx-auto text-on-surface-variant opacity-20 mb-4" size={48} />
                <p className="text-on-surface-variant">No tienes sucursales registradas.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Branch Modal */}
      {showBranchModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-surface-container-lowest w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-6 border-b border-outline-variant flex justify-between items-center">
              <h3 className="text-xl font-headline font-bold">Nueva Sucursal</h3>
              <button onClick={() => setShowBranchModal(false)} className="p-2 hover:bg-surface-container-low rounded-full transition-colors">
                <Plus className="rotate-45" size={24} />
              </button>
            </div>
            <form onSubmit={handleAddBranch} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Nombre de la Sucursal</label>
                <input
                  type="text"
                  value={newBranch.name}
                  onChange={e => setNewBranch({...newBranch, name: e.target.value})}
                  placeholder="Ej: Sucursal Centro"
                  className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Dirección</label>
                <input
                  type="text"
                  value={newBranch.address}
                  onChange={e => setNewBranch({...newBranch, address: e.target.value})}
                  placeholder="Calle 123, Ciudad"
                  className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Teléfono</label>
                <input
                  type="text"
                  value={newBranch.phone}
                  onChange={e => setNewBranch({...newBranch, phone: e.target.value})}
                  placeholder="+56 9 ..."
                  className="w-full px-4 py-2 bg-surface-container-low border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                />
              </div>
              <div className="pt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowBranchModal(false)}
                  className="flex-1 px-4 py-2.5 border border-outline text-on-surface font-medium rounded-xl hover:bg-surface-container-low transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2.5 bg-primary text-on-primary font-medium rounded-xl hover:bg-primary/90 transition-colors"
                >
                  Crear Sucursal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
