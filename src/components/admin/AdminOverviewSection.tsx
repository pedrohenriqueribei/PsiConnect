import React from 'react';
import {
  ArrowRight,
  Clock,
  CheckCircle2,
  Users,
  Calendar,
  Building2,
  MessageSquare,
} from 'lucide-react';
import {
  User,
  Appointment,
  isProfessionalRole,
  PROFESSIONAL_TYPES_CONFIG,
  ProfessionalType,
} from '../../types';
import { AdminAuditLog, AdminSection } from '../../types/admin';
import { ContactInquiry, getContactSubjectLabel } from '../../types/contact';
import { ClinicUnit } from '../../types/clinicUnit';

interface AdminOverviewSectionProps {
  productionUsers: User[];
  appointments: Appointment[];
  clinicUnits: ClinicUnit[];
  inquiries: ContactInquiry[];
  auditLogs: AdminAuditLog[];
  onNavigateSection: (section: AdminSection) => void;
  onOpenInquiry?: (inquiryId: string) => void;
  onOpenContactChannels?: () => void;
}

const AUDIT_ACTION_LABELS: Record<AdminAuditLog['action'], string> = {
  approve_professional: 'Homologação aprovada',
  reject_professional: 'Solicitação recusada',
  revoke_professional: 'Publicação revogada',
  update_platform_config: 'Configuração atualizada',
  update_contact_inquiry: 'Chamado atualizado',
  delete_contact_inquiry: 'Chamado removido',
  create_contact_channel: 'Canal de contato adicionado',
  update_contact_channel: 'Canal de contato atualizado',
  delete_contact_channel: 'Canal de contato excluído',
  restore_contact_channels: 'Canais de contato restaurados',
  delete_clinic_unit: 'Unidade removida',
  delete_testimonial: 'Avaliação moderada',
  grant_admin: 'Admin autorizado',
  revoke_admin: 'Admin revogado',
  reset_user_password: 'Redefinição de senha enviada',
  request_user_password_change: 'Alteração de senha obrigatória ativada',
  set_temporary_password: 'Senha temporária definida pelo admin',
};

const INQUIRY_STATUS_LABELS: Record<ContactInquiry['status'], { label: string; color: string }> = {
  pending: { label: 'Pendente', color: 'text-amber-700 dark:text-amber-400' },
  in_progress: { label: 'Em andamento', color: 'text-sky-700 dark:text-sky-400' },
  reviewed: { label: 'Analisado', color: 'text-indigo-700 dark:text-indigo-400' },
  resolved: { label: 'Resolvido', color: 'text-emerald-700 dark:text-emerald-400' },
};

