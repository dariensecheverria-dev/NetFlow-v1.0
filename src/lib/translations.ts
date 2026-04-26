import { Role } from '../types';

export const translateRole = (role: Role | string | undefined): string => {
  if (!role) return 'Desconocido';
  
  const roles: Record<string, string> = {
    'master': 'Súper Administrador',
    'owner': 'Dueño',
    'admin': 'Administrador',
    'cashier': 'Cajero'
  };

  return roles[role.toLowerCase()] || role;
};
