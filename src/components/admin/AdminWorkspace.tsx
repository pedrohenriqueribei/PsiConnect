import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ShieldCheck,
  Users,
  Building2,
  MessageSquare,
  Settings,
  RefreshCw,
  LogOut,
  ExternalLink,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  User,
  Appointment,
  PatientTestimonial,
  isProfessionalRole,
} from '../../types';
import {
  AdminAccount,
  AdminAuditLog,
  AdminSection,
  DEFAULT_PLATFORM_CONFIG,
  PlatformConfig,
} from '../../types/admin';
import { ContactInquiry } from '../../types/contact';
import { ClinicUnit } from '../../types/clinicUnit';
import { adminService } from '../../services/adminService';
import { storage } from '../../services/storage';
import { BrandLogo } from '../BrandLogo';
import { ThemeToggle } from '../ThemeToggle';
import { AdminOverviewSection } from './AdminOverviewSection';
import { AdminVerificationsSection } from './AdminVerificationsSection';
import { AdminUsersDirectorySection } from './AdminUsersDirectorySection';
import { AdminUnitsModerationSection } from './AdminUnitsModerationSection';
import { AdminSupportSection } from './AdminSupportSection';
import { AdminSettingsSection } from './AdminSettingsSection';

interface AdminWorkspaceProps {
  activeSection: AdminSection;
  onNavigateSection: (section: AdminSection) => void;
  onExitToPublic: () => void;
}

