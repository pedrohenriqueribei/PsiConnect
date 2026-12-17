import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Save,
  Mail,
  Copy,
  Check,
  Phone,
  Play,
  CheckCheck,
} from 'lucide-react';
import {
  CONTACT_SUBJECT_OPTIONS,
  ContactChannel,
  ContactInquiry,
  buildDefaultContactChannels,
  getContactSubjectLabel,
} from '../../types/contact';
import { PlatformConfig } from '../../types/admin';
import { adminService } from '../../services/adminService';
import { AdminContactChannelsSection } from './AdminContactChannelsSection';

export type SupportAdminView = 'inquiries' | 'channels';

interface AdminSupportSectionProps {
  adminUid: string;
  adminEmail: string;
  inquiries: ContactInquiry[];
  contactChannels?: ContactChannel[];
  platformConfig?: PlatformConfig;
  activeView?: SupportAdminView;
  onChangeView?: (view: SupportAdminView) => void;
  focusedInquiryId?: string | null;
  onClearFocus?: () => void;
  onRefresh: () => Promise<void>;
}

type StatusFilter = 'all' | ContactInquiry['status'];

const STATUS_META: Record<ContactInquiry['status'], { label: string; color: string }> = {
  pending: { label: 'Pendente', color: 'text-amber-700 dark:text-amber-400' },
  in_progress: { label: 'Em andamento', color: 'text-sky-700 dark:text-sky-400' },
  reviewed: { label: 'Analisado', color: 'text-indigo-700 dark:text-indigo-400' },
  resolved: { label: 'Resolvido', color: 'text-emerald-700 dark:text-emerald-400' },
};

const ROLE_LABELS: Record<string, string> = {
  patient: 'Paciente autenticado',
  psychologist: 'Psicólogo(a)',
  therapist: 'Terapeuta',
  psychoanalyst: 'Psicanalista',
  pastor: 'Pastor / Conselheiro',
  professional: 'Profissional',
};

