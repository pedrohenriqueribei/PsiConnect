import React, { useMemo, useRef, useState } from 'react';
import {
  Mail,
  Phone,
  PhoneCall,
  Clock,
  MapPin,
  Link2,
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RotateCcw,
  Save,
  X,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import {
  CONTACT_CHANNEL_TYPE_OPTIONS,
  ContactChannel,
  ContactChannelInput,
  ContactChannelType,
  buildDefaultContactChannels,
  getContactChannelTypeLabel,
  getSafeContactChannelHref,
  isSafeActionUrl,
} from '../../types/contact';
import { PlatformConfig } from '../../types/admin';
import { adminService } from '../../services/adminService';

interface AdminContactChannelsSectionProps {
  adminUid: string;
  adminEmail: string;
  channels: ContactChannel[];
  platformConfig: PlatformConfig;
  onRefresh: () => Promise<void>;
}

const CHANNEL_TYPE_ICONS: Record<
  ContactChannelType,
  React.ComponentType<{ className?: string }>
> = {
  email: Mail,
  whatsapp: PhoneCall,
  phone: Phone,
  hours: Clock,
  location: MapPin,
  link: Link2,
};

const EMPTY_FORM: ContactChannelInput = {
  type: 'email',
  title: '',
  value: '',
  subtitle: '',
  actionUrl: '',
  badgeText: '',
  isActive: true,
  displayOrder: 1,
};

export const AdminContactChannelsSection: React.FC<AdminContactChannelsSectionProps> = ({
  adminUid,
  adminEmail,
  channels,
  platformConfig,
  onRefresh,
}) => {
  const wasInitialized = Boolean(platformConfig.contactChannelsInitialized) || channels.length > 0;

  const effectiveChannels = useMemo(() => {
    const source = wasInitialized
      ? channels
      : buildDefaultContactChannels(platformConfig.supportEmail);
    return [...source].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  }, [wasInitialized, channels, platformConfig.supportEmail]);

  const [showForm, setShowForm] = useState(false);
  const [editingChannel, setEditingChannel] = useState<ContactChannel | null>(null);
  const [formState, setFormState] = useState<ContactChannelInput>(EMPTY_FORM);
  const [showPublicPreview, setShowPublicPreview] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const formRef = useRef<HTMLFormElement | null>(null);

  const activeCount = effectiveChannels.filter(c => c.isActive).length;
  const currentTypeMeta =
    CONTACT_CHANNEL_TYPE_OPTIONS.find(o => o.value === formState.type) ||
    CONTACT_CHANNEL_TYPE_OPTIONS[0];

  const openCreateForm = () => {
    const maxOrder = effectiveChannels.reduce(
      (max, ch) => Math.max(max, ch.displayOrder ?? 0),
      0
    );
    setEditingChannel(null);
    setFormState({
      ...EMPTY_FORM,
      displayOrder: Math.min(1000, maxOrder + 1),
    });
    setShowForm(true);
    setFeedback(null);
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const openEditForm = (channel: ContactChannel) => {
    setEditingChannel(channel);
    setFormState({
      type: channel.type,
      title: channel.title,
      value: channel.value,
      subtitle: channel.subtitle || '',
      actionUrl: channel.actionUrl || '',
      badgeText: channel.badgeText || '',
      isActive: channel.isActive,
      displayOrder: channel.displayOrder ?? 1,
    });
    setShowForm(true);
    setConfirmDeleteId(null);
    setFeedback(null);
    window.setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingChannel(null);
    setFormState(EMPTY_FORM);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!formState.title.trim()) {
      setFeedback({ type: 'error', msg: 'Informe o título ou rótulo do canal de contato.' });
      return;
    }
    if (!formState.value.trim()) {
      setFeedback({ type: 'error', msg: 'Informe o dado de contato principal a ser exibido.' });
      return;
    }
    if (formState.actionUrl?.trim() && !isSafeActionUrl(formState.actionUrl)) {
      setFeedback({
        type: 'error',
        msg: 'O link de ação deve iniciar com https://, http://, mailto: ou tel:.',
      });
      return;
    }

    setSavingForm(true);
    try {
      if (editingChannel) {
        await adminService.updateContactChannel(
          editingChannel.id,
          formState,
          editingChannel.createdAt,
          platformConfig,
          wasInitialized,
          adminUid,
          adminEmail
        );
        setFeedback({
          type: 'success',
          msg: `Dado de contato "${formState.title.trim()}" atualizado na página /contato.`,
        });
      } else {
        await adminService.createContactChannel(
          formState,
          platformConfig,
          wasInitialized,
          adminUid,
          adminEmail
        );
        setFeedback({
          type: 'success',
          msg: `Dado de contato "${formState.title.trim()}" inserido e disponível para /contato.`,
        });
      }
      closeForm();
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao salvar dado de contato.',
      });
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleVisibility = async (channel: ContactChannel) => {
    setBusyId(channel.id);
    setFeedback(null);
    try {
      await adminService.updateContactChannel(
        channel.id,
        {
          type: channel.type,
          title: channel.title,
          value: channel.value,
          subtitle: channel.subtitle,
          actionUrl: channel.actionUrl,
          badgeText: channel.badgeText,
          isActive: !channel.isActive,
          displayOrder: channel.displayOrder,
        },
        channel.createdAt,
        platformConfig,
        wasInitialized,
        adminUid,
        adminEmail
      );
      setFeedback({
        type: 'success',
        msg: `"${channel.title}" agora está ${!channel.isActive ? 'visível' : 'oculto'} na página /contato.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao alterar visibilidade do canal.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveOrder = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= effectiveChannels.length) return;

    const current = effectiveChannels[index];
    const neighbor = effectiveChannels[targetIndex];
    const currentOrder = current.displayOrder ?? index + 1;
    const neighborOrder = neighbor.displayOrder ?? targetIndex + 1;
    const nextCurrentOrder = currentOrder === neighborOrder ? targetIndex + 1 : neighborOrder;
    const nextNeighborOrder = currentOrder === neighborOrder ? index + 1 : currentOrder;

    setBusyId(current.id);
    setFeedback(null);
    try {
      await adminService.updateContactChannel(
        current.id,
        { ...current, displayOrder: nextCurrentOrder },
        current.createdAt,
        platformConfig,
        wasInitialized,
        adminUid,
        adminEmail
      );
      await adminService.updateContactChannel(
        neighbor.id,
        { ...neighbor, displayOrder: nextNeighborOrder },
        neighbor.createdAt,
        platformConfig,
        true,
        adminUid,
        adminEmail
      );
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao reordenar dados de contato.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (channel: ContactChannel) => {
    setBusyId(channel.id);
    setFeedback(null);
    try {
      await adminService.deleteContactChannel(
        channel,
        platformConfig,
        wasInitialized,
        adminUid,
        adminEmail
      );
      setConfirmDeleteId(null);
      if (editingChannel?.id === channel.id) {
        closeForm();
      }
      setFeedback({
        type: 'success',
        msg: `Canal de contato "${channel.title}" excluído da página /contato.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao excluir dado de contato.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRestoreDefaults = async () => {
    setBusyId('__restore__');
    setFeedback(null);
    try {
      await adminService.restoreDefaultContactChannels(
        platformConfig,
        channels,
        adminUid,
        adminEmail
      );
      setConfirmRestore(false);
      closeForm();
      setFeedback({
        type: 'success',
        msg: 'Canais de contato padrão restaurados e publicados em /contato.',
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao restaurar canais padrão.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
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

      {/* Action Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-900 dark:text-white text-sm">
              Dados de Contato da Página /contato
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {activeCount} {activeCount === 1 ? 'canal visível' : 'canais visíveis'} de{' '}
              {effectiveChannels.length} cadastrados
            </span>
            {!wasInitialized && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-700 dark:text-sky-400 font-medium">
                  Exibindo canais padrão iniciais
                </span>
              </>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure os e-mails, telefones, WhatsApp, horários e endereços exibidos publicamente na coluna de atendimento de /contato.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPublicPreview(v => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap cursor-pointer ${
              showPublicPreview
                ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{showPublicPreview ? 'Ocultar Prévia' : 'Pré-visualizar /contato'}</span>
          </button>

          <a
            href="/contato"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir /contato</span>
          </a>

          {confirmRestore ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busyId === '__restore__'}
                onClick={() => void handleRestoreDefaults()}
                className="px-3 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {busyId === '__restore__' ? 'Restaurando...' : 'Confirmar Restauração'}
              </button>
              <button
                type="button"
                disabled={busyId === '__restore__'}
                onClick={() => setConfirmRestore(false)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmRestore(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar Padrão</span>
            </button>
          )}

          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Inserir Novo Dado</span>
          </button>
        </div>
      </div>

      {/* Create / Edit Form */}
      {showForm && (
        <form
          ref={formRef}
          onSubmit={handleSubmitForm}
          className="bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingChannel
                  ? `Editar Dado de Contato: ${editingChannel.title}`
                  : 'Inserir Novo Dado de Contato em /contato'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Os campos preenchidos serão exibidos diretamente na área Canais de Atendimento.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Fechar formulário"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Tipo de Informação *
              </label>
              <select
                value={formState.type}
                onChange={e =>
                  setFormState(s => ({
                    ...s,
                    type: e.target.value as ContactChannelType,
                  }))
                }
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                {CONTACT_CHANNEL_TYPE_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Título / Rótulo *
                </label>
                <span className="text-[10px] font-mono tabular-nums text-slate-400">
                  {formState.title.length}/80
                </span>
              </div>
              <input
                type="text"
                required
                maxLength={80}
                value={formState.title}
                onChange={e => setFormState(s => ({ ...s, title: e.target.value }))}
                placeholder={currentTypeMeta.placeholderTitle}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Informação Principal *
                </label>
                <span className="text-[10px] font-mono tabular-nums text-slate-400">
                  {formState.value.length}/200
                </span>
              </div>
              <input
                type="text"
                required
                maxLength={200}
                value={formState.value}
                onChange={e => setFormState(s => ({ ...s, value: e.target.value }))}
                placeholder={currentTypeMeta.placeholderValue}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Descrição ou Observação Complementar (opcional)
                </label>
                <span className="text-[10px] font-mono tabular-nums text-slate-400">
                  {(formState.subtitle || '').length}/300
                </span>
              </div>
              <input
                type="text"
                maxLength={300}
                value={formState.subtitle || ''}
                onChange={e => setFormState(s => ({ ...s, subtitle: e.target.value }))}
                placeholder="Ex: Resposta média em até 24h úteis ou Horário de Brasília"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Ordem de Exibição
              </label>
              <input
                type="number"
                min={0}
                max={1000}
                value={formState.displayOrder}
                onChange={e =>
                  setFormState(s => ({
                    ...s,
                    displayOrder: Number(e.target.value) || 0,
                  }))
                }
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono tabular-nums"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Link Direto de Ação (opcional)
                </label>
                <span className="text-[10px] text-slate-400">
                  https://, mailto: ou tel:
                </span>
              </div>
              <input
                type="text"
                maxLength={500}
                value={formState.actionUrl || ''}
                onChange={e => setFormState(s => ({ ...s, actionUrl: e.target.value }))}
                placeholder="Deixe vazio para gerar automaticamente (e-mail, WhatsApp, telefone) ou informe URL completa"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-semibold text-slate-700 dark:text-slate-300">
                  Indicação Curta (opcional)
                </label>
                <span className="text-[10px] font-mono tabular-nums text-slate-400">
                  {(formState.badgeText || '').length}/40
                </span>
              </div>
              <input
                type="text"
                maxLength={40}
                value={formState.badgeText || ''}
                onChange={e => setFormState(s => ({ ...s, badgeText: e.target.value }))}
                placeholder="Ex: Online, 24h, Prioritário"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={formState.isActive}
                onChange={e => setFormState(s => ({ ...s, isActive: e.target.checked }))}
                className="h-4 w-4 accent-sky-700 cursor-pointer"
              />
              <span>Exibir este dado de contato publicamente na página /contato</span>
            </label>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeForm}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingForm
                    ? 'Salvando...'
                    : editingChannel
                    ? 'Atualizar Canal'
                    : 'Salvar Novo Canal'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Optional Live Preview of /contato left column */}
      {showPublicPreview && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Pré-visualização Pública em /contato ({activeCount} ativos)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Apenas itens marcados como visíveis aparecem para visitantes, pacientes e profissionais.
              </p>
            </div>
          </div>

          {activeCount === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              Nenhum dado de contato ativo no momento. Apenas o formulário de envio e o apoio emergencial 188 serão exibidos em /contato.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {effectiveChannels
                .filter(c => c.isActive)
                .map(ch => {
                  const IconComp = CHANNEL_TYPE_ICONS[ch.type] || Link2;
                  const href = getSafeContactChannelHref(ch);
                  return (
                    <div
                      key={ch.id}
                      className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
                    >
                      <div className="w-9 h-9 rounded-lg bg-sky-100 dark:bg-sky-950/80 text-sky-800 dark:text-sky-300 flex items-center justify-center shrink-0">
                        <IconComp className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-semibold uppercase tracking-wide">
                            {ch.title}
                          </span>
                          {ch.badgeText && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                {ch.badgeText}
                              </span>
                            </>
                          )}
                        </div>
                        {href ? (
                          <a
                            href={href}
                            target={href.startsWith('http') ? '_blank' : undefined}
                            rel={href.startsWith('http') ? 'noopener noreferrer' : undefined}
                            className="text-xs font-bold text-slate-900 dark:text-white hover:text-sky-700 dark:hover:text-sky-400 block truncate mt-0.5"
                          >
                            {ch.value}
                          </a>
                        ) : (
                          <p className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 break-words">
                            {ch.value}
                          </p>
                        )}
                        {ch.subtitle && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {ch.subtitle}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {/* Channels List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {effectiveChannels.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Nenhum dado de contato configurado para /contato.
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Insira um novo canal de atendimento ou restaure os canais padrão da plataforma.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Inserir Primeiro Canal</span>
              </button>
              <button
                type="button"
                onClick={() => void handleRestoreDefaults()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar Canais Padrão</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {effectiveChannels.map((ch, idx) => {
              const IconComp = CHANNEL_TYPE_ICONS[ch.type] || Link2;
              const resolvedHref = getSafeContactChannelHref(ch);
              const isBusy = busyId === ch.id;

              return (
                <div
                  key={ch.id}
                  className={`p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                    ch.isActive ? '' : 'bg-slate-50/70 dark:bg-slate-950/40 opacity-80'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0 mt-0.5">
                      <IconComp className="w-4 h-4" />
                    </div>

                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300">
                          Ordem {ch.displayOrder}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{getContactChannelTypeLabel(ch.type)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            ch.isActive
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {ch.isActive ? 'Visível em /contato' : 'Oculto'}
                        </span>
                        {ch.badgeText && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-700 dark:text-sky-400 font-medium">
                              {ch.badgeText}
                            </span>
                          </>
                        )}
                      </div>

                      <p className="text-sm font-bold text-slate-900 dark:text-white break-words">
                        {ch.title}: <span className="font-semibold">{ch.value}</span>
                      </p>

                      {ch.subtitle && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
                          {ch.subtitle}
                        </p>
                      )}

                      {resolvedHref && (
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate max-w-xl font-mono">
                          Destino: {resolvedHref}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* CRUD Action Controls */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy || idx === 0}
                      onClick={() => void handleMoveOrder(idx, -1)}
                      title="Mover para cima"
                      aria-label={`Mover ${ch.title} para cima`}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || idx === effectiveChannels.length - 1}
                      onClick={() => void handleMoveOrder(idx, 1)}
                      title="Mover para baixo"
                      aria-label={`Mover ${ch.title} para baixo`}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleVisibility(ch)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      {ch.isActive ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Ocultar</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Exibir</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditForm(ch)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                      <span>Editar</span>
                    </button>

                    {confirmDeleteId === ch.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(ch)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(ch.id)}
                        title="Excluir canal de contato"
                        aria-label={`Excluir canal ${ch.title}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Excluir</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