const SECTION_META: Record<AdminSection, { label: string; subtitle: string }> = {
  overview: {
    label: 'Visão Geral',
    subtitle: 'Indicadores operacionais, pendências prioritárias e registros de auditoria.',
  },
  verifications: {
    label: 'Homologação Profissional',
    subtitle: 'Conferência de registros CRP/credenciais e controle de publicação no catálogo.',
  },
  users: {
    label: 'Diretório de Usuários',
    subtitle: 'Gestão de pacientes e profissionais da produção (contas admin excluídas).',
  },
  units_moderation: {
    label: 'Unidades & Moderação',
    subtitle: 'Supervisão de unidades clínicas cadastradas e moderação de avaliações públicas.',
  },
  support: {
    label: 'Suporte & Fale Conosco',
    subtitle: 'Triagem e acompanhamento de chamados enviados pela plataforma.',
  },
  settings: {
    label: 'Configurações & Acesso',
    subtitle: 'Parâmetros globais da plataforma, administradores autorizados e auditoria.',
  },
};

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({
  activeSection,
  onNavigateSection,
  onExitToPublic,
}) => {
  const { user, logout } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [productionUsers, setProductionUsers] = useState<User[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>(() =>
    storage.getAppointments()
  );
  const [clinicUnits, setClinicUnits] = useState<ClinicUnit[]>([]);
  const [testimonials, setTestimonials] = useState<PatientTestimonial[]>([]);
  const [inquiries, setInquiries] = useState<ContactInquiry[]>([]);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [
        usersRes,
        unitsRes,
        testimonialsRes,
        inquiriesRes,
        configRes,
        adminsRes,
        logsRes,
      ] = await Promise.all([
        adminService.fetchProductionUsers(),
        adminService.fetchClinicUnits(),
        adminService.fetchTestimonials(),
        adminService.fetchContactInquiries(),
        adminService.fetchPlatformConfig(),
        adminService.fetchAdmins(),
        adminService.fetchAuditLogs(),
      ]);

      setProductionUsers(usersRes);
      setClinicUnits(unitsRes);
      setTestimonials(testimonialsRes);
      setInquiries(inquiriesRes);
      setPlatformConfig(configRes);
      setAdmins(adminsRes);
      setAuditLogs(logsRes);
      setAppointments(storage.getAppointments());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    const unsub = storage.subscribe(() => {
      setAppointments(storage.getAppointments());
    });
    return () => unsub();
  }, [refreshAll]);

  if (!user) return null;

  const pendingCount = productionUsers.filter(
    u => !isProfessionalRole(u.role) && u.verificationStatus === 'pending'
  ).length;
  const openSupportCount = inquiries.filter(
    i => i.status === 'pending' || i.status === 'in_progress'
  ).length;

  const navItems: {
    id: AdminSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    counter?: number;
  }[] = [
    { id: 'overview', label: 'Visão Geral', icon: LayoutDashboard },
    { id: 'verifications', label: 'Homologação', icon: ShieldCheck, counter: pendingCount },
    { id: 'users', label: 'Usuários', icon: Users },
    { id: 'units_moderation', label: 'Unidades & Moderação', icon: Building2 },
    { id: 'support', label: 'Suporte & Chamados', icon: MessageSquare, counter: openSupportCount },
    { id: 'settings', label: 'Configurações & Acesso', icon: Settings },
  ];

  const meta = SECTION_META[activeSection];

  const renderSidebarContent = (onAfterSelect?: () => void) => (
    <div className="flex flex-col h-full">
      {/* Brand Block */}
      <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <BrandLogo size="sm" showText={true} subtitle={false} animated={false} />
        </div>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Admin
        </span>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Navegação administrativa">
        <p className="px-3 pt-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          Gestão da Plataforma
        </p>
        {navItems.map(item => {
          const IconComp = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigateSection(item.id);
                onAfterSelect?.();
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 dark:bg-sky-600 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <IconComp className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.counter === 'number' && item.counter > 0 && (
                <span
                  className={`tabular-nums font-mono text-[11px] ${
                    active ? 'text-white/90' : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {item.counter}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Isolated Admin Session Card */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
        <div className="space-y-0.5">
          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
            {user.name}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {user.email}
          </p>
          <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 pt-0.5">
            Administrador da Plataforma
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir Site Público</span>
          </a>
          <button
            type="button"
            onClick={async () => {
              await logout();
              onExitToPublic();
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold text-rose-700 dark:text-rose-400 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Encerrar Sessão</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Fixed Desktop Sidebar (256px) */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Fechar menu administrativo"
              className="absolute top-4 right-3 p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {renderSidebarContent(() => setMobileNavOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Abrir navegação administrativa"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span>Administração</span>
                <span>/</span>
                <span className="font-semibold text-slate-900 dark:text-white truncate">
                  {meta.label}
                </span>
              </div>
              <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
            <ThemeToggle />
          </div>
        </header>

        {/* Active Section Body */}
        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {loading && productionUsers.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Carregando ambiente administrativo...
            </div>
          ) : activeSection === 'overview' ? (
            <AdminOverviewSection
              productionUsers={productionUsers}
              appointments={appointments}
              clinicUnits={clinicUnits}
              inquiries={inquiries}
              auditLogs={auditLogs}
              onNavigateSection={onNavigateSection}
            />
          ) : activeSection === 'verifications' ? (
            <AdminVerificationsSection
              adminUid={user.id}
              adminEmail={user.email}
              productionUsers={productionUsers}
              onRefresh={refreshAll}
            />
          ) : activeSection === 'users' ? (
            <AdminUsersDirectorySection
              adminUid={user.id}
              adminEmail={user.email}
              productionUsers={productionUsers}
              onRefresh={refreshAll}
            />
          ) : activeSection === 'units_moderation' ? (
            <AdminUnitsModerationSection
              adminUid={user.id}
              adminEmail={user.email}
              clinicUnits={clinicUnits}
              testimonials={testimonials}
              onRefresh={refreshAll}
            />
          ) : activeSection === 'support' ? (
            <AdminSupportSection
              adminUid={user.id}
              adminEmail={user.email}
              inquiries={inquiries}
              onRefresh={refreshAll}
            />
          ) : (
            <AdminSettingsSection
              adminUid={user.id}
              adminEmail={user.email}
              config={platformConfig}
              admins={admins}
              auditLogs={auditLogs}
              onRefresh={refreshAll}
            />
          )}
        </main>
      </div>
    </div>
  );
};
