import React, { useMemo, useState } from 'react';
import {
  Search,
  CheckCircle2,
  XCircle,
  Ban,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import {
  User,
  ProfessionalType,
  PROFESSIONAL_TYPES_CONFIG,
  isProfessionalRole,
} from '../../types';
import { storage } from '../../services/storage';
import { adminService } from '../../services/adminService';

interface AdminVerificationsSectionProps {
  adminUid: string;
  adminEmail: string;
  productionUsers: User[];
  onRefresh: () => Promise<void>;
}

type VerificationFilter = 'pending' | 'approved' | 'rejected' | 'all_pros';

export const AdminVerificationsSection: React.FC<AdminVerificationsSectionProps> = ({
  adminUid,
  adminEmail,
  productionUsers,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<VerificationFilter>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleDrafts, setRoleDrafts] = useState<Record<string, ProfessionalType>>({});
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [actionMode, setActionMode] = useState<Record<string, 'reject' | 'revoke' | null>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const candidates = useMemo(() => {
    const proRelated = productionUsers.filter(
      u =>
        isProfessionalRole(u.role) ||
        u.verificationStatus === 'pending' ||
        u.verificationStatus === 'rejected' ||
        Boolean(u.requestedRole)
    );

    const byFilter = proRelated.filter(u => {
      if (filter === 'pending') return !isProfessionalRole(u.role) && u.verificationStatus === 'pending';
      if (filter === 'approved') return isProfessionalRole(u.role);
      if (filter === 'rejected') return u.verificationStatus === 'rejected';
      return true;
    });

    const q = searchQuery.trim().toLowerCase();
    if (!q) return byFilter;
    return byFilter.filter(u =>
      [u.name, u.email, u.crp || '', u.registrationNumber || '', u.ministryOrChurch || '', u.city || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [productionUsers, filter, searchQuery]);

  const counts = useMemo(() => {
    const pending = productionUsers.filter(
      u => !isProfessionalRole(u.role) && u.verificationStatus === 'pending'
    ).length;
    const approved = productionUsers.filter(u => isProfessionalRole(u.role)).length;
    const rejected = productionUsers.filter(u => u.verificationStatus === 'rejected').length;
    return { pending, approved, rejected };
  }, [productionUsers]);

  const handleApprove = async (target: User) => {
    setBusyId(target.id);
    setFeedback(null);
    const chosenRole: ProfessionalType =
      roleDrafts[target.id] ||
      (target.requestedRole && target.requestedRole !== 'professional'
        ? (target.requestedRole as ProfessionalType)
        : undefined) ||
      target.professionalType ||
      'psychologist';

    try {
      await adminService.approveProfessionalAndAudit(
        target,
        adminUid,
        adminEmail,
        chosenRole,
        (u, uid, roleChoice) => storage.approveProfessionalVerification(u, uid, roleChoice)
      );
      setFeedback({
        type: 'success',
        msg: `Conta de ${target.name} homologada como ${PROFESSIONAL_TYPES_CONFIG[chosenRole].label}.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao aprovar profissional.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (target: User) => {
    const reason = (reasonDrafts[target.id] || '').trim();
    if (!reason) {
      setFeedback({ type: 'error', msg: 'Informe o motivo da recusa antes de confirmar.' });
      return;
    }

    setBusyId(target.id);
    setFeedback(null);
    try {
      await adminService.rejectProfessionalAndAudit(
        target,
        adminUid,
        adminEmail,
        reason,
        (u, uid, r) => storage.rejectProfessionalVerification(u, uid, r)
      );
      setActionMode(prev => ({ ...prev, [target.id]: null }));
      setFeedback({
        type: 'success',
        msg: `Solicitação de ${target.name} recusada e registrada em auditoria.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao recusar solicitação.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (target: User) => {
    const reason = (reasonDrafts[target.id] || '').trim() || 'Credencial profissional revogada pela administração.';
    setBusyId(target.id);
    setFeedback(null);
    try {
      await adminService.revokeProfessionalAccess(target, adminUid, adminEmail, reason);
      setActionMode(prev => ({ ...prev, [target.id]: null }));
      setFeedback({
        type: 'success',
        msg: `Publicação pública de ${target.name} revogada com sucesso.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao revogar profissional.',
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
            { id: 'pending' as const, label: `Pendentes (${counts.pending})` },
            { id: 'approved' as const, label: `Homologados (${counts.approved})` },
            { id: 'rejected' as const, label: `Recusados (${counts.rejected})` },
            { id: 'all_pros' as const, label: 'Todos' },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors tabular-nums cursor-pointer ${
                filter === tab.id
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
            placeholder="Filtrar por nome, CRP ou e-mail..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
          />
        </div>
      </div>

      {/* Queue List */}
      <div className="space-y-3">
        {candidates.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Nenhum registro encontrado para este filtro.
          </div>
        ) : (
          candidates.map(candidate => {
            const isApproved = isProfessionalRole(candidate.role);
            const activeType: ProfessionalType =
              roleDrafts[candidate.id] ||
              (candidate.requestedRole && candidate.requestedRole !== 'professional'
                ? (candidate.requestedRole as ProfessionalType)
                : undefined) ||
              candidate.professionalType ||
              'psychologist';
            const typeConfig = PROFESSIONAL_TYPES_CONFIG[activeType];
            const credential =
              candidate.crp || candidate.registrationNumber || candidate.ministryOrChurch || 'Não informado';
            const statusText = isApproved
              ? 'Homologado'
              : candidate.verificationStatus === 'rejected'
              ? 'Recusado'
              : 'Aguardando Análise';
            const statusColor = isApproved
              ? 'text-emerald-700 dark:text-emerald-400'
              : candidate.verificationStatus === 'rejected'
              ? 'text-rose-700 dark:text-rose-400'
              : 'text-amber-700 dark:text-amber-400';

            const currentMode = actionMode[candidate.id];

            return (
              <div
                key={candidate.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {candidate.name}
                      </h3>
                      <span className={`text-xs font-semibold ${statusColor}`}>
                        {statusText}
                      </span>
                      {candidate.emailVerified && (
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          · E-mail verificado
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {candidate.email}
                      {candidate.phone ? ` · ${candidate.phone}` : ''}
                      {candidate.city ? ` · ${candidate.city}${candidate.state ? `/${candidate.state}` : ''}` : ''}
                    </p>

                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Especialidade:
                      </span>{' '}
                      {typeConfig.label} ·{' '}
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        Credencial:
                      </span>{' '}
                      <span className="font-mono">{credential}</span>
                      {typeof candidate.hourlyRate === 'number' && (
                        <span className="tabular-nums"> · R$ {candidate.hourlyRate.toFixed(2).replace('.', ',')}</span>
                      )}
                    </p>

                    {candidate.bio && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed pt-1 max-w-3xl">
                        {candidate.bio}
                      </p>
                    )}

                    {candidate.verificationRejectionReason && candidate.verificationStatus === 'rejected' && (
                      <p className="text-xs text-rose-700 dark:text-rose-400 pt-1">
                        Motivo registrado: {candidate.verificationRejectionReason}
                      </p>
                    )}
                  </div>

                  {/* Controls */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2 shrink-0">
                    {!isApproved ? (
                      <>
                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Categoria profissional de ${candidate.name}`}
                            value={activeType}
                            onChange={e =>
                              setRoleDrafts(prev => ({
                                ...prev,
                                [candidate.id]: e.target.value as ProfessionalType,
                              }))
                            }
                            className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                          >
                            <option value="psychologist">Psicólogo(a)</option>
                            <option value="therapist">Terapeuta</option>
                            <option value="psychoanalyst">Psicanalista</option>
                            <option value="pastor">Pastor(a) / Conselheiro(a)</option>
                          </select>
                          <button
                            type="button"
                            disabled={busyId === candidate.id}
                            onClick={() => handleApprove(candidate)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-xs font-semibold text-white transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{busyId === candidate.id ? 'Salvando...' : 'Homologar'}</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setActionMode(prev => ({
                              ...prev,
                              [candidate.id]: prev[candidate.id] === 'reject' ? null : 'reject',
                            }))
                          }
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Recusar Solicitação</span>
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center gap-2">
                        <a
                          href={`/profissional/${encodeURIComponent(candidate.id)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Ver Catálogo</span>
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setActionMode(prev => ({
                              ...prev,
                              [candidate.id]: prev[candidate.id] === 'revoke' ? null : 'revoke',
                            }))
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Revogar</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Inline Rejection / Revocation Reason Box */}
                {currentMode && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={reasonDrafts[candidate.id] || ''}
                      onChange={e =>
                        setReasonDrafts(prev => ({ ...prev, [candidate.id]: e.target.value }))
                      }
                      placeholder={
                        currentMode === 'reject'
                          ? 'Descreva o motivo da recusa (ex: CRP inválido ou incompleto)...'
                          : 'Descreva o motivo da revogação do perfil público...'
                      }
                      className="flex-1 px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-rose-600"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === candidate.id}
                        onClick={() =>
                          currentMode === 'reject'
                            ? handleReject(candidate)
                            : handleRevoke(candidate)
                        }
                        className="px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                      >
                        {currentMode === 'reject' ? 'Confirmar Recusa' : 'Confirmar Revogação'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActionMode(prev => ({ ...prev, [candidate.id]: null }))}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
