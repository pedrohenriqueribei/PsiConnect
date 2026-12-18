import React, { useState, useMemo } from 'react';
import {
  ArrowLeft,
  Search,
  Plus,
  Users,
  Phone,
  Mail,
  Calendar,
  CheckCircle2,
  X,
  ShieldCheck,
  Eye,
} from 'lucide-react';
import {
  UnifiedProfessionalPatient,
  ProfessionalPatient,
} from '../../types/professionalPatient';
import { cleanNumeric, formatDateBR, maskPhone } from '../../utils/maskUtils';
import { NewPatientModal } from './NewPatientModal';

interface MyPatientsPageProps {
  professionalId: string;
  patients: UnifiedProfessionalPatient[];
  onBackToDashboard: () => void;
  onViewDetails: (patientId: string) => void;
  onOpenRecord: (patientId: string) => void;
  isPastor?: boolean;
}

const STATUS_BADGE_MAP: Record<
  UnifiedProfessionalPatient['status'],
  { label: string; className: string }
> = {
  active: {
    label: 'Ativo',
    className:
      'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  paused: {
    label: 'Em pausa',
    className:
      'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  discharged: {
    label: 'Alta',
    className:
      'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  },
  inactive: {
    label: 'Inativo',
    className:
      'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
  },
  abandoned: {
    label: 'Inativo',
    className:
      'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
  },
  referred: {
    label: 'Encaminhado',
    className:
      'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
  },
};

function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

export const MyPatientsPage: React.FC<MyPatientsPageProps> = ({
  professionalId,
  patients,
  onBackToDashboard,
  onViewDetails,
  onOpenRecord,
  isPastor = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 4500);
  };

  const filteredPatients = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return patients;
    const queryDigits = cleanNumeric(query);

    return patients.filter(p => {
      const matchName = p.fullName.toLowerCase().includes(query);
      const matchEmail = p.email && p.email.toLowerCase().includes(query);
      const matchPhoneFormatted = p.phone && p.phone.toLowerCase().includes(query);
      const matchPhoneDigits =
        queryDigits.length >= 2 && p.phoneDigits && p.phoneDigits.includes(queryDigits);
      return matchName || matchEmail || matchPhoneFormatted || matchPhoneDigits;
    });
  }, [patients, searchTerm]);

  const handlePatientCreated = (created: ProfessionalPatient) => {
    showToast(`Paciente "${created.fullName}" cadastrado com sucesso!`);
  };

  const recordLabel = isPastor ? 'Ficha Pastoral' : 'Prontuário';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 bg-emerald-50 dark:bg-emerald-950/90 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100 text-xs font-semibold rounded-2xl shadow-lg animate-in fade-in slide-in-from-bottom-4 duration-200"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-emerald-600 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-200 cursor-pointer"
            aria-label="Fechar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Page Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 md:p-8 shadow-xs space-y-6 transition-colors duration-200">
        {/* Header & Primary Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={onBackToDashboard}
              className="mt-0.5 p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0"
              title="Voltar ao Dashboard"
              aria-label="Voltar ao Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-sky-700 dark:text-sky-400" />
                <span>Meus Pacientes</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Gerencie seus pacientes e assessorados cadastrados
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsNewModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 rounded-xl shadow-xs transition-colors cursor-pointer self-start sm:self-auto shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Paciente</span>
          </button>
        </div>

        {/* Search Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Buscar por nome, e-mail ou telefone..."
              className="w-full pl-10 pr-9 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600 focus:bg-white dark:focus:bg-slate-900 transition-colors"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Limpar busca"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {filteredPatients.length}{' '}
            {filteredPatients.length === 1 ? 'paciente cadastrado' : 'pacientes cadastrados'}
            {searchTerm.trim() && patients.length !== filteredPatients.length
              ? ` (de ${patients.length})`
              : ''}
          </span>
        </div>

        {/* Empty States */}
        {patients.length === 0 ? (
          <div className="py-14 px-6 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 border border-sky-100 dark:border-sky-800/80 flex items-center justify-center mx-auto text-sky-700 dark:text-sky-400">
              <Users className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                Nenhum paciente cadastrado ainda
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Pacientes que agendarem com você aparecerão aqui automaticamente, ou você pode cadastrar um novo paciente manualmente.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsNewModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Paciente</span>
            </button>
          </div>
        ) : filteredPatients.length === 0 ? (
          <div className="py-12 px-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 text-center space-y-3">
            <Search className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                Nenhum resultado encontrado
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Não encontramos nenhum paciente para "{searchTerm}".
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
            >
              Limpar busca
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Clean Table */}
            <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Paciente</th>
                    <th className="py-3 px-4">Contato</th>
                    <th className="py-3 px-4">Última consulta</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {filteredPatients.map(patient => {
                    const statusBadge =
                      STATUS_BADGE_MAP[patient.status] || STATUS_BADGE_MAP.active;
                    return (
                      <tr
                        key={patient.key}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/70 text-sky-800 dark:text-sky-300 font-bold text-xs flex items-center justify-center shrink-0">
                              {getInitials(patient.fullName)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 dark:text-white truncate">
                                {patient.fullName}
                              </p>
                              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                {patient.appointmentsCount > 0
                                  ? `${patient.appointmentsCount} ${
                                      patient.appointmentsCount === 1 ? 'sessão' : 'sessões'
                                    }`
                                  : patient.hasManualEntry
                                  ? 'Cadastro manual'
                                  : 'Vinculado'}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5 text-slate-600 dark:text-slate-300">
                            {patient.phone ? (
                              <div className="flex items-center gap-1.5 tabular-nums">
                                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span>{maskPhone(patient.phone)}</span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">Telefone não informado</span>
                            )}
                            {patient.email && (
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="truncate max-w-[220px]">{patient.email}</span>
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 tabular-nums text-slate-600 dark:text-slate-300">
                          {patient.lastAppointmentDate ? (
                            <div className="flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatDateBR(patient.lastAppointmentDate)}</span>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Sem consultas ainda</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border ${statusBadge.className}`}
                          >
                            {statusBadge.label}
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => onViewDetails(patient.patientId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Detalhes</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenRecord(patient.patientId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-lg transition-colors cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>{recordLabel}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Responsive Cards */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {filteredPatients.map(patient => {
                const statusBadge =
                  STATUS_BADGE_MAP[patient.status] || STATUS_BADGE_MAP.active;
                return (
                  <div
                    key={patient.key}
                    className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/70 text-sky-800 dark:text-sky-300 font-bold text-xs flex items-center justify-center shrink-0">
                          {getInitials(patient.fullName)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {patient.fullName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {patient.lastAppointmentDate
                              ? `Última consulta: ${formatDateBR(patient.lastAppointmentDate)}`
                              : 'Sem consultas ainda'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-semibold border shrink-0 ${statusBadge.className}`}
                      >
                        {statusBadge.label}
                      </span>
                    </div>

                    <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {patient.phone && (
                        <div className="flex items-center gap-1.5 tabular-nums">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{maskPhone(patient.phone)}</span>
                        </div>
                      )}
                      {patient.email && (
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{patient.email}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                      <button
                        type="button"
                        onClick={() => onViewDetails(patient.patientId)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Detalhes</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenRecord(patient.patientId)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 rounded-xl cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{recordLabel}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* New Patient Modal */}
      <NewPatientModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        professionalId={professionalId}
        existingPatients={patients}
        onPatientCreated={handlePatientCreated}
      />
    </div>
  );
};
