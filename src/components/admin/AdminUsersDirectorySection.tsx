import React, { useMemo, useState } from 'react';
import {
  Search,
  X,
  UserCheck,
  KeyRound,
  Lock,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  RefreshCw,
  Copy,
  Check,
} from 'lucide-react';
import {
  User,
  isProfessionalRole,
  PROFESSIONAL_TYPES_CONFIG,
  ProfessionalType,
} from '../../types';
import { adminService } from '../../services/adminService';
import { extractMediaId } from '../../services/firebase';
import { MediaImage } from '../MediaImage';

interface AdminUsersDirectorySectionProps {
  adminUid: string;
  adminEmail: string;
  productionUsers: User[];
  onRefresh?: () => Promise<void>;
}

type DirectoryFilter = 'all' | 'patients' | 'professionals' | 'pending' | 'rejected';

function createRandomTempPassword(length = 10): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += charset[bytes[i] % charset.length];
  }
  return out;
}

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
  const [changePasswordBusy, setChangePasswordBusy] = useState(false);
  const [showTempPasswordForm, setShowTempPasswordForm] = useState(false);
  const [tempPasswordInput, setTempPasswordInput] = useState('');
  const [showTempPasswordValue, setShowTempPasswordValue] = useState(false);
  const [tempPasswordBusy, setTempPasswordBusy] = useState(false);
  const [lastSetTempPassword, setLastSetTempPassword] = useState<string | null>(null);
  const [copiedTempPassword, setCopiedTempPassword] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const openInspector = (u: User) => {
    setSelectedUser(u);
    setConfirmResetPassword(false);
    setResetBusy(false);
    setChangePasswordBusy(false);
    setShowTempPasswordForm(false);
    setTempPasswordInput('');
    setShowTempPasswordValue(false);
    setTempPasswordBusy(false);
    setLastSetTempPassword(null);
    setCopiedTempPassword(false);
    setResetFeedback(null);
  };

  const closeInspector = () => {
    setSelectedUser(null);
    setConfirmResetPassword(false);
    setResetBusy(false);
    setChangePasswordBusy(false);
    setShowTempPasswordForm(false);
    setTempPasswordInput('');
    setShowTempPasswordValue(false);
    setTempPasswordBusy(false);
    setLastSetTempPassword(null);
    setCopiedTempPassword(false);
    setResetFeedback(null);
  };

  const handleSendPasswordReset = async () => {
    if (!selectedUser) return;
    setResetBusy(true);
    setResetFeedback(null);
    setLastSetTempPassword(null);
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

  const handleRequestPasswordChange = async () => {
    if (!selectedUser) return;
    setChangePasswordBusy(true);
    setConfirmResetPassword(false);
    setShowTempPasswordForm(false);
    setLastSetTempPassword(null);
    setResetFeedback(null);
    try {
      const updatedUser = await adminService.requestUserPasswordChange(
        selectedUser,
        adminUid,
        adminEmail
      );
      setSelectedUser(updatedUser);
      setResetFeedback({
        type: 'success',
        msg: `Mudança de senha obrigatória ativada para ${selectedUser.name}. Se o usuário estiver conectado, será redirecionado imediatamente; caso contrário, no próximo login.`,
      });
      if (onRefresh) {
        void onRefresh();
      }
    } catch (err) {
      setResetFeedback({
        type: 'error',
        msg:
          err instanceof Error
            ? err.message
            : 'Erro ao solicitar alteração obrigatória de senha.',
      });
    } finally {
      setChangePasswordBusy(false);
    }
  };

  const handleSetTemporaryPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (tempPasswordInput.length < 6 || tempPasswordInput.length > 128) {
      setResetFeedback({
        type: 'error',
        msg: 'A senha temporária deve ter entre 6 e 128 caracteres.',
      });
      return;
    }

    setTempPasswordBusy(true);
    setResetFeedback(null);
    setLastSetTempPassword(null);
    setCopiedTempPassword(false);
    try {
      const updatedUser = await adminService.setUserTemporaryPassword(
        selectedUser,
        tempPasswordInput,
        adminUid,
        adminEmail
      );
      const definedValue = tempPasswordInput;
      setSelectedUser(updatedUser);
      setShowTempPasswordForm(false);
      setTempPasswordInput('');
      setLastSetTempPassword(definedValue);
      setResetFeedback({
        type: 'success',
        msg: `Senha temporária definida para ${selectedUser.email}. Ao entrar com ela, o usuário será redirecionado automaticamente para definir uma nova senha.`,
      });
      if (onRefresh) {
        void onRefresh();
      }
    } catch (err) {
      setResetFeedback({
        type: 'error',
        msg:
          err instanceof Error
            ? err.message
            : 'Erro ao definir senha temporária para o usuário.',
      });
    } finally {
      setTempPasswordBusy(false);
    }
  };

  const handleCopyTempPassword = async () => {
    if (!lastSetTempPassword) return;
    try {
      await navigator.clipboard.writeText(lastSetTempPassword);
      setCopiedTempPassword(true);
      window.setTimeout(() => setCopiedTempPassword(false), 2500);
    } catch {
      // Clipboard access denied by browser permissions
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

  const formatMaritalStatus = (status?: string): string => {
    switch (status) {
      case 'single':
        return 'Solteiro(a)';
      case 'married':
        return 'Casado(a)';
      case 'stable_union':
        return 'União estável';
      case 'divorced':
        return 'Divorciado(a)';
      case 'widowed':
        return 'Viúvo(a)';
      default:
        return status || 'Não informado';
    }
  };

  const formatGenderPreference = (pref?: string): string => {
    switch (pref) {
      case 'female':
        return 'Feminino';
      case 'male':
        return 'Masculino';
      case 'no_preference':
        return 'Sem preferência';
      default:
        return pref || 'Não informado';
    }
  };

  const formatCareCategory = (cat?: string): string => {
    if (cat === 'biblical') return 'Aconselhamento Bíblico';
    if (cat === 'therapy') return 'Terapia';
    if (cat === 'both') return 'Terapia e Aconselhamento Bíblico';
    return cat || 'Não informado';
  };

  const isSafeHttpUrl = (url?: string): boolean => {
    if (!url) return false;
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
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
                      <td
                        role="button"
                        tabIndex={0}
                        onClick={() => openInspector(u)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openInspector(u);
                          }
                        }}
                        title="Clique para exibir todas as informações do usuário"
                        className="py-3 px-4 cursor-pointer hover:bg-sky-50/70 dark:hover:bg-sky-950/30 transition-colors group focus:outline-hidden focus:ring-2 focus:ring-inset focus:ring-sky-600"
                      >
                        <p className="font-semibold text-slate-900 dark:text-white group-hover:text-sky-700 dark:group-hover:text-sky-400 group-hover:underline">
                          {u.name}
                        </p>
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
          <div className="w-full max-w-2xl max-h-[90vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xl flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                {isSafeHttpUrl(selectedUser.avatar) || extractMediaId(selectedUser.avatar) ? (
                  <MediaImage
                    src={selectedUser.avatar}
                    alt={selectedUser.name}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-slate-900 dark:bg-sky-700 text-white font-bold text-sm flex items-center justify-center shrink-0">
                    {(selectedUser.name || selectedUser.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {selectedUser.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {selectedUser.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeInspector}
                aria-label="Fechar detalhes do usuário"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs overflow-y-auto">
              {/* Identificação & Conta */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Identificação e Conta
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">UID</span>
                    <span className="font-mono text-slate-900 dark:text-white break-all">{selectedUser.id}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Categoria / Papel</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {describeAccountRole(selectedUser)}{' '}
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        ({selectedUser.role})
                      </span>
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">E-mail verificado</span>
                    <span className="font-medium text-slate-900 dark:text-white">
                      {selectedUser.emailVerified ? 'Sim' : 'Pendente'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Status de homologação</span>
                    <span className={`font-semibold ${describeVerification(selectedUser).color}`}>
                      {describeVerification(selectedUser).text}
                      {selectedUser.verificationStatus ? ` (${selectedUser.verificationStatus})` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Cadastro</span>
                    <span className="font-mono text-slate-900 dark:text-white">
                      {new Date(selectedUser.joinedAt).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Admin</span>
                    <span className="text-slate-900 dark:text-white">
                      {selectedUser.isAdmin ? 'Sim' : 'Não'}
                    </span>
                  </div>
                  {selectedUser.requestedRole && (
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Papel solicitado</span>
                      <span className="font-mono text-slate-900 dark:text-white">{selectedUser.requestedRole}</span>
                    </div>
                  )}
                  {selectedUser.verifiedAt && (
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Homologado em</span>
                      <span className="font-mono text-slate-900 dark:text-white">
                        {new Date(selectedUser.verifiedAt).toLocaleString('pt-BR')}
                      </span>
                    </div>
                  )}
                  {selectedUser.verifiedBy && (
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block">Homologado por</span>
                      <span className="font-mono text-slate-900 dark:text-white break-all">
                        {selectedUser.verifiedBy}
                      </span>
                    </div>
                  )}
                  {selectedUser.verificationRejectionReason && (
                    <div className="sm:col-span-2">
                      <span className="text-slate-500 dark:text-slate-400 block">Motivo da recusa</span>
                      <span className="text-rose-700 dark:text-rose-400 font-medium">
                        {selectedUser.verificationRejectionReason}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Contato & Localidade */}
              <div className="space-y-2.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Contato e Localização
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Telefone</span>
                    <span className="text-slate-900 dark:text-white">{selectedUser.phone || 'Não informado'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Cidade / UF</span>
                    <span className="text-slate-900 dark:text-white">
                      {selectedUser.city
                        ? `${selectedUser.city}${selectedUser.state ? `/${selectedUser.state}` : ''}`
                        : selectedUser.state || 'Não informado'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Dados Profissionais e Atendimento */}
              {(isProfessionalRole(selectedUser.role) ||
                selectedUser.professionalType ||
                selectedUser.careCategory ||
                selectedUser.crp ||
                selectedUser.registrationNumber ||
                selectedUser.ministryOrChurch ||
                selectedUser.bio ||
                selectedUser.hourlyRate !== undefined ||
                selectedUser.sessionDuration !== undefined ||
                selectedUser.approaches?.length ||
                selectedUser.formations?.length ||
                selectedUser.specializations?.length ||
                selectedUser.clinicalTags?.length ||
                selectedUser.inPersonLocation ||
                selectedUser.clinicUnit ||
                selectedUser.clinicUnitId) && (
                <div className="space-y-2.5">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Dados Profissionais e Atendimento
                  </h4>
                  <div className="space-y-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {selectedUser.professionalType && (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Tipo profissional</span>
                          <span className="text-slate-900 dark:text-white">
                            {PROFESSIONAL_TYPES_CONFIG[selectedUser.professionalType]?.label ||
                              selectedUser.professionalType}
                          </span>
                        </div>
                      )}
                      {selectedUser.careCategory && (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Categoria de cuidado</span>
                          <span className="text-slate-900 dark:text-white">
                            {formatCareCategory(selectedUser.careCategory)}
                          </span>
                        </div>
                      )}
                      {selectedUser.crp && (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">CRP</span>
                          <span className="font-mono text-slate-900 dark:text-white">{selectedUser.crp}</span>
                        </div>
                      )}
                      {selectedUser.registrationNumber && (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Registro profissional</span>
                          <span className="font-mono text-slate-900 dark:text-white">
                            {selectedUser.registrationNumber}
                          </span>
                        </div>
                      )}
                      {selectedUser.ministryOrChurch && (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Ministério / Igreja</span>
                          <span className="text-slate-900 dark:text-white">{selectedUser.ministryOrChurch}</span>
                        </div>
                      )}
                      {selectedUser.hourlyRate !== undefined && (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Valor da sessão</span>
                          <span className="font-mono text-slate-900 dark:text-white">
                            {selectedUser.hourlyRate.toLocaleString('pt-BR', {
                              style: 'currency',
                              currency: 'BRL',
                            })}
                          </span>
                        </div>
                      )}
                      {selectedUser.sessionDuration !== undefined && (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Duração da sessão</span>
                          <span className="text-slate-900 dark:text-white">{selectedUser.sessionDuration} min</span>
                        </div>
                      )}
                      {typeof selectedUser.isAcceptingNewPatients === 'boolean' && (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Novos pacientes</span>
                          <span className="text-slate-900 dark:text-white">
                            {selectedUser.isAcceptingNewPatients ? 'Aceitando novos pacientes' : 'Agenda fechada'}
                          </span>
                        </div>
                      )}
                      {selectedUser.defaultMeetingType && (
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Sala padrão</span>
                          <span className="text-slate-900 dark:text-white">
                            {selectedUser.defaultMeetingType === 'external'
                              ? 'Link externo'
                              : 'Sala virtual nativa PsiConnect'}
                          </span>
                        </div>
                      )}
                      {selectedUser.externalMeetingUrl && (
                        <div className="sm:col-span-2">
                          <span className="text-slate-500 dark:text-slate-400 block">URL de atendimento externo</span>
                          {isSafeHttpUrl(selectedUser.externalMeetingUrl) ? (
                            <a
                              href={selectedUser.externalMeetingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sky-700 dark:text-sky-400 underline break-all"
                            >
                              {selectedUser.externalMeetingUrl}
                            </a>
                          ) : (
                            <span className="font-mono text-slate-900 dark:text-white break-all">
                              {selectedUser.externalMeetingUrl}
                            </span>
                          )}
                        </div>
                      )}
                      {(selectedUser.clinicUnit?.tradeName ||
                        selectedUser.clinicUnit?.legalName ||
                        selectedUser.clinicUnitId) && (
                        <div className="sm:col-span-2">
                          <span className="text-slate-500 dark:text-slate-400 block">Unidade / Clínica vinculada</span>
                          <span className="text-slate-900 dark:text-white">
                            {selectedUser.clinicUnit?.tradeName ||
                              selectedUser.clinicUnit?.legalName ||
                              selectedUser.clinicUnitId}
                          </span>
                        </div>
                      )}
                    </div>

                    {selectedUser.approaches && selectedUser.approaches.length > 0 && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block mb-1">Abordagens</span>
                        <p className="text-slate-900 dark:text-white">{selectedUser.approaches.join(', ')}</p>
                      </div>
                    )}
                    {selectedUser.formations && selectedUser.formations.length > 0 && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block mb-1">Formações</span>
                        <p className="text-slate-900 dark:text-white">{selectedUser.formations.join(', ')}</p>
                      </div>
                    )}
                    {selectedUser.specializations && selectedUser.specializations.length > 0 && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block mb-1">Especializações</span>
                        <p className="text-slate-900 dark:text-white">{selectedUser.specializations.join(', ')}</p>
                      </div>
                    )}
                    {selectedUser.clinicalTags && selectedUser.clinicalTags.length > 0 && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block mb-1">Áreas de experiência clínica</span>
                        <p className="text-slate-900 dark:text-white">{selectedUser.clinicalTags.join(', ')}</p>
                      </div>
                    )}
                    {((selectedUser.onlineTools && selectedUser.onlineTools.length > 0) ||
                      (selectedUser.customOnlineTools && selectedUser.customOnlineTools.length > 0)) && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block mb-1">Recursos de atendimento online</span>
                        <p className="text-slate-900 dark:text-white">
                          {[...(selectedUser.onlineTools || []), ...(selectedUser.customOnlineTools || [])].join(', ')}
                        </p>
                      </div>
                    )}
                    {selectedUser.inPersonLocation && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                        <span className="text-slate-500 dark:text-slate-400 block mb-1">Atendimento presencial</span>
                        <p className="text-slate-900 dark:text-white">
                          {selectedUser.inPersonLocation.enabled ? 'Ativo' : 'Desativado'}
                          {selectedUser.inPersonLocation.placeName ? ` — ${selectedUser.inPersonLocation.placeName}` : ''}
                        </p>
                        {(selectedUser.inPersonLocation.street || selectedUser.inPersonLocation.city) && (
                          <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                            {[
                              selectedUser.inPersonLocation.street,
                              selectedUser.inPersonLocation.number,
                              selectedUser.inPersonLocation.complement,
                              selectedUser.inPersonLocation.neighborhood,
                              selectedUser.inPersonLocation.city &&
                                `${selectedUser.inPersonLocation.city}${selectedUser.inPersonLocation.state ? `/${selectedUser.inPersonLocation.state}` : ''}`,
                              selectedUser.inPersonLocation.zipCode,
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                        )}
                      </div>
                    )}
                    {selectedUser.professionalReferences && selectedUser.professionalReferences.length > 0 && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                        <span className="text-slate-500 dark:text-slate-400 block mb-1">
                          Referências profissionais ({selectedUser.professionalReferences.length})
                        </span>
                        <ul className="space-y-1 text-slate-900 dark:text-white">
                          {selectedUser.professionalReferences.map(ref => (
                            <li key={ref.id}>
                              {ref.name} — {ref.roleOrTitle}
                              {ref.institutionOrCrp ? ` (${ref.institutionOrCrp})` : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {selectedUser.galleryPhotos && selectedUser.galleryPhotos.length > 0 && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Fotos de galeria</span>
                        <span className="text-slate-900 dark:text-white">
                          {selectedUser.galleryPhotos.length} foto(s) cadastrada(s)
                        </span>
                      </div>
                    )}
                    {selectedUser.bio && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                        <span className="text-slate-500 dark:text-slate-400 block mb-1">Biografia</span>
                        <p className="text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                          {selectedUser.bio}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Perfil de Matching (Paciente / Profissional) */}
              {(selectedUser.patientProfile || selectedUser.professionalProfile) && (
                <div className="space-y-2.5">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Perfil de Afinidade e Matching
                  </h4>
                  <div className="space-y-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                    {selectedUser.patientProfile && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Faixa etária</span>
                          <span className="text-slate-900 dark:text-white">
                            {selectedUser.patientProfile.ageGroup}
                            {selectedUser.patientProfile.approximateAge
                              ? ` (${selectedUser.patientProfile.approximateAge} anos)`
                              : ''}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Estado civil</span>
                          <span className="text-slate-900 dark:text-white">
                            {formatMaritalStatus(selectedUser.patientProfile.maritalStatus)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Filhos</span>
                          <span className="text-slate-900 dark:text-white">
                            {selectedUser.patientProfile.hasChildren ? 'Sim' : 'Não'}
                            {selectedUser.patientProfile.childrenDetails
                              ? ` — ${selectedUser.patientProfile.childrenDetails}`
                              : ''}
                          </span>
                        </div>
                        {selectedUser.patientProfile.preferredCareCategory && (
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Preferência de cuidado</span>
                            <span className="text-slate-900 dark:text-white">
                              {formatCareCategory(selectedUser.patientProfile.preferredCareCategory)}
                            </span>
                          </div>
                        )}
                        {selectedUser.patientProfile.preferredGender && (
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Preferência de gênero</span>
                            <span className="text-slate-900 dark:text-white">
                              {formatGenderPreference(selectedUser.patientProfile.preferredGender)}
                            </span>
                          </div>
                        )}
                        {selectedUser.patientProfile.reasonsForCare?.length > 0 && (
                          <div className="sm:col-span-2">
                            <span className="text-slate-500 dark:text-slate-400 block">Motivos da busca</span>
                            <span className="text-slate-900 dark:text-white">
                              {selectedUser.patientProfile.reasonsForCare.join(', ')}
                            </span>
                          </div>
                        )}
                        {selectedUser.patientProfile.personalNote && (
                          <div className="sm:col-span-2">
                            <span className="text-slate-500 dark:text-slate-400 block">Relato pessoal</span>
                            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                              {selectedUser.patientProfile.personalNote}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {selectedUser.professionalProfile && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <span className="text-slate-500 dark:text-slate-400 block">Faixa etária</span>
                          <span className="text-slate-900 dark:text-white">
                            {selectedUser.professionalProfile.ageGroup}
                            {selectedUser.professionalProfile.approximateAge
                              ? ` (${selectedUser.professionalProfile.approximateAge} anos)`
                              : ''}
                          </span>
                        </div>
                        {selectedUser.professionalProfile.maritalStatus && (
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Estado civil</span>
                            <span className="text-slate-900 dark:text-white">
                              {formatMaritalStatus(selectedUser.professionalProfile.maritalStatus)}
                            </span>
                          </div>
                        )}
                        {typeof selectedUser.professionalProfile.yearsOfExperience === 'number' && (
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Anos de experiência</span>
                            <span className="text-slate-900 dark:text-white">
                              {selectedUser.professionalProfile.yearsOfExperience} ano(s)
                            </span>
                          </div>
                        )}
                        {typeof selectedUser.professionalProfile.hasChildren === 'boolean' && (
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Filhos</span>
                            <span className="text-slate-900 dark:text-white">
                              {selectedUser.professionalProfile.hasChildren ? 'Sim' : 'Não'}
                            </span>
                          </div>
                        )}
                        {selectedUser.professionalProfile.affinityTags?.length > 0 && (
                          <div className="sm:col-span-2">
                            <span className="text-slate-500 dark:text-slate-400 block">Tags de afinidade</span>
                            <span className="text-slate-900 dark:text-white">
                              {selectedUser.professionalProfile.affinityTags.join(', ')}
                            </span>
                          </div>
                        )}
                        {selectedUser.professionalProfile.preferredPatientAgeGroups &&
                          selectedUser.professionalProfile.preferredPatientAgeGroups.length > 0 && (
                            <div className="sm:col-span-2">
                              <span className="text-slate-500 dark:text-slate-400 block">
                                Faixas etárias de atendimento
                              </span>
                              <span className="text-slate-900 dark:text-white">
                                {selectedUser.professionalProfile.preferredPatientAgeGroups.join(', ')}
                              </span>
                            </div>
                          )}
                        {selectedUser.professionalProfile.welcomeIntro && (
                          <div className="sm:col-span-2">
                            <span className="text-slate-500 dark:text-slate-400 block">Mensagem de boas-vindas</span>
                            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                              {selectedUser.professionalProfile.welcomeIntro}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                {resetFeedback && (
                  <div
                    className={`p-3 rounded-lg border text-xs font-medium space-y-2 ${
                      resetFeedback.type === 'success'
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                        : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {resetFeedback.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <span>{resetFeedback.msg}</span>
                    </div>
                    {lastSetTempPassword && resetFeedback.type === 'success' && (
                      <div className="flex items-center justify-between gap-2 bg-white/80 dark:bg-slate-900/70 border border-emerald-200 dark:border-emerald-800 rounded-md px-2.5 py-1.5">
                        <div className="text-[11px] font-mono text-slate-900 dark:text-white break-all">
                          Senha temporária: <strong className="select-all">{lastSetTempPassword}</strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyTempPassword()}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-[11px] font-semibold text-white shrink-0 cursor-pointer"
                        >
                          {copiedTempPassword ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Copiada</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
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
                ) : showTempPasswordForm ? (
                  <form
                    onSubmit={e => void handleSetTemporaryPassword(e)}
                    className="p-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 space-y-2.5"
                  >
                    <div className="space-y-1">
                      <p className="text-indigo-950 dark:text-indigo-100 font-semibold text-xs">
                        Definir senha temporária para {selectedUser.name}
                      </p>
                      <p className="text-[11px] text-indigo-800 dark:text-indigo-300 leading-relaxed">
                        O usuário poderá entrar usando esta senha temporária e será redirecionado imediatamente para escolher uma nova senha.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showTempPasswordValue ? 'text' : 'password'}
                          required
                          minLength={6}
                          maxLength={128}
                          autoComplete="new-password"
                          value={tempPasswordInput}
                          onChange={e => setTempPasswordInput(e.target.value)}
                          placeholder="Mínimo 6 caracteres"
                          className="w-full pl-3 pr-9 py-1.5 text-xs bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-indigo-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowTempPasswordValue(v => !v)}
                          className="absolute right-2 top-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 cursor-pointer"
                          aria-label={showTempPasswordValue ? 'Ocultar senha temporária' : 'Mostrar senha temporária'}
                        >
                          {showTempPasswordValue ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={tempPasswordBusy}
                        onClick={() => {
                          setTempPasswordInput(createRandomTempPassword(10));
                          setShowTempPasswordValue(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 text-xs font-medium text-indigo-800 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Gerar</span>
                      </button>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={tempPasswordBusy}
                        onClick={() => {
                          setShowTempPasswordForm(false);
                          setTempPasswordInput('');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={tempPasswordBusy || tempPasswordInput.length < 6}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>{tempPasswordBusy ? 'Salvando...' : 'Confirmar Senha Temporária'}</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="space-y-0.5">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        Acesso e segurança da conta
                      </span>
                      {selectedUser.mustChangePassword && (
                        <span className="inline-block text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                          Alteração de senha obrigatória pendente
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap justify-end">
                      <button
                        type="button"
                        disabled={resetBusy || changePasswordBusy || tempPasswordBusy || !selectedUser.email}
                        onClick={() => {
                          setResetFeedback(null);
                          setLastSetTempPassword(null);
                          setConfirmResetPassword(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold text-amber-800 dark:text-amber-300 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Resetar Senha</span>
                      </button>
                      <button
                        type="button"
                        disabled={resetBusy || changePasswordBusy || tempPasswordBusy}
                        onClick={() => void handleRequestPasswordChange()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-xs font-semibold text-sky-800 dark:text-sky-300 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>{changePasswordBusy ? 'Redirecionando...' : 'Mudar senha'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={resetBusy || changePasswordBusy || tempPasswordBusy || !selectedUser.email}
                        onClick={() => {
                          setResetFeedback(null);
                          setLastSetTempPassword(null);
                          setTempPasswordInput(createRandomTempPassword(10));
                          setShowTempPasswordValue(true);
                          setShowTempPasswordForm(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-xs font-semibold text-indigo-800 dark:text-indigo-300 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Senha temporária</span>
                      </button>
                    </div>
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
