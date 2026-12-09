import React, { useMemo, useState } from 'react';
import {
  Search,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Save,
} from 'lucide-react';
import { ContactInquiry } from '../../types/contact';
import { adminService } from '../../services/adminService';

interface AdminSupportSectionProps {
  adminUid: string;
  adminEmail: string;
  inquiries: ContactInquiry[];
  onRefresh: () => Promise<void>;
}

type StatusFilter = 'all' | ContactInquiry['status'];

const STATUS_META: Record<ContactInquiry['status'], { label: string; color: string }> = {
  pending: { label: 'Pendente', color: 'text-amber-700 dark:text-amber-400' },
  in_progress: { label: 'Em andamento', color: 'text-sky-700 dark:text-sky-400' },
  reviewed: { label: 'Analisado', color: 'text-indigo-700 dark:text-indigo-400' },
  resolved: { label: 'Resolvido', color: 'text-emerald-700 dark:text-emerald-400' },
};

export const AdminSupportSection: React.FC<AdminSupportSectionProps> = ({
  adminUid,
  adminEmail,
  inquiries,
  onRefresh,
}) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusDrafts, setStatusDrafts] = useState<Record<string, ContactInquiry['status']>>({});
  const [notesDrafts, setNotesDrafts] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const filtered = useMemo(() => {
    const byStatus =
      statusFilter === 'all' ? inquiries : inquiries.filter(i => i.status === statusFilter);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byStatus;
    return byStatus.filter(i =>
      [i.protocol, i.name, i.email, i.subject, i.message]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [inquiries, statusFilter, searchQuery]);

  const handleSaveInquiry = async (inq: ContactInquiry) => {
    const docId = inq.firestoreDocId || inq.id;
    const nextStatus = statusDrafts[docId] || inq.status;
    const nextNotes = notesDrafts[docId] !== undefined ? notesDrafts[docId] : inq.adminNotes || '';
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
      setFeedback({ type: 'success', msg: `Chamado ${inq.protocol} atualizado.` });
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

  return (
    <div className="space-y-5">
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

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all' as const, label: `Todos (${inquiries.length})` },
            { id: 'pending' as const, label: 'Pendentes' },
            { id: 'in_progress' as const, label: 'Em andamento' },
            { id: 'reviewed' as const, label: 'Analisados' },
            { id: 'resolved' as const, label: 'Resolvidos' },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-slate-900 dark:bg-sky-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Buscar protocolo, nome ou assunto..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
          />
        </div>
      </div>

      {/* Inquiries List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Nenhum chamado de suporte encontrado.
          </div>
        ) : (
          filtered.map(inq => {
            const docId = inq.firestoreDocId || inq.id;
            const currentStatus = statusDrafts[docId] || inq.status;
            const currentNotes = notesDrafts[docId] !== undefined ? notesDrafts[docId] : inq.adminNotes || '';
            const meta = STATUS_META[inq.status] || STATUS_META.pending;

            return (
              <div
                key={docId}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {inq.protocol}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className={`font-semibold ${meta.color}`}>{meta.label}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {new Date(inq.createdAt).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {inq.subject}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {inq.name} · {inq.email}
                      {inq.phone ? ` · ${inq.phone}` : ''}
                    </p>
                  </div>

                  {inq.reviewedBy && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Última revisão: {inq.reviewedBy}
                    </span>
                  )}
                </div>

                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {inq.message}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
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
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Notas Internas da Administração
                    </label>
                    <input
                      type="text"
                      value={currentNotes}
                      onChange={e =>
                        setNotesDrafts(prev => ({ ...prev, [docId]: e.target.value }))
                      }
                      placeholder="Registre observações internas do atendimento..."
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="lg:col-span-3 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={busyId === docId}
                      onClick={() => handleSaveInquiry(inq)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Salvar</span>
                    </button>

                    {confirmDeleteId === docId ? (
                      <button
                        type="button"
                        disabled={busyId === docId}
                        onClick={() => handleDeleteInquiry(inq)}
                        className="px-3 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                      >
                        Confirmar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(docId)}
                        title="Excluir chamado"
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
    </div>
  );
};
