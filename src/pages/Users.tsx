import React, { useState, useEffect } from 'react';
import { collection, getDocs, doc, setDoc, deleteDoc, updateDoc, query, where } from 'firebase/firestore';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { db, secondaryAuth } from '../firebase';
import { User, Role, Company, Branch } from '../types';
import { translateRole } from '../lib/translations';
import { useAuth } from '../context/AuthContext';
import { useAppContext, OperationType } from '../context/AppContext';
import { Plus, Trash2, Shield, Building, User as UserIcon, Power, PowerOff, Edit2, X, Key, MapPin } from 'lucide-react';
import { Modal } from '../components/Modal';

export const Users: React.FC = () => {
  const { user: currentUser, resetPassword } = useAuth();
  const { showNotification, handleFirestoreError } = useAppContext();
  const [users, setUsers] = useState<User[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState('');
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('cashier');
  const [companyId, setCompanyId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [requiresPasswordChange, setRequiresPasswordChange] = useState(true);

  useEffect(() => {
    fetchUsers();
    fetchCompanies();
  }, []);

  useEffect(() => {
    const targetCompanyId = currentUser?.role === 'master' ? companyId : currentUser?.companyId;
    if (targetCompanyId) {
      fetchBranches(targetCompanyId);
    } else {
      setBranches([]);
    }
  }, [companyId, currentUser?.companyId, currentUser?.role]);

  const fetchUsers = async () => {
    try {
      let usersQuery;
      if (currentUser?.role === 'master') {
        usersQuery = collection(db, 'users');
      } else {
        usersQuery = query(collection(db, 'users'), where('companyId', '==', currentUser?.companyId));
      }
      
      const querySnapshot = await getDocs(usersQuery);
      const usersData: User[] = [];
      querySnapshot.forEach((doc) => {
        usersData.push({ id: doc.id, ...(doc.data() as object) } as User);
      });
      setUsers(usersData);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    } finally {
      setLoading(false);
    }
  };

  const fetchCompanies = async () => {
    try {
      let companiesQuery;
      if (currentUser?.role === 'master') {
        companiesQuery = collection(db, 'companies');
      } else {
        // Owners/Admins can only see their own company
        companiesQuery = query(collection(db, 'companies'), where('__name__', '==', currentUser?.companyId));
      }
      
      const querySnapshot = await getDocs(companiesQuery);
      const companiesData: Company[] = [];
      querySnapshot.forEach((doc) => {
        companiesData.push({ id: doc.id, ...(doc.data() as object) } as Company);
      });
      setCompanies(companiesData);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'companies');
    }
  };

  const fetchBranches = async (cid: string) => {
    setLoadingBranches(true);
    try {
      const q = query(collection(db, 'branches'), where('companyId', '==', cid));
      const querySnapshot = await getDocs(q);
      const branchesData: Branch[] = [];
      querySnapshot.forEach((doc) => {
        branchesData.push({ id: doc.id, ...(doc.data() as object) } as Branch);
      });
      setBranches(branchesData);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'branches');
    } finally {
      setLoadingBranches(false);
    }
  };

  const handleCreateOrUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    try {
      const finalCompanyId = currentUser?.role === 'master' ? companyId : currentUser?.companyId;

      if (editingUser) {
        // Update existing user
        const updatedData: any = {
          name,
          role,
          username: email.split('@')[0].toLowerCase().trim(),
          requiresPasswordChange,
          ...(finalCompanyId && { companyId: finalCompanyId }),
        };

        if (role === 'owner' || role === 'master') {
          updatedData.branchId = null; // Clear branch for global roles
        } else if (branchId) {
          updatedData.branchId = branchId;
        }
        updateDoc(doc(db, 'users', editingUser.id), updatedData);
        showNotification('Usuario actualizado');
      } else {
        // Create auth record using secondary app
        const userCredential = await createUserWithEmailAndPassword(secondaryAuth, email, password);
        const newUid = userCredential.user.uid;

        // Create firestore document
        const newUser: any = {
          uid: newUid,
          name,
          email: email.toLowerCase().trim(),
          username: email.split('@')[0].toLowerCase().trim(),
          role,
          isActive: true,
          requiresPasswordChange,
          ...(finalCompanyId && { companyId: finalCompanyId }),
        };

        if (role !== 'owner' && role !== 'master' && branchId) {
          newUser.branchId = branchId;
        }

        try {
          await setDoc(doc(db, 'users', newUid), newUser);
          await secondaryAuth.signOut();
        } catch (firestoreError) {
          // If Firestore creation fails, delete the Auth user to prevent orphaned records
          await userCredential.user.delete();
          await secondaryAuth.signOut();
          throw firestoreError;
        }
      }

      setShowModal(false);
      resetForm();
      fetchUsers();
    } catch (err: any) {
      // Handle Auth errors specifically
      const errorCode = err.code || '';
      const errorMessage = err.message || '';
      
      if (errorCode === 'auth/email-already-in-use' || errorMessage.includes('auth/email-already-in-use')) {
        setError('El correo electrónico ya está registrado por otro usuario.');
        return;
      } else if (errorCode === 'auth/weak-password' || errorMessage.includes('auth/weak-password')) {
        setError('La contraseña es demasiado débil (mínimo 6 caracteres).');
        return;
      } else if (errorCode === 'auth/invalid-email' || errorMessage.includes('auth/invalid-email')) {
        setError('El formato del correo electrónico es inválido.');
        return;
      }

      console.error("Error saving user:", err);

      // Handle Firestore errors
      if (err.message && err.message.includes('{')) {
        // Already handled by handleFirestoreError
        return;
      }
      
      // Try to set a generic error message for the UI if it's not a known auth error
      setError(err.message || 'Error al guardar el usuario.');
      
      // Only call handleFirestoreError for actual Firestore permission/network issues
      if (err.code === 'permission-denied' || (err.message && err.message.includes('permission-denied')) || (err.message && err.message.includes('Missing or insufficient permissions'))) {
        handleFirestoreError(err, editingUser ? OperationType.UPDATE : OperationType.CREATE, editingUser ? `users/${editingUser.id}` : 'users');
      }
    }
  };

  const handleEditClick = (user: User) => {
    setEditingUser(user);
    setName(user.name);
    setEmail(user.email);
    setRole(user.role);
    setCompanyId(user.companyId || '');
    setBranchId(user.branchId || '');
    setRequiresPasswordChange(user.requiresPasswordChange ?? false);
    setPassword(''); // Don't populate password for editing
    setShowModal(true);
  };

  const handleSendResetEmail = async (email: string) => {
    try {
      await resetPassword(email);
      showNotification('Correo de restablecimiento enviado a ' + email);
    } catch (err: any) {
      console.error(err);
      showNotification('Error al enviar el correo: ' + err.message);
    }
  };

  const handleToggleActive = async (uid: string, currentStatus: boolean) => {
    try {
      await updateDoc(doc(db, 'users', uid), {
        isActive: !currentStatus
      });
      fetchUsers();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleDeleteUser = async () => {
    if (!userToDelete) return;
    try {
      await deleteDoc(doc(db, 'users', userToDelete.id));
      showNotification('Usuario eliminado exitosamente');
      fetchUsers();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${userToDelete.id}`);
    } finally {
      setUserToDelete(null);
    }
  };

  const resetForm = () => {
    setEditingUser(null);
    setName('');
    setEmail('');
    setPassword('');
    setRole('cashier');
    setCompanyId('');
    setBranchId('');
    setRequiresPasswordChange(true);
  };

  const getCompanyName = (id: string) => {
    return companies.find(c => c.id === id)?.name || id;
  };

  const getBranchName = (id: string) => {
    return branches.find(b => b.id === id)?.name || id;
  };

  if (loading) return <div className="p-8">Cargando usuarios...</div>;

  return (
    <div className="p-4 lg:p-8 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-2xl lg:text-3xl font-headline font-bold text-on-surface">Usuarios</h1>
          <p className="text-sm lg:text-base text-on-surface-variant mt-1">
            Gestiona los accesos y roles del sistema.
          </p>
        </div>
        <button
          onClick={() => {
            resetForm();
            setShowModal(true);
          }}
          className="w-full sm:w-auto flex items-center justify-center gap-2 bg-primary text-on-primary px-5 py-2.5 rounded-xl font-medium hover:bg-primary/90 transition-colors shadow-sm"
        >
          <Plus size={20} />
          Nuevo Usuario
        </button>
      </div>

      <div className="bg-surface-container-low rounded-3xl border border-outline-variant overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="border-b border-outline-variant bg-surface-container-lowest">
                <th className="p-4 font-medium text-on-surface-variant">Nombre</th>
                <th className="p-4 font-medium text-on-surface-variant">Usuario</th>
                <th className="p-4 font-medium text-on-surface-variant">Rol</th>
                <th className="p-4 font-medium text-on-surface-variant">Empresa</th>
                <th className="p-4 font-medium text-on-surface-variant">Estado</th>
                <th className="p-4 font-medium text-on-surface-variant text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-outline-variant/50 hover:bg-surface-container-lowest/50 transition-colors">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold">
                        {u.name.charAt(0).toUpperCase()}
                      </div>
                      <span className="font-medium text-on-surface">{u.name}</span>
                    </div>
                  </td>
                  <td className="p-4 text-on-surface-variant">{u.username || u.email}</td>
                  <td className="p-4">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${
                      u.role === 'master' ? 'bg-purple-100 text-purple-800' :
                      u.role === 'owner' ? 'bg-blue-100 text-blue-800' :
                      u.role === 'admin' ? 'bg-green-100 text-green-800' :
                      'bg-gray-100 text-gray-800'
                    }`}>
                      {u.role === 'master' && <Shield size={14} />}
                      {u.role === 'owner' && <Building size={14} />}
                      {(u.role === 'admin' || u.role === 'cashier') && <UserIcon size={14} />}
                      {translateRole(u.role)}
                    </span>
                  </td>
                  <td className="p-4 text-sm text-on-surface-variant">
                    {u.companyId ? (
                      <div>
                        <div className="font-medium text-on-surface">{getCompanyName(u.companyId)}</div>
                        {u.branchId && (
                          <div className="flex items-center gap-1 text-xs opacity-70">
                            <MapPin size={10} />
                            {getBranchName(u.branchId)}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="italic opacity-50">N/A</span>
                    )}
                  </td>
                  <td className="p-4">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      u.isActive !== false ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                    }`}>
                      {u.isActive !== false ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="p-4 text-right">
                    {currentUser?.id !== u.id && (
                      <div className="flex justify-end gap-2">
                        {currentUser?.role === 'master' && (
                          <button
                            onClick={() => handleSendResetEmail(u.email)}
                            className="p-2 text-blue-600 hover:bg-blue-100 rounded-lg transition-colors"
                            title="Enviar correo de restablecimiento de contraseña"
                          >
                            <Key size={18} />
                          </button>
                        )}
                        <button
                          onClick={() => handleEditClick(u)}
                          className="p-2 text-primary hover:bg-primary-container/50 rounded-lg transition-colors"
                          title="Editar"
                        >
                          <Edit2 size={18} />
                        </button>
                        <button
                          onClick={() => handleToggleActive(u.id, u.isActive !== false)}
                          className={`p-2 rounded-lg transition-colors ${
                            u.isActive !== false 
                              ? 'text-amber-600 hover:bg-amber-100' 
                              : 'text-green-600 hover:bg-green-100'
                          }`}
                          title={u.isActive !== false ? "Desactivar usuario" : "Activar usuario"}
                        >
                          {u.isActive !== false ? <PowerOff size={18} /> : <Power size={18} />}
                        </button>
                        {(currentUser?.role === 'master' || (currentUser?.role === 'owner' && (u.role === 'admin' || u.role === 'cashier'))) && (
                          <button
                            onClick={() => setUserToDelete(u)}
                            className="p-2 text-error hover:bg-error-container/20 rounded-lg transition-colors"
                            title="Eliminar usuario definitivamente"
                          >
                            <Trash2 size={18} />
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-on-surface-variant">
                    No hay usuarios registrados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          resetForm();
        }}
        title={editingUser ? 'Editar Usuario' : 'Crear Usuario'}
        maxWidth="max-w-md"
      >
        {error && (
          <div className="mb-4 p-3 bg-error-container/20 text-error rounded-xl text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleCreateOrUpdateUser} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Nombre</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none disabled:opacity-50 disabled:bg-surface-container-low"
              required
              disabled={!!editingUser} // Can't change email after creation in this MVP
            />
          </div>
          {!editingUser && (
            <div>
              <label className="block text-sm font-medium mb-1">Contraseña temporal</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                required
                minLength={6}
              />
            </div>
          )}
          <div>
            <label className="block text-sm font-medium mb-1">Rol</label>
            <select
              value={role}
              onChange={(e) => {
                const newRole = e.target.value as Role;
                setRole(newRole);
                if (newRole === 'owner' || newRole === 'master') {
                  setBranchId('');
                }
              }}
              className="w-full px-3 py-2 border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
            >
              {currentUser?.role === 'master' && <option value="master">Master</option>}
              {currentUser?.role === 'master' && <option value="owner">Dueño</option>}
              <option value="admin">Administrador</option>
              <option value="cashier">Cajero</option>
            </select>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Empresa</label>
              {currentUser?.role === 'master' ? (
                <select
                  value={companyId}
                  onChange={(e) => setCompanyId(e.target.value)}
                  className="w-full px-3 py-2 border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none"
                  required={role !== 'master'}
                >
                  <option value="">Seleccionar...</option>
                  {companies.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={getCompanyName(currentUser?.companyId || '')}
                  disabled
                  className="w-full px-3 py-2 border border-outline rounded-xl bg-surface-container-low text-on-surface-variant outline-none"
                />
              )}
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Sucursal</label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full px-3 py-2 border border-outline rounded-xl focus:ring-2 focus:ring-primary outline-none disabled:opacity-50"
                disabled={loadingBranches || branches.length === 0 || role === 'owner' || role === 'master'}
                required={role !== 'master' && role !== 'owner'}
              >
                <option value="">{role === 'owner' || role === 'master' ? 'N/A (Acceso Global)' : 'Seleccionar sucursal...'}</option>
                {(role !== 'owner' && role !== 'master') && branches.map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
              {branches.length === 0 && !loadingBranches && role !== 'owner' && role !== 'master' && (
                <p className="text-[10px] text-error mt-1">No hay sucursales activas para esta empresa.</p>
              )}
            </div>
          </div>

          {currentUser?.role === 'master' && (
            <div className="flex items-center gap-3 mt-4 p-3 bg-surface-container-lowest border border-outline-variant rounded-xl">
              <input
                type="checkbox"
                id="requiresPasswordChange"
                checked={requiresPasswordChange}
                onChange={(e) => setRequiresPasswordChange(e.target.checked)}
                className="w-5 h-5 text-primary rounded border-outline focus:ring-primary"
              />
              <label htmlFor="requiresPasswordChange" className="text-sm font-medium text-on-surface">
                Requerir cambio de contraseña al iniciar sesión
              </label>
            </div>
          )}

          <div className="flex justify-end gap-3 mt-8">
            <button
              type="button"
              onClick={() => {
                setShowModal(false);
                resetForm();
              }}
              className="px-4 py-2 text-on-surface-variant hover:bg-surface-container-low rounded-xl font-medium transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors"
            >
              {editingUser ? 'Guardar Cambios' : 'Crear Usuario'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={userToDelete !== null}
        onClose={() => setUserToDelete(null)}
        title="Eliminar Usuario"
        maxWidth="max-w-md"
      >
        <div className="text-center">
          <div className="w-16 h-16 bg-error-container text-error rounded-full flex items-center justify-center mx-auto mb-4">
            <Trash2 size={32} />
          </div>
          <p className="text-lg mb-2">
            ¿Estás seguro que deseas eliminar a <strong>{userToDelete?.name}</strong>?
          </p>
          <p className="text-sm text-on-surface-variant mb-6">
            Esta acción revocará inmediatamente todos sus permisos en el sistema. Nota: por seguridad de Firebase, su cuenta de correo quedará "oculta" en autenticación y debe borrarse desde la Consola de Firebase si deseas reutilizar el correo.
          </p>
          <div className="flex justify-end gap-3">
            <button
              onClick={() => setUserToDelete(null)}
              className="px-4 py-2 hover:bg-surface-container-highest rounded-xl transition-colors font-medium"
            >
              Cancelar
            </button>
            <button
              onClick={handleDeleteUser}
              className="px-4 py-2 bg-error text-on-error rounded-xl hover:bg-error/90 transition-colors font-bold"
            >
              Eliminar Definitivamente
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
