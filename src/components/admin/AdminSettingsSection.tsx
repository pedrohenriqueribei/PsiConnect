import React, { useEffect, useState } from 'react';
import {
  Save,
  CheckCircle2,
  AlertCircle,
  UserPlus,
  Trash2,
  ShieldCheck,
  History,
  Mail,
  RotateCcw,
  Copy,
  Check,
  Eye,
  Info,
  PhoneCall,
  ArrowRight,
} from 'lucide-react';
import {
  AdminAccount,
  AdminAuditLog,
  DEFAULT_EMAIL_TEMPLATES,
  EmailTemplateKey,
  PlatformConfig,
  PlatformEmailTemplates,
} from '../../types/admin';
import { ADMIN_BOOTSTRAP_EMAIL } from '../../types';
import { adminService } from '../../services/adminService';

const EMAIL_TEMPLATE_META: {
  key: EmailTemplateKey;
  label: string;
  description: string;
  variables: string[];
  isFirebaseSystemTemplate?: boolean;
}[] = [
  {
    key: 'passwordReset',
    label: 'Resetar Senha',
    description: 'Texto padrão utilizado na solicitação de redefinição de senha.',
    variables: ['{{nome}}', '{{email}}', '{{link}}', '{{plataforma}}', '{{email_suporte}}'],
    isFirebaseSystemTemplate: true,
  },
  {
    key: 'emailVerification',
    label: 'Verificação de E-mail',
    description: 'Mensagem padrão para confirmação do endereço de e-mail do usuário.',
    variables: ['{{nome}}', '{{email}}', '{{link}}', '{{plataforma}}', '{{email_suporte}}'],
    isFirebaseSystemTemplate: true,
  },
  {
    key: 'welcome',
    label: 'Boas-vindas',
    description: 'Texto de recepção após a criação de uma nova conta na plataforma.',
    variables: ['{{nome}}', '{{email}}', '{{plataforma}}', '{{email_suporte}}'],
  },
  {
    key: 'professionalApproval',
    label: 'Homologação Profissional',
    description: 'Comunicado padrão quando o cadastro do especialista é aprovado.',
    variables: ['{{nome}}', '{{email}}', '{{plataforma}}', '{{email_suporte}}'],
  },
  {
    key: 'appointmentConfirmation',
    label: 'Confirmação de Agendamento',
    description: 'Lembrete padrão com dados da consulta agendada.',
    variables: ['{{nome}}', '{{data}}', '{{horario}}', '{{plataforma}}', '{{email_suporte}}'],
  },
];

function mergeTemplatesWithDefaults(
  raw?: Partial<PlatformEmailTemplates>
): PlatformEmailTemplates {
  return {
    passwordReset: raw?.passwordReset || DEFAULT_EMAIL_TEMPLATES.passwordReset,
    emailVerification: raw?.emailVerification || DEFAULT_EMAIL_TEMPLATES.emailVerification,
    welcome: raw?.welcome || DEFAULT_EMAIL_TEMPLATES.welcome,
    professionalApproval: raw?.professionalApproval || DEFAULT_EMAIL_TEMPLATES.professionalApproval,
    appointmentConfirmation:
      raw?.appointmentConfirmation || DEFAULT_EMAIL_TEMPLATES.appointmentConfirmation,
  };
}

function renderTemplatePreview(
  text: string,
  platformName: string,
  supportEmail: string
): string {
  const sampleMap: Record<string, string> = {
    '{{nome}}': 'Maria Silva',
    '{{email}}': 'maria.silva@exemplo.com',
    '{{plataforma}}': platformName || 'PsiConnect',
    '{{email_suporte}}': supportEmail || 'psiconnect.plataforma@gmail.com',
    '{{link}}': 'https://psiconnect.app/__/auth/action?mode=resetPassword',
    '{{data}}': '15/12/2026',
    '{{horario}}': '14:00',
  };
  return Object.entries(sampleMap).reduce(
    (acc, [token, val]) => acc.split(token).join(val),
    text
  );
}

interface AdminSettingsSectionProps {
  adminUid: string;
  adminEmail: string;
  config: PlatformConfig;
  admins: AdminAccount[];
  auditLogs: AdminAuditLog[];
  activeContactChannelsCount?: number;
  onManageContactChannels?: () => void;
  onRefresh: () => Promise<void>;
}

