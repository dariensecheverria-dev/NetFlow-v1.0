import React, { useState, useEffect } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { Company } from '../types';
import { Building, Users, Activity } from 'lucide-react';

export const MasterDashboard: React.FC = () => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onSnapshot(collection(db, 'companies'), (snapshot) => {
      const companiesData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Company[];
      setCompanies(companiesData);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  if (loading) {
    return <div className="flex justify-center p-8"><div className="animate-spin rounded-full h-8 w-8 border-4 border-primary border-t-transparent"></div></div>;
  }

  const activeCompanies = companies.filter(c => c.subscriptionStatus === 'active').length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-surface-container-low p-6 rounded-3xl border border-outline-variant shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center">
            <Building size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-on-surface-variant">Total Empresas</p>
            <p className="text-2xl font-bold text-on-surface">{companies.length}</p>
          </div>
        </div>
        
        <div className="bg-surface-container-low p-6 rounded-3xl border border-outline-variant shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-tertiary-container text-on-tertiary-container flex items-center justify-center">
            <Activity size={24} />
          </div>
          <div>
            <p className="text-sm font-medium text-on-surface-variant">Empresas Activas</p>
            <p className="text-2xl font-bold text-on-surface">{activeCompanies}</p>
          </div>
        </div>
      </div>

      <div className="bg-surface-container-low rounded-3xl border border-outline-variant shadow-sm overflow-hidden">
        <div className="p-6 border-b border-outline-variant flex justify-between items-center">
          <h3 className="text-lg font-headline font-semibold text-on-surface">Empresas Recientes</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-lowest border-b border-outline-variant">
                <th className="p-4 text-sm font-semibold text-on-surface-variant">Nombre</th>
                <th className="p-4 text-sm font-semibold text-on-surface-variant">Estado</th>
                <th className="p-4 text-sm font-semibold text-on-surface-variant">Fecha de Creación</th>
              </tr>
            </thead>
            <tbody>
              {companies.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-8 text-center text-on-surface-variant">
                    No hay empresas registradas
                  </td>
                </tr>
              ) : (
                companies.map((company) => (
                  <tr key={company.id} className="border-b border-outline-variant last:border-0 hover:bg-surface-container-lowest/50 transition-colors">
                    <td className="p-4 font-medium text-on-surface">{company.name}</td>
                    <td className="p-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize
                        ${company.subscriptionStatus === 'active' ? 'bg-green-100 text-green-800' : 
                          company.subscriptionStatus === 'trial' ? 'bg-blue-100 text-blue-800' : 
                          'bg-red-100 text-red-800'}`}>
                        {company.subscriptionStatus === 'active' ? 'Activa' : 
                         company.subscriptionStatus === 'trial' ? 'Prueba' : 'Inactiva'}
                      </span>
                    </td>
                    <td className="p-4 text-on-surface-variant">
                      {new Date(company.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
