import React, { useState } from 'react';
import { Building2, Star, Trash2, CheckCircle2, AlertCircle, MapPin } from 'lucide-react';
import { ClinicUnit } from '../../types/clinicUnit';
import { PatientTestimonial } from '../../types';
import { adminService } from '../../services/adminService';

interface AdminUnitsModerationSectionProps {
  adminUid: string;
  adminEmail: string;
  clinicUnits: ClinicUnit[];
  testimonials: PatientTestimonial[];
  onRefresh: () => Promise<void>;
}

export const AdminUnitsModerationSection: React.FC<AdminUnitsModerationSectionProps> = ({
  adminUid,
  adminEmail,
  clinicUnits,
  testimonials,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<'units' | 'testimonials'>('units');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const handleDeleteUnit = async (unit: ClinicUnit) => {
    setBusyId(unit.id);
    setFeedback(null);
    try {
      await adminService.deleteClinicUnit(unit, adminUid, adminEmail);
      setConfirmId(null);
      setFeedback({ type: 'success', msg: `Unidade "${unit.tradeName}" removida do sistema.` });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao remover unidade clínica.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTestimonial = async (item: PatientTestimonial) => {
    setBusyId(item.id);
    setFeedback(null);
    try {
      await adminService.deleteTestimonial(item, adminUid, adminEmail);
      setConfirmId(null);
      setFeedback({ type: 'success', msg: 'Avaliação removida pela moderação.' });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Erro ao remover avaliação.',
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

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setSubTab('units');
            setConfirmId(null);
          }}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors tabular-nums cursor-pointer ${
            subTab === 'units'
              ? 'bg-slate-900 dark:bg-sky-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Unidades Clínicas ({clinicUnits.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab('testimonials');
            setConfirmId(null);
          }}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors tabular-nums cursor-pointer ${
            subTab === 'testimonials'
              ? 'bg-slate-900 dark:bg-sky-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          <Star className="w-3.5 h-3.5" />
          <span>Moderação de Avaliações ({testimonials.length})</span>
        </button>
      </div>

      {subTab === 'units' ? (
        <div className="space-y-3">
          {clinicUnits.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhuma unidade clínica física cadastrada até o momento.
            </div>
          ) : (
            clinicUnits.map(unit => (
              <div
                key={unit.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {unit.tradeName}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Razão Social: {unit.legalName} · CNPJ:{' '}
                    <span className="font-mono">{unit.cnpj}</span>
                    {unit.cnesNumber ? ` · CNES: ${unit.cnesNumber}` : ''}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {unit.street}, {unit.number} — {unit.city}/{unit.state} · RT:{' '}
                      {unit.technicalLeadName} ({unit.technicalLeadCrp})
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {confirmId === unit.id ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === unit.id}
                        onClick={() => handleDeleteUnit(unit)}
                        className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                      >
                        {busyId === unit.id ? 'Removendo...' : 'Confirmar Remoção'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(null)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(unit.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remover Unidade</span>
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {testimonials.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhuma avaliação pública registrada até o momento.
            </div>
          ) : (
            testimonials.map(t => (
              <div
                key={t.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {t.patientName}
                    </span>
                    <span className="text-amber-700 dark:text-amber-400 font-semibold tabular-nums font-mono">
                      Nota {t.rating}/5
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums font-mono">
                      {new Date(t.createdAt).toLocaleDateString('pt-BR')}
                    </span>
                    {t.careType && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400">{t.careType}</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">
                    "{t.comment}"
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                    Profissional ID: {t.professionalId}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {confirmId === t.id ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === t.id}
                        onClick={() => handleDeleteTestimonial(t)}
                        className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                      >
                        {busyId === t.id ? 'Excluindo...' : 'Confirmar Exclusão'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmId(null)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(t.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Moderar / Excluir</span>
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