export const AdminSettingsSection: React.FC<AdminSettingsSectionProps> = ({
  adminUid,
  adminEmail,
  config,
  admins,
  auditLogs,
  activeContactChannelsCount,
  onManageContactChannels,
  onRefresh,
}) => {
  const [formState, setFormState] = useState<Omit<PlatformConfig, 'id' | 'updatedAt' | 'updatedBy'>>({
    platformName: config.platformName,
    supportEmail: config.supportEmail,
    allowPatientRegistration: config.allowPatientRegistration,
    allowProfessionalRegistration: config.allowProfessionalRegistration,
    requireManualProfessionalApproval: config.requireManualProfessionalApproval,
    socialCareEnabled: config.socialCareEnabled,
    maxSessionHourlyRate: config.maxSessionHourlyRate,
    defaultSessionDuration: config.defaultSessionDuration,
    maintenanceBannerEnabled: config.maintenanceBannerEnabled,
    maintenanceBannerMessage: config.maintenanceBannerMessage,
    emailTemplates: mergeTemplatesWithDefaults(config.emailTemplates),
  });

  useEffect(() => {
    setFormState({
      platformName: config.platformName,
      supportEmail: config.supportEmail,
      allowPatientRegistration: config.allowPatientRegistration,
      allowProfessionalRegistration: config.allowProfessionalRegistration,
      requireManualProfessionalApproval: config.requireManualProfessionalApproval,
      socialCareEnabled: config.socialCareEnabled,
      maxSessionHourlyRate: config.maxSessionHourlyRate,
      defaultSessionDuration: config.defaultSessionDuration,
      maintenanceBannerEnabled: config.maintenanceBannerEnabled,
      maintenanceBannerMessage: config.maintenanceBannerMessage,
      emailTemplates: mergeTemplatesWithDefaults(config.emailTemplates),
    });
  }, [config]);

  const [activeTemplateKey, setActiveTemplateKey] = useState<EmailTemplateKey>('passwordReset');
  const [showTemplatePreview, setShowTemplatePreview] = useState(false);
  const [copiedTemplateKey, setCopiedTemplateKey] = useState<EmailTemplateKey | null>(null);

  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [confirmRevokeUid, setConfirmRevokeUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const activeTemplateMeta =
    EMAIL_TEMPLATE_META.find(item => item.key === activeTemplateKey) || EMAIL_TEMPLATE_META[0];
  const activeTemplateValue = formState.emailTemplates[activeTemplateKey];

  const updateActiveTemplate = (field: 'subject' | 'body', value: string) => {
    setFormState(s => ({
      ...s,
      emailTemplates: {
        ...s.emailTemplates,
        [activeTemplateKey]: {
          ...s.emailTemplates[activeTemplateKey],
          [field]: value,
        },
      },
    }));
  };

  const handleRestoreDefaultTemplate = () => {
    setFormState(s => ({
      ...s,
      emailTemplates: {
        ...s.emailTemplates,
        [activeTemplateKey]: { ...DEFAULT_EMAIL_TEMPLATES[activeTemplateKey] },
      },
    }));
  };

  const handleCopyTemplate = async () => {
    const content = `Assunto: ${activeTemplateValue.subject}\n\n${activeTemplateValue.body}`;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedTemplateKey(activeTemplateKey);
      setTimeout(() => setCopiedTemplateKey(null), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const isBootstrap = adminEmail.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase();

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setFeedback(null);
    try {
      await adminService.savePlatformConfig(
        {
          ...formState,
          maxSessionHourlyRate: Number(formState.maxSessionHourlyRate) || 0,
          defaultSessionDuration: Number(formState.defaultSessionDuration) || 50,
        },
        adminUid,
        adminEmail
      );
      setFeedback({ type: 'success', msg: 'Configurações globais salvas e aplicadas à plataforma.' });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao salvar configurações globais.',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleGrantAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminUid.trim() || !newAdminEmail.trim()) {
      setFeedback({ type: 'error', msg: 'Informe o UID e o e-mail da conta a ser autorizada.' });
      return;
    }
    setSavingAdmin(true);
    setFeedback(null);
    try {
      await adminService.grantAdminAccess(
        newAdminUid,
        newAdminEmail,
        newAdminName,
        adminUid,
        adminEmail
      );
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      setFeedback({ type: 'success', msg: 'Administrador autorizado no registro isolado /admins.' });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao autorizar administrador.',
      });
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleRevokeAdmin = async (target: AdminAccount) => {
    setSavingAdmin(true);
    setFeedback(null);
    try {
      await adminService.revokeAdminAccess(target.uid, target.email, adminUid, adminEmail);
      setConfirmRevokeUid(null);
      setFeedback({ type: 'success', msg: `Acesso administrativo de ${target.email} revogado.` });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao revogar acesso administrativo.',
      });
    } finally {
      setSavingAdmin(false);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* 1. Platform Global Config */}
      <form
        onSubmit={handleSaveConfig}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Configurações Globais da Plataforma
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Controle políticas de cadastro, tetos de honorários e comunicados de manutenção.
            </p>
          </div>
          {config.updatedBy !== 'system' && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums font-mono">
              Atualizado em {new Date(config.updatedAt).toLocaleString('pt-BR')}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Nome Institucional da Plataforma
            </label>
            <input
              type="text"
              required
              value={formState.platformName}
              onChange={e => setFormState(s => ({ ...s, platformName: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              E-mail Oficial de Suporte
            </label>
            <input
              type="email"
              required
              value={formState.supportEmail}
              onChange={e => setFormState(s => ({ ...s, supportEmail: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Valor Máximo por Sessão (R$)
            </label>
            <input
              type="number"
              min={0}
              max={10000}
              value={formState.maxSessionHourlyRate}
              onChange={e =>
                setFormState(s => ({ ...s, maxSessionHourlyRate: Number(e.target.value) }))
              }
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white tabular-nums font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Duração Padrão da Sessão (minutos)
            </label>
            <input
              type="number"
              min={15}
              max={240}
              value={formState.defaultSessionDuration}
              onChange={e =>
                setFormState(s => ({ ...s, defaultSessionDuration: Number(e.target.value) }))
              }
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white tabular-nums font-mono"
            />
          </div>
        </div>

        {onManageContactChannels && (
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              <PhoneCall className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-slate-900 dark:text-white block">
                  Canais Públicos de Contato (/contato)
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {typeof activeContactChannelsCount === 'number'
                    ? `${activeContactChannelsCount} canais visíveis configurados (e-mail, WhatsApp, telefones, horários e localização).`
                    : 'Configure e-mail, WhatsApp, telefones, horários e endereço exibidos em /contato.'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onManageContactChannels}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Configurar Dados de /contato</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
          {[
            {
              key: 'allowPatientRegistration' as const,
              title: 'Cadastro de Novos Pacientes',
              desc: 'Permite abertura de contas de pacientes na produção.',
            },
            {
              key: 'allowProfessionalRegistration' as const,
              title: 'Cadastro de Novos Profissionais',
              desc: 'Permite solicitações de psicólogos, terapeutas e pastores.',
            },
            {
              key: 'requireManualProfessionalApproval' as const,
              title: 'Homologação Manual Obrigatória',
              desc: 'Exige aprovação administrativa antes da publicação no catálogo.',
            },
            {
              key: 'socialCareEnabled' as const,
              title: 'Atendimento Social Habilitado',
              desc: 'Disponibiliza vagas de valor social na grade de horários.',
            },
          ].map(toggle => (
            <label
              key={toggle.key}
              className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-start justify-between gap-3 cursor-pointer"
            >
              <div>
                <span className="font-semibold text-slate-900 dark:text-white block">
                  {toggle.title}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {toggle.desc}
                </span>
              </div>
              <input
                type="checkbox"
                checked={formState[toggle.key]}
                onChange={e =>
                  setFormState(s => ({ ...s, [toggle.key]: e.target.checked }))
                }
                className="mt-1 h-4 w-4 accent-sky-700 cursor-pointer"
              />
            </label>
          ))}
        </div>

        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-3 text-xs">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <span className="font-semibold text-slate-900 dark:text-white block">
                Aviso Global de Manutenção na Produção
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Exibe comunicado informativo no topo do ambiente de produção quando ativado.
              </span>
            </div>
            <input
              type="checkbox"
              checked={formState.maintenanceBannerEnabled}
              onChange={e =>
                setFormState(s => ({ ...s, maintenanceBannerEnabled: e.target.checked }))
              }
              className="h-4 w-4 accent-sky-700 cursor-pointer"
            />
          </label>
          <input
            type="text"
            value={formState.maintenanceBannerMessage}
            onChange={e =>
              setFormState(s => ({ ...s, maintenanceBannerMessage: e.target.value }))
            }
            placeholder="Mensagem do comunicado (ex: Manutenção programada domingo às 02h)..."
            className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
          />
        </div>

        {/* Default Email Templates Editor */}
        <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-4 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 text-xs">
                <Mail className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                <span>Modelos de Texto dos E-mails Padrão</span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Personalize o assunto e a mensagem padrão de redefinição de senha e demais comunicações da plataforma.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowTemplatePreview(v => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                  showTemplatePreview
                    ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showTemplatePreview ? 'Editar Modelo' : 'Pré-visualizar'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyTemplate()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {copiedTemplateKey === activeTemplateKey ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleRestoreDefaultTemplate}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar Padrão</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {EMAIL_TEMPLATE_META.map(tpl => {
              const active = tpl.key === activeTemplateKey;
              return (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => setActiveTemplateKey(tpl.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-sky-600 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tpl.label}
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            {activeTemplateMeta.description}
          </p>

          {showTemplatePreview ? (
            <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                  Assunto
                </span>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {renderTemplatePreview(
                    activeTemplateValue.subject,
                    formState.platformName,
                    formState.supportEmail
                  )}
                </p>
              </div>
              <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 block mb-1">
                  Corpo da Mensagem (exemplo)
                </span>
                <p className="whitespace-pre-wrap text-slate-700 dark:text-slate-300 leading-relaxed">
                  {renderTemplatePreview(
                    activeTemplateValue.body,
                    formState.platformName,
                    formState.supportEmail
                  )}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Assunto do E-mail
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={activeTemplateValue.subject}
                  onChange={e => updateActiveTemplate('subject', e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    Texto Padrão do E-mail
                  </label>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    {activeTemplateValue.body.length}/4000
                  </span>
                </div>
                <textarea
                  rows={7}
                  required
                  maxLength={4000}
                  value={activeTemplateValue.body}
                  onChange={e => updateActiveTemplate('body', e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
                  Inserir variável:
                </span>
                {activeTemplateMeta.variables.map(token => (
                  <button
                    key={token}
                    type="button"
                    onClick={() =>
                      updateActiveTemplate(
                        'body',
                        activeTemplateValue.body
                          ? `${activeTemplateValue.body}${activeTemplateValue.body.endsWith(' ') || activeTemplateValue.body.endsWith('\n') ? '' : ' '}${token}`
                          : token
                      )
                    }
                    className="px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 font-mono text-[11px] text-sky-700 dark:text-sky-400 cursor-pointer"
                  >
                    {token}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTemplateMeta.isFirebaseSystemTemplate && (
            <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/80 text-[11px] text-sky-900 dark:text-sky-200 flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-sky-700 dark:text-sky-400" />
              <span>
                Os disparos automáticos de <strong>redefinição de senha</strong> e{' '}
                <strong>verificação de e-mail</strong> são enviados pelo Firebase Authentication em português (pt-BR). Caso deseje alterar o corpo oficial enviado diretamente pelo servidor do Firebase, copie o modelo acima e aplique em{' '}
                <strong>Firebase Console &gt; Authentication &gt; Templates</strong>.
              </span>
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingConfig}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{savingConfig ? 'Salvando...' : 'Salvar Configurações'}</span>
          </button>
        </div>
      </form>

      {/* 2. Authorized Admins Registry */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-700 dark:text-sky-400" />
            <span>Administradores Autorizados (/admins)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Contas registradas aqui acessam exclusivamente o console /admin e nunca figuram como pacientes ou profissionais.
          </p>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {admins.map(adm => {
            const isPrimary = adm.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase();
            const isSelf = adm.uid === adminUid;
            return (
              <div
                key={adm.uid}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {adm.name || 'Administrador PsiConnect'}{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      · {isPrimary ? 'Administrador Principal' : 'Administrador Delegado'}
                    </span>
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    {adm.email} · UID: <span className="font-mono">{adm.uid}</span>
                  </p>
                </div>

                {isBootstrap && !isPrimary && !isSelf && (
                  <div className="flex items-center gap-2 shrink-0">
                    {confirmRevokeUid === adm.uid ? (
                      <>
                        <button
                          type="button"
                          disabled={savingAdmin}
                          onClick={() => handleRevokeAdmin(adm)}
                          className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeUid(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeUid(adm.uid)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Revogar</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {isBootstrap && (
          <form onSubmit={handleGrantAdmin} className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
            <h3 className="font-semibold text-slate-800 dark:text-slate-200">
              Autorizar Novo Administrador Delegado
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newAdminUid}
                onChange={e => setNewAdminUid(e.target.value)}
                placeholder="Firebase Auth UID"
                className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
              />
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={e => setNewAdminEmail(e.target.value)}
                placeholder="E-mail da conta"
                className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={newAdminName}
                onChange={e => setNewAdminName(e.target.value)}
                placeholder="Nome de exibição (opcional)"
                className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingAdmin}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-semibold text-slate-800 dark:text-slate-200 disabled:opacity-50 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{savingAdmin ? 'Autorizando...' : 'Conceder Acesso Administrativo'}</span>
            </button>
          </form>
        )}
      </section>

      {/* 3. Full Audit Logs Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <History className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Histórico Completo de Auditoria Administrativa
          </h2>
        </div>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Data/Hora</th>
                <th className="py-2.5 px-4">Administrador</th>
                <th className="py-2.5 px-4">Ação</th>
                <th className="py-2.5 px-4">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    Nenhum registro de auditoria encontrado.
                  </td>
                </tr>
              ) : (
                auditLogs.map(log => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 tabular-nums font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('pt-BR')}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {log.adminEmail}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                      {log.details}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
