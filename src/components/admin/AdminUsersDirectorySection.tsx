import React, { useMemo, useState } from 'react';
import { Search, X, UserCheck, KeyRound, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  User,
  isProfessionalRole,
  PROFESSIONAL_TYPES_CONFIG,
  ProfessionalType,
} from '../../types';
import { adminService } from '../../services/adminService';

interface AdminUsersDirectorySectionProps {
  adminUid: string;
  adminEmail: string;
  productionUsers: User[];
  onRefresh?: () => Promise<void>;
}

type DirectoryFilter = 'all' | 'patients' | 'professionals' | 'pending' | 'rejected';

export const AdminUsersDirectorySection: React.FC<AdminUsersDirectorySectionProps> = ({
  adminUid,
  adminEmail,
  productionUsers,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<DirectoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [confirmResetPassword, setConfirmResetPassword] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const openInspector = (u: User) => {
    setSelectedUser(u);
    setConfirmResetPassword(false);
    setResetBusy(false);
    setResetFeedback(null);
  };

  const closeInspector = () => {
    setSelectedUser(null);
    setConfirmResetPassword(false);
    setResetBusy(false);
    setResetFeedback(null);
  };

  const handleSendPasswordReset = async () => {
    if (!selectedUser) return;
    setResetBusy(true);
    setResetFeedback(null);
    try {
      await adminService.sendUserPasswordReset(selectedUser, adminUid, adminEmail);
      setConfirmResetPassword(false);
      setResetFeedback({
        type: 'success',
        msg: `E-mail de redefinição de senha enviado para ${selectedUser.email}.`,
      });
      if (onRefresh) {
        void onRefresh();
      }
    } catch (err) {
      setResetFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao enviar e-mail de redefinição de senha.',
      });
    } finally {
      setResetBusy(false);
    }
  };

  const summary = useMemo(() => {
    const professionals = productionUsers.filter(u => isProfessionalRole(u.role)).length;
    const pending = productionUsers.filter(
      u => !isProfessionalRole(u.role) && u.verificationStatus === 'pending'
    ).length;
    const rejected = productionUsers.filter(u => u.verificationStatus === 'rejected').length;
    const patients = productionUsers.filter(
      u => !isProfessionalRole(u.role) && u.verificationStatus !== 'pending'
    ).length;
    return {
      total: productionUsers.length,
      patients,
      professionals,
      pending,
      rejected,
    };
  }, [productionUsers]);

  const filteredUsers = useMemo(() => {
    const byTab = productionUsers.filter(u => {
      if (filter === 'patients') {
        return !isProfessionalRole(u.role) && u.verificationStatus !== 'pending';
      }
      if (filter === 'professionals') {
        return isProfessionalRole(u.role);
      }
      if (filter === 'pending') {
        return !isProfessionalRole(u.role) && u.verificationStatus === 'pending';
      }
      if (filter === 'rejected') {
        return u.verificationStatus === 'rejected';
      }
      return true;
    });

    const q = searchQuery.trim().toLowerCase();
    if (!q) return byTab;
    return byTab.filter(u =>
      [u.name, u.email, u.phone || '', u.crp || '', u.registrationNumber || '', u.city || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [productionUsers, filter, searchQuery]);

  const describeAccountRole = (u: User): string => {
    if (isProfessionalRole(u.role)) {
      const pType = (u.professionalType || u.role) as ProfessionalType;
      return PROFESSIONAL_TYPES_CONFIG[pType]?.label || 'Profissional';
    }
    if (u.verificationStatus === 'pending') {
      return 'Solicitante Profissional';
    }
    return 'Paciente';
  };

  const describeVerification = (u: User): { text: string; color: string } => {
    if (isProfessionalRole(u.role)) {
      return { text: 'Homologado', color: 'text-emerald-700 dark:text-emerald-400' };
    }
    if (u.verificationStatus === 'pending') {
      return { text: 'Pendente', color: 'text-amber-700 dark:text-amber-400' };
    }
    if (u.verificationStatus === 'rejected') {
      return { text: 'Recusado', color: 'text-rose-700 dark:text-rose-400' };
    }
    return { text: 'Conta padrão', color: 'text-slate-500 dark:text-slate-400' };
  };

  return (
    <div className="space-y-5">
      {/* Compact Stats Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 tabular-nums">
          <span>
            <strong className="font-mono text-slate-900 dark:text-white">{summary.total}</strong>{' '}
            <span className="text-slate-500 dark:text-slate-400">Contas em produção</span>
          </span>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span>
            <strong className="font-mono text-slate-900 dark:text-white">{summary.patients}</strong>{' '}
            <span className="text-slate-500 dark:text-slate-400">Pacientes</span>
          </span>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span>
            <strong className="font-mono text-slate-900 dark:text-white">{summary.professionals}</strong>{' '}
            <span className="text-slate-500 dark:text-slate-400">Profissionais</span>
          </span>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span>
            <strong className="font-mono text-amber-700 dark:text-amber-400">{summary.pending}</strong>{' '}
            <span className="text-slate-500 dark:text-slate-400">Em análise</span>
          </span>
        </div>
        <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
          <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          Contas administrativas isoladas nunca aparecem neste diretório
        </span>
      </div>

      {/* Filters & Search */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all' as const, label: `Todos (${summary.total})` },
            { id: 'patients' as const, label: `Pacientes (${summary.patients})` },
            { id: 'professionals' as const, label: `Profissionais (${summary.professionals})` },
            { id: 'pending' as const, label: `Em Análise (${summary.pending})` },
            { id: 'rejected' as const, label: `Recusados (${summary.rejected})` },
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
            placeholder="Buscar por nome, e-mail, telefone ou CRP..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
          />
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Conta</th>
                <th className="py-3 px-4">Perfil</th>
                <th className="py-3 px-4">Contato & Localidade</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Cadastro</th>
                <th className="py-3 px-4 text-right">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    Nenhuma conta encontrada para os critérios selecionados.
                  </td>
                </tr>
              ) : (
                filteredUsers.map(u => {
                  const statusMeta = describeVerification(u);
                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{u.name}</p>
                        <p className="text-slate-500 dark:text-slate-400">{u.email}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-800 dark:text-slate-200">
                          {describeAccountRole(u)}
                        </p>
                        {(u.crp || u.registrationNumber) && (
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {u.crp || u.registrationNumber}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        <p>{u.phone || 'Sem telefone'}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {u.city ? `${u.city}${u.state ? `/${u.state}` : ''}` : 'Localidade não informada'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`font-semibold ${statusMeta.color}`}>{statusMeta.text}</span>
                      </td>
                      <td className="py-3 px-4 tabular-nums font-mono text-slate-500 dark:text-slate-400">
                        {new Date(u.joinedAt).toLocaleDateString('pt-BR')}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openInspector(u)}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          Inspecionar
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspector Modal */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget) closeInspector();
          }}
        >
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {selectedUser.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{selectedUser.email}</p>
              </div>
              <button
                type="button"
                onClick={closeInspector}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">UID</span>
                  <span className="font-mono text-slate-900 dark:text-white break-all">{selectedUser.id}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Categoria</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {describeAccountRole(selectedUser)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">E-mail verificado</span>
                  <span className="text-slate-900 dark:text-white">
                    {selectedUser.emailVerified ? 'Sim' : 'Pendente'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Cadastro</span>
                  <span className="font-mono text-slate-900 dark:text-white">
                    {new Date(selectedUser.joinedAt).toLocaleString('pt-BR')}
                  </span>
                </div>
              </div>
              {(selectedUser.crp || selectedUser.registrationNumber || selectedUser.ministryOrChurch) && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400 block">Credencial / Ministério</span>
                  <span className="font-mono text-slate-900 dark:text-white">
                    {selectedUser.crp || selectedUser.registrationNumber || selectedUser.ministryOrChurch}
                  </span>
                </div>
              )}
              {selectedUser.bio && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-slate-500 dark:text-slate-400 block mb-1">Biografia</span>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{selectedUser.bio}</p>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                {resetFeedback && (
                  <div
                    className={`p-3 rounded-lg border text-xs font-medium flex items-center gap-2 ${
                      resetFeedback.type === 'success'
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                        : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                    }`}
                  >
                    {resetFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{resetFeedback.msg}</span>
                  </div>
                )}

                {confirmResetPassword ? (
                  <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2.5">
                    <p className="text-amber-900 dark:text-amber-200 leading-relaxed">
                      Enviar link oficial de redefinição de senha para{' '}
                      <strong className="font-semibold break-all">{selectedUser.email}</strong>?
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={resetBusy}
                        onClick={() => setConfirmResetPassword(false)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={resetBusy}
                        onClick={() => void handleSendPasswordReset()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>{resetBusy ? 'Enviando...' : 'Confirmar Envio'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-slate-500 dark:text-slate-400">
                      Acesso e segurança da conta
                    </span>
                    <button
                      type="button"
                      disabled={resetBusy || !selectedUser.email}
                      onClick={() => {
                        setResetFeedback(null);
                        setConfirmResetPassword(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold text-amber-800 dark:text-amber-300 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Resetar Senha</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
