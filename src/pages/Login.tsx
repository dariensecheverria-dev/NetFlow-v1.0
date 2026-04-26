import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

export const Login: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [resetInput, setResetInput] = useState('');
  
  const { loginWithUsername, loginWithGoogle, resetPassword } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    try {
      await loginWithUsername(username, password);
      navigate('/');
    } catch (err: any) {
      console.error(err);
      if (err.code === 'auth/network-request-failed' || (err.message && err.message.includes('auth/network-request-failed'))) {
        setError('Error de conexión. Intenta nuevamente.');
      } else {
        setError(err.message || 'Usuario o contraseña incorrecto');
      }
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    try {
      await loginWithGoogle();
      navigate('/');
    } catch (err: any) {
      console.error(err);
      setError('Error al iniciar sesión con Google');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    
    try {
      await resetPassword(resetInput);
      setSuccess('Se ha enviado un correo para restablecer tu contraseña.');
      setIsResetting(false);
      setResetInput('');
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Error al restablecer la contraseña');
    }
  };

  return (
    <div className="min-h-screen bg-surface-container-lowest flex items-center justify-center p-4 relative">
      {error && (
        <div className="absolute top-6 right-6 bg-error text-on-error px-6 py-4 rounded-xl shadow-lg flex items-center gap-3 animate-in fade-in slide-in-from-top-4 z-50">
          <AlertCircle size={20} />
          <p className="font-medium">{error}</p>
        </div>
      )}
      {success && (
        <div className="absolute top-6 right-6 bg-green-600 text-white px-6 py-4 rounded-xl shadow-lg flex items-center gap-3 animate-in fade-in slide-in-from-top-4 z-50">
          <CheckCircle2 size={20} />
          <p className="font-medium">{success}</p>
        </div>
      )}

      <div className="max-w-md w-full">
        <div className="text-center mb-8 flex flex-col items-center">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center shadow-lg transform -rotate-3 group-hover:rotate-0 transition-transform">
              <span className="text-on-primary font-black text-2xl">NF</span>
            </div>
            <h1 className="text-4xl font-headline font-black text-on-surface tracking-tight">Net<span className="text-primary">Flow</span></h1>
          </div>
          <p className="text-[10px] text-on-surface-variant font-bold tracking-[0.3em] uppercase opacity-60">by net-ce</p>
        </div>

        <div className="bg-surface-container-low p-8 rounded-3xl border border-outline-variant shadow-sm relative overflow-hidden">
          {!isResetting ? (
            <>
              <h2 className="text-2xl font-headline font-semibold mb-6 text-on-surface text-center">
                Iniciar Sesión
              </h2>

              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label className="block text-sm font-medium text-on-surface mb-2">Usuario o Correo</label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary focus:border-primary outline-none transition-all placeholder:text-on-surface-variant/50"
                    placeholder="Tu usuario"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-on-surface mb-2">Contraseña</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary focus:border-primary outline-none transition-all placeholder:text-on-surface-variant/50"
                    placeholder="••••••••"
                    required
                  />
                </div>
                
                <div className="flex justify-end">
                  <button 
                    type="button" 
                    onClick={() => setIsResetting(true)}
                    className="text-sm text-primary font-medium hover:underline"
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                </div>
                
                <button
                  type="submit"
                  className="w-full py-3.5 bg-primary text-on-primary rounded-xl font-bold text-lg hover:bg-primary/90 transition-colors shadow-sm"
                >
                  Ingresar
                </button>
              </form>
            </>
          ) : (
            <>
              <h2 className="text-2xl font-headline font-semibold mb-2 text-on-surface text-center">
                Recuperar Contraseña
              </h2>
              <p className="text-center text-on-surface-variant mb-6 text-sm">
                Ingresa tu usuario o correo electrónico y te enviaremos un enlace para restablecer tu contraseña.
              </p>

              <form onSubmit={handleResetPassword} className="space-y-5">
                <div>
                  <label className="block text-sm font-medium text-on-surface mb-2">Usuario o Correo</label>
                  <input
                    type="text"
                    value={resetInput}
                    onChange={(e) => setResetInput(e.target.value)}
                    className="w-full px-4 py-3 bg-surface-container-lowest border border-outline rounded-xl focus:ring-2 focus:ring-primary focus:border-primary outline-none transition-all"
                    placeholder="Tu usuario o correo"
                    required
                  />
                </div>
                
                <button
                  type="submit"
                  className="w-full py-3.5 bg-primary text-on-primary rounded-xl font-bold text-lg hover:bg-primary/90 transition-colors shadow-sm"
                >
                  Enviar Enlace
                </button>
                
                <button
                  type="button"
                  onClick={() => setIsResetting(false)}
                  className="w-full py-3.5 bg-surface-container-lowest text-on-surface border border-outline rounded-xl font-bold text-lg hover:bg-surface-container-low transition-colors shadow-sm"
                >
                  Volver al Login
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