export const AdminSupportSection: React.FC<AdminSupportSectionProps> = ({
  adminUid,
  adminEmail,
  inquiries,
  contactChannels = [],
  platformConfig,
  activeView,
  onChangeView,
  focusedInquiryId,
  onClearFocus,
  onRefresh,
}) => {
  const [internalView, setInternalView] = useState<SupportAdminView>('inquiries');
  const currentView = activeView ?? internalView;
  const setCurrentView = (view: SupportAdminView) => {
    setInternalView(view);
    onChangeView?.(view);
  };

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusDrafts, setStatusDrafts] = useState<Record<string, ContactInquiry['status']>>({});
  const [notesDrafts, setNotesDrafts] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!focusedInquiryId) return;
    setInternalView('inquiries');
    onChangeView?.('inquiries');
    setStatusFilter('all');
    setSubjectFilter('all');
    setSearchQuery('');
    const el = cardRefs.current[focusedInquiryId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [focusedInquiryId, onChangeView]);

  const effectiveChannelsCount = useMemo(() => {
    const initialized =
      Boolean(platformConfig?.contactChannelsInitialized) || contactChannels.length > 0;
    if (initialized) return contactChannels.length;
    return buildDefaultContactChannels(platformConfig?.supportEmail).length;
  }, [platformConfig, contactChannels]);

  const counts = useMemo(() => {
    const map: Record<StatusFilter, number> = {
      all: inquiries.length,
      pending: 0,
      in_progress: 0,
      reviewed: 0,
      resolved: 0,
    };
    inquiries.forEach(i => {
      if (i.status in map) {
        map[i.status] += 1;
      }
    });
    return map;
  }, [inquiries]);

  const filtered = useMemo(() => {
    let list =
      statusFilter === 'all' ? inquiries : inquiries.filter(i => i.status === statusFilter);
    if (subjectFilter !== 'all') {
      list = list.filter(i => i.subject === subjectFilter);
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(i =>
      [
        i.protocol,
        i.name,
        i.email,
        i.phone || '',
        i.subject,
        getContactSubjectLabel(i.subject),
        i.message,
        i.adminNotes || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [inquiries, statusFilter, subjectFilter, searchQuery]);

  const handleCopy = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey(prev => (prev === key ? null : prev));
    }, 2000);
  };

  const clearDraftsFor = (docId: string) => {
    setStatusDrafts(prev => {
      const next = { ...prev };
      delete next[docId];
      return next;
    });
    setNotesDrafts(prev => {
      const next = { ...prev };
      delete next[docId];
      return next;
    });
  };

  const handleSaveInquiry = async (
    inq: ContactInquiry,
    overrideStatus?: ContactInquiry['status']
  ) => {
    const docId = inq.firestoreDocId || inq.id;
    const nextStatus = overrideStatus || statusDrafts[docId] || inq.status;
    const nextNotes =
      notesDrafts[docId] !== undefined ? notesDrafts[docId] : inq.adminNotes || '';
    setBusyId(docId);
    setFeedback(null);
    try {
      await adminService.updateContactInquiryStatus(
        docId,
        inq.protocol,
        nextStatus,
        adminUid,
        adminEmail,
        nextNotes
      );
      clearDraftsFor(docId);
      setFeedback({
        type: 'success',
        msg: `Chamado ${inq.protocol} atualizado para "${STATUS_META[nextStatus].label}".`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao atualizar chamado.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteInquiry = async (inq: ContactInquiry) => {
    const docId = inq.firestoreDocId || inq.id;
    setBusyId(docId);
    setFeedback(null);
    try {
      await adminService.deleteContactInquiry(docId, inq.protocol, adminUid, adminEmail);
      setConfirmDeleteId(null);
      clearDraftsFor(docId);
      if (focusedInquiryId === docId) {
        onClearFocus?.();
      }
      setFeedback({ type: 'success', msg: `Chamado ${inq.protocol} excluído.` });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao excluir chamado.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const hasActiveFilters =
    statusFilter !== 'all' || subjectFilter !== 'all' || searchQuery.trim().length > 0;

  return (
    <div className="space-y-5">
      {/* Sub-navigation Switcher: Inquiries vs Contact Page Channels */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-1.5 inline-flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => setCurrentView('inquiries')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
            currentView === 'inquiries'
              ? 'bg-slate-900 dark:bg-sky-600 text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Mensagens Recebidas ({inquiries.length})
        </button>
        <button
          type="button"
          onClick={() => setCurrentView('channels')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
            currentView === 'channels'
              ? 'bg-slate-900 dark:bg-sky-600 text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          Dados de Contato em /contato ({effectiveChannelsCount})
        </button>
      </div>

      {currentView === 'channels' && platformConfig ? (
        <AdminContactChannelsSection
          adminUid={adminUid}
          adminEmail={adminEmail}
          channels={contactChannels}
          platformConfig={platformConfig}
          onRefresh={onRefresh}
        />
      ) : (
        <>
      {feedback && (
        <div
          role="status"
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

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Todos (${counts.all})` },
                { id: 'pending', label: `Pendentes (${counts.pending})` },
                { id: 'in_progress', label: `Em andamento (${counts.in_progress})` },
                { id: 'reviewed', label: `Analisados (${counts.reviewed})` },
                { id: 'resolved', label: `Resolvidos (${counts.resolved})` },
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-slate-900 dark:bg-sky-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
            <select
              value={subjectFilter}
              onChange={e => setSubjectFilter(e.target.value)}
              aria-label="Filtrar por assunto"
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
            >
              <option value="all">Todos os assuntos</option>
              {CONTACT_SUBJECT_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Buscar protocolo, nome, e-mail..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Inquiries List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {hasActiveFilters
                ? 'Nenhuma mensagem corresponde aos filtros aplicados.'
                : 'Nenhuma mensagem recebida pelo formulário de contato (/contato) ainda.'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Todas as mensagens enviadas pelos usuários em /contato aparecem automaticamente aqui em tempo real para triagem e resposta.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setSubjectFilter('all');
                  setSearchQuery('');
                }}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          filtered.map(inq => {
            const docId = inq.firestoreDocId || inq.id;
            const currentStatus = statusDrafts[docId] || inq.status;
            const currentNotes =
              notesDrafts[docId] !== undefined ? notesDrafts[docId] : inq.adminNotes || '';
            const meta = STATUS_META[inq.status] || STATUS_META.pending;
            const subjectLabel = getContactSubjectLabel(inq.subject);
            const isDirty =
              currentStatus !== inq.status || currentNotes !== (inq.adminNotes || '');
            const isFocused = focusedInquiryId === docId;
            const phoneDigits = (inq.phone || '').replace(/\D/g, '');
            const mailtoSubject = encodeURIComponent(
              `Re: ${subjectLabel} — Protocolo ${inq.protocol}`
            );

            return (
              <div
                key={docId}
                ref={el => {
                  cardRefs.current[docId] = el;
                }}
                className={`bg-white dark:bg-slate-900 border rounded-xl p-5 space-y-4 transition-colors ${
                  isFocused
                    ? 'border-sky-500 dark:border-sky-400 ring-2 ring-sky-500/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Header & Unboxed Metadata */}
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {inq.protocol}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(`proto_${docId}`, inq.protocol)}
                        title="Copiar protocolo"
                        aria-label={`Copiar protocolo ${inq.protocol}`}
                        className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {copiedKey === `proto_${docId}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className={`font-semibold ${meta.color}`}>{meta.label}</span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {new Date(inq.createdAt).toLocaleString('pt-BR')}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono">
                        {inq.source || '/contato'}
                      </span>
                      {inq.senderRole && (
                        <>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="text-slate-600 dark:text-slate-300">
                            {ROLE_LABELS[inq.senderRole] || inq.senderRole}
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {subjectLabel}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {inq.name}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="inline-flex items-center gap-1.5">
                        <span>{inq.email}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(`email_${docId}`, inq.email)}
                          title="Copiar e-mail"
                          aria-label={`Copiar e-mail ${inq.email}`}
                          className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {copiedKey === `email_${docId}` ? (
                            <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </span>
                      {inq.phone && (
                        <>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="tabular-nums">{inq.phone}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Direct Response & Quick Triage Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={`mailto:${inq.email}?subject=${mailtoSubject}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <Mail className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                      <span>Responder por E-mail</span>
                    </a>

                    {phoneDigits.length >= 10 && (
                      <a
                        href={`tel:+55${phoneDigits}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                      >
                        <Phone className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        <span>Ligar</span>
                      </a>
                    )}

                    {inq.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busyId === docId}
                        onClick={() => void handleSaveInquiry(inq, 'in_progress')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>Iniciar Atendimento</span>
                      </button>
                    )}

                    {inq.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={busyId === docId}
                        onClick={() => void handleSaveInquiry(inq, 'resolved')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Resolver</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* User Message Body */}
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                  {inq.message}
                </div>

                {inq.reviewedBy && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Última revisão por {inq.reviewedBy}
                    {inq.reviewedAt
                      ? ` em ${new Date(inq.reviewedAt).toLocaleString('pt-BR')}`
                      : ''}
                  </p>
                )}

                {/* Triage & Internal Notes Controls */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end pt-1">
                  <div className="lg:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Status da Triagem
                    </label>
                    <select
                      value={currentStatus}
                      onChange={e =>
                        setStatusDrafts(prev => ({
                          ...prev,
                          [docId]: e.target.value as ContactInquiry['status'],
                        }))
                      }
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    >
                      <option value="pending">Pendente</option>
                      <option value="in_progress">Em andamento</option>
                      <option value="reviewed">Analisado</option>
                      <option value="resolved">Resolvido</option>
                    </select>
                  </div>

                  <div className="lg:col-span-6">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Notas Internas da Administração
                      </label>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {currentNotes.length}/2000
                      </span>
                    </div>
                    <input
                      type="text"
                      maxLength={2000}
                      value={currentNotes}
                      onChange={e =>
                        setNotesDrafts(prev => ({ ...prev, [docId]: e.target.value }))
                      }
                      placeholder="Registre observações internas ou resumo da resposta enviada..."
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="lg:col-span-3 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={busyId === docId}
                      onClick={() => void handleSaveInquiry(inq)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap cursor-pointer ${
                        isDirty
                          ? 'bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500'
                          : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600'
                      }`}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isDirty ? 'Salvar Alterações' : 'Salvar'}</span>
                    </button>

                    {confirmDeleteId === docId ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === docId}
                          onClick={() => void handleDeleteInquiry(inq)}
                          className="px-2.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          disabled={busyId === docId}
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(docId)}
                        title="Excluir chamado"
                        aria-label={`Excluir chamado ${inq.protocol}`}
                        className="p-2 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
        </>
      )}
    </div>
  );
};
