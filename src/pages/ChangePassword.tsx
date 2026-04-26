import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { auth, db } from '../firebase';
import { updatePassword, signOut } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import { AlertCircle } from 'lucide-react';

export const ChangePassword: React.FC = () => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  
  const { user } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!currentPassword) {
      setError('Debes ingresar tu contraseña actual');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Las contraseñas no coinciden');
      return;
    }

    if (newPassword.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres');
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
      
      // Do not await updateDoc so it doesn't hang if Firestore connection is slow
      updateDoc(doc(db, 'users', user.id), {
        requiresPasswordChange: false
      }).catch(console.error);

      // Force update user context local state to prevent flicker
      user.requiresPasswordChange = false;

      navigate('/');
    } catch (err: any) {
      console.error(err);
      if (err.code === 'auth/requires-recent-login') {
        setError('Por seguridad, tu sesión ha expirado para esta operación. Por favor, cierra sesión y vuelve a entrar para cambiar tu contraseña.');
      } else if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        setError('La contraseña actual es incorrecta.');
      } else {
        setError(err.message || 'Error al cambiar la contraseña.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface-container-lowest flex items-center justify-center p-4">
      <div className="max-w-md w-full">
        <div className="bg-surface-container-low p-8 rounded-3xl border border-outline-variant shadow-sm">
          <h2 className="text-2xl font-headline font-semibold mb-2 text-on-surface text-center">
            Cambio de Contraseña
          </h2>
          <p className="text-on-surface-variant text-center mb-6 text-sm">
            Por seguridad, debes cambiar tu contraseña temporal antes de continuar.
          </p>
          
          {error && (
            <div className="mb-6 p-4 bg-error-container/20 border border-error-container rounded-xl flex items-start gap-3 text-error">
              <AlertCircle size={20} className="shrink-0 mt-0.5" />
              <p className="text-sm font-medium">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-on-surface mb-2">Contraseña Actual (Temporal)</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary focus:border-primary outline-none transition-all"
                placeholder="••••••••"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-on-surface mb-2">Nueva Contraseña</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary focus:border-primary outline-none transition-all"
                placeholder="••••••••"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-on-surface mb-2">Confirmar Contraseña</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary focus:border-primary outline-none transition-all"
                placeholder="••••••••"
                required
              />
            </div>
            
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 bg-primary text-on-primary rounded-xl font-bold text-lg hover:bg-primary/90 transition-colors shadow-sm disabled:opacity-50"
            >
              {loading ? 'Actualizando...' : 'Actualizar Contraseña'}
            </button>

            <button
              type="button"
              onClick={() => navigate('/')}
              className="w-full py-2.5 bg-surface-container-low text-on-surface rounded-xl font-medium hover:bg-surface-container transition-colors"
            >
              Volver al inicio
            </button>

            <div className="pt-4 border-t border-outline-variant mt-4">
              <button
                type="button"
                onClick={async () => {
                  await signOut(auth);
                  navigate('/login');
                }}
                className="w-full py-2 text-error hover:bg-error-container/20 rounded-xl font-medium transition-colors"
              >
                Cerrar sesión
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
