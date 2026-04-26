import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAppContext } from '../context/AppContext';
import { AlertTriangle, Lock, Clock, CreditCard, WifiOff, LogOut } from 'lucide-react';

export const SubscriptionGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const { currentCompany, loadingCompany, companyError } = useAppContext();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/login');
    } catch (error) {
      console.error("Error logging out:", error);
      window.location.href = '/login';
    }
  };

  // El Super Admin (master) siempre tiene acceso, sin importar el estado de la empresa
  if (user?.role === 'master') {
    return <>{children}</>;
  }

  // Si no hay empresa cargada aún, mostramos un loader o esperamos
  if (loadingCompany) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-surface-container-lowest gap-4">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary border-t-transparent"></div>
        <p className="text-on-surface-variant font-medium animate-pulse">Conectando de forma segura...</p>
      </div>
    );
  }

  // Si la empresa no existe (ej. fue eliminada) o falló la conexión
  if (companyError || (!currentCompany && !loadingCompany)) {
    const isNotFound = companyError === 'not-found' || companyError === 'no-company-id';
    
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-container-lowest p-4">
        <div className="max-w-md w-full bg-surface-container-low p-8 rounded-3xl border border-outline-variant text-center shadow-lg">
          <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 ${isNotFound ? 'bg-error-container text-on-error-container' : 'bg-secondary-container text-on-secondary-container'}`}>
            {isNotFound ? <AlertTriangle size={32} /> : <WifiOff size={32} />}
          </div>
          <h1 className="text-2xl font-headline font-bold text-on-surface mb-4">
            {isNotFound ? 'Empresa no encontrada' : 'Problema de Conexión'}
          </h1>
          <p className="text-on-surface-variant mb-4">
            {isNotFound 
              ? 'La empresa asociada a tu cuenta no existe o fue eliminada del sistema.' 
              : 'No pudimos cargar los datos de tu empresa. Esto suele ocurrir por una interrupción en tu conexión a internet.'}
          </p>
          
          {!isNotFound && (
            <p className="text-sm text-primary font-medium mb-8 bg-primary-container/30 p-3 rounded-xl">
              No te preocupes, tus datos están completamente a salvo en la nube.
            </p>
          )}

          {companyError && !isNotFound && (
            <div className="mb-6 p-4 bg-error-container/20 border border-error-container rounded-xl text-left">
              <p className="text-sm font-bold text-error mb-1">Detalle del Error:</p>
              <p className="font-mono text-xs text-on-surface-variant break-words">{companyError}</p>
            </div>
          )}

          <div className="space-y-3">
            {!isNotFound && (
              <button 
                onClick={() => window.location.reload()}
                className="w-full py-3 px-4 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors"
              >
                Reintentar Conexión
              </button>
            )}
            <button 
              onClick={handleLogout}
              className={`w-full py-3 px-4 border border-outline text-on-surface rounded-xl font-medium hover:bg-surface-container transition-colors flex items-center justify-center gap-2 ${isNotFound ? 'bg-primary text-on-primary border-none hover:bg-primary/90' : ''}`}
            >
              <LogOut size={18} />
              Cerrar Sesión y Volver
            </button>
          </div>
        </div>
      </div>
    );
  }

  const now = new Date();
  const createdAt = new Date(currentCompany.createdAt);
  const trialEndDate = new Date(createdAt.getTime() + 7 * 24 * 60 * 60 * 1000); // +7 días
  
  const isInactive = currentCompany.subscriptionStatus === 'inactive';
  const isOverdue = currentCompany.paymentStatus === 'overdue';
  const isTrialExpired = currentCompany.subscriptionStatus === 'trial' && now > trialEndDate;
  const isPlanExpired = currentCompany.subscriptionStatus === 'active' && currentCompany.expirationDate && now > new Date(currentCompany.expirationDate);

  const isBlocked = isInactive || isOverdue || isTrialExpired || isPlanExpired;

  if (isBlocked) {
    // Vista para Cajeros (Mensaje genérico y profesional)
    if (user?.role === 'cashier') {
      return (
        <div className="min-h-screen flex items-center justify-center bg-surface-container-lowest p-4">
          <div className="max-w-md w-full bg-surface-container-low p-8 rounded-3xl border border-outline-variant text-center shadow-lg">
            <div className="w-16 h-16 bg-secondary-container text-on-secondary-container rounded-full flex items-center justify-center mx-auto mb-6">
              <Lock size={32} />
            </div>
            <h1 className="text-2xl font-headline font-bold text-on-surface mb-4">Sistema Temporalmente Inactivo</h1>
            <p className="text-on-surface-variant mb-8">
              El acceso al Punto de Venta ha sido pausado. Por favor, contacta al administrador o dueño de tu tienda para restaurar el servicio.
            </p>
          </div>
        </div>
      );
    }

    // Vista para Dueños y Administradores (Mensaje específico)
    let title = 'Acceso Restringido';
    let message = 'Tu cuenta ha sido suspendida.';
    let icon = <Lock size={32} />;
    let colorClass = 'bg-error-container text-on-error-container';

    if (isInactive) {
      title = 'Cuenta Suspendida';
      message = 'El acceso a esta cuenta ha sido restringido administrativamente. Contacta a soporte técnico para más información.';
      icon = <AlertTriangle size={32} />;
    } else if (isOverdue) {
      title = 'Pago Pendiente';
      message = 'Tu servicio ha sido pausado por un pago atrasado. Por favor, regulariza tu situación para continuar vendiendo y no perder acceso a tus datos.';
      icon = <CreditCard size={32} />;
      colorClass = 'bg-yellow-100 text-yellow-800';
    } else if (isTrialExpired) {
      title = 'Prueba Finalizada';
      message = 'Esperamos que hayas disfrutado tus 7 días de prueba. Para seguir usando el sistema y mantener tu inventario, actualiza a un plan de pago.';
      icon = <Clock size={32} />;
      colorClass = 'bg-blue-100 text-blue-800';
    } else if (isPlanExpired) {
      title = 'Plan Expirado';
      message = 'Tu plan de suscripción ha llegado a su fecha de vencimiento. Renueva tu plan para continuar operando sin interrupciones.';
      icon = <Clock size={32} />;
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-container-lowest p-4">
        <div className="max-w-md w-full bg-surface-container-low p-8 rounded-3xl border border-outline-variant text-center shadow-xl">
          <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 ${colorClass}`}>
            {icon}
          </div>
          <h1 className="text-2xl font-headline font-bold text-on-surface mb-4">{title}</h1>
          <p className="text-on-surface-variant mb-8 leading-relaxed">
            {message}
          </p>
          <div className="space-y-3">
            <button 
              onClick={() => window.open('mailto:soporte@tuempresa.com', '_blank')}
              className="w-full py-3 px-4 bg-primary text-on-primary rounded-xl font-medium hover:bg-primary/90 transition-colors"
            >
              Contactar a Soporte
            </button>
            <button 
              onClick={() => {
                // Aquí podríamos agregar lógica para cerrar sesión si lo desean
                window.location.href = '/login';
              }}
              className="w-full py-3 px-4 border border-outline text-on-surface rounded-xl font-medium hover:bg-surface-container transition-colors"
            >
              Volver al Inicio
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Si todo está bien, renderizamos la aplicación normal
  return <>{children}</>;
};
