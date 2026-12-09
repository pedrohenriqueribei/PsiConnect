import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { AdminSection } from '../../types/admin';
import { AdminLoginView } from './AdminLoginView';
import { AdminWorkspace } from './AdminWorkspace';

interface AdminPortalProps {
  activeSection: AdminSection;
  onNavigateSection: (section: AdminSection) => void;
  onExitToProduction: () => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  activeSection,
  onNavigateSection,
  onExitToProduction,
}) => {
  const { user, isAdmin, authReady } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 flex items-center justify-center text-xs">
        Verificando credenciais administrativas...
      </div>
    );
  }

  if (!user || !isAdmin) {
    return <AdminLoginView onExitToProduction={onExitToProduction} />;
  }

  return (
    <AdminWorkspace
      activeSection={activeSection}
      onNavigateSection={onNavigateSection}
      onExitToPublic={onExitToProduction}
    />
  );
};