export const AdminOverviewSection: React.FC<AdminOverviewSectionProps> = ({
  productionUsers,
  appointments,
  clinicUnits,
  inquiries,
  auditLogs,
  onNavigateSection,
  onOpenInquiry,
  onOpenContactChannels,
}) => {
  const pendingPros = productionUsers.filter(
    u => !isProfessionalRole(u.role) && u.verificationStatus === 'pending'
  );
  const approvedPros = productionUsers.filter(u => isProfessionalRole(u.role));
  const acceptingPros = approvedPros.filter(u => u.isAcceptingNewPatients !== false);
  const patients = productionUsers.filter(
    u => !isProfessionalRole(u.role) && u.verificationStatus !== 'pending'
  );
  const scheduledApts = appointments.filter(a => a.status === 'scheduled' || a.status === 'in_progress');
  const completedApts = appointments.filter(a => a.status === 'completed');
  const openInquiries = inquiries.filter(i => i.status === 'pending' || i.status === 'in_progress');
  const recentInquiries = (openInquiries.length > 0 ? openInquiries : inquiries).slice(0, 5);

  return (
    <div className="space-y-6">
      {/* KPI Grid - Single elevation bordered cards with max 2-3 data points */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => onNavigateSection('verifications')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Homologações Pendentes</span>
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums font-mono">
            {pendingPros.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Aguardando revisão de registro
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateSection('verifications')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Profissionais Ativos</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums font-mono">
            {approvedPros.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {acceptingPros.length} aceitando novos pacientes
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateSection('users')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Pacientes Registrados</span>
            <Users className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums font-mono">
            {patients.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Excluindo contas administrativas
          </p>
        </button>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Consultas na Plataforma</span>
            <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums font-mono">
            {appointments.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {scheduledApts.length} agendadas · {completedApts.length} concluídas
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateSection('support')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Mensagens (/contato)</span>
            <MessageSquare className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tabular-nums font-mono">
            {openInquiries.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            em aberto · {inquiries.length} recebidas no total
          </p>
        </button>
      </div>

      {/* Main Operational Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 space-y-6">
          {/* Incoming /contato Messages Queue */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Mensagens do Fale Conosco (/contato)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Recepção em tempo real de solicitações enviadas pelo formulário de contato.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {onOpenContactChannels && (
                  <button
                    type="button"
                    onClick={onOpenContactChannels}
                    className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Configurar dados de /contato
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateSection('support')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Ver todos os chamados</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {recentInquiries.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhuma mensagem enviada pelo formulário /contato até o momento.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {recentInquiries.map(inq => {
                  const docId = inq.firestoreDocId || inq.id;
                  const statusMeta = INQUIRY_STATUS_LABELS[inq.status] || INQUIRY_STATUS_LABELS.pending;

                  return (
                    <div
                      key={docId}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                            {inq.protocol}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className={`font-semibold ${statusMeta.color}`}>
                            {statusMeta.label}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="text-slate-600 dark:text-slate-300 font-medium">
                            {getContactSubjectLabel(inq.subject)}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                            {new Date(inq.createdAt).toLocaleString('pt-BR')}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {inq.name} ({inq.email})
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {inq.message}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenInquiry ? onOpenInquiry(docId) : onNavigateSection('support')
                        }
                        className="self-start sm:self-center px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Atender
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Pending Verification Queue */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Fila de Homologação Profissional
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Solicitações aguardando conferência de registro para publicação no catálogo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('verifications')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Abrir fila completa</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {pendingPros.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhuma solicitação profissional pendente de análise no momento.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {pendingPros.slice(0, 6).map(item => {
                  const reqType = (item.requestedRole || item.professionalType || 'psychologist') as ProfessionalType;
                  const label = PROFESSIONAL_TYPES_CONFIG[reqType]?.label || 'Profissional';
                  const reg = item.crp || item.registrationNumber || item.ministryOrChurch || 'Registro não informado';

                  return (
                    <div
                      key={item.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {item.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {label} · {reg} · {item.email}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigateSection('verifications')}
                        className="self-start sm:self-center px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors shrink-0 cursor-pointer"
                      >
                        Analisar
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Recent Admin Audit Log & Operational Summary */}
        <div className="xl:col-span-5 space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Atividades Administrativas Recentes
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Registro imutável de ações executadas neste console.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('settings')}
                className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ver tudo
              </button>
            </div>

            {auditLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhuma ação administrativa registrada ainda.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {auditLogs.slice(0, 5).map(log => (
                  <div key={log.id} className="px-5 py-3 space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {AUDIT_ACTION_LABELS[log.action] || log.action}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums font-mono">
                        {new Date(log.createdAt).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                      {log.details}
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                      Por {log.adminEmail}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span>Resumo Operacional</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigateSection('units_moderation')}
                className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Gerenciar
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                <span className="text-slate-500 dark:text-slate-400 block">Unidades Clínicas</span>
                <span className="mt-1 text-base font-bold text-slate-900 dark:text-white tabular-nums font-mono block">
                  {clinicUnits.length}
                </span>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
                <span className="text-slate-500 dark:text-slate-400 block">Total de Chamados</span>
                <span className="mt-1 text-base font-bold text-slate-900 dark:text-white tabular-nums font-mono block">
                  {inquiries.length}
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
