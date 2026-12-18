import React, { useState, useEffect } from 'react';
import {
  X,
  Edit3,
  User,
  Phone,
  Mail,
  Calendar,
  FileText,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import {
  ProfessionalPatient,
  ProfessionalPatientStatus,
  UnifiedProfessionalPatient,
} from '../../types/professionalPatient';
import {
  professionalPatientStorage,
  checkDuplicatePatient,
  isValidOptionalEmail,
} from '../../services/professionalPatientStorage';
import { cleanNumeric, maskPhone } from '../../utils/maskUtils';
import { getLocalDateYYYYMMDD } from '../../utils/dateUtils';

interface EditPatientModalProps {
  isOpen: boolean;
  onClose: () => void;
  professionalId: string;
  patient: UnifiedProfessionalPatient;
  existingPatients: UnifiedProfessionalPatient[];
  onPatientUpdated: (patient: ProfessionalPatient) => void;
}

export const EditPatientModal: React.FC<EditPatientModalProps> = ({
  isOpen,
  onClose,
  professionalId,
  patient,
  existingPatients,
  onPatientUpdated,
}) => {
  const [fullName, setFullName] = useState(patient.fullName || '');
  const [phone, setPhone] = useState(patient.phone ? maskPhone(patient.phone) : '');
  const [email, setEmail] = useState(patient.email || '');
  const [birthDate, setBirthDate] = useState(patient.birthDate || '');
  const [notes, setNotes] = useState(patient.notes || '');
  const [status, setStatus] = useState<ProfessionalPatientStatus>(
    patient.status === 'inactive' || patient.status === 'abandoned' ? 'inactive' : 'active'
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const todayStr = getLocalDateYYYYMMDD();

  useEffect(() => {
    if (!isOpen) return;
    setFullName(patient.fullName || '');
    setPhone(patient.phone ? maskPhone(patient.phone) : '');
    setEmail(patient.email || '');
    setBirthDate(patient.birthDate || '');
    setNotes(patient.notes || '');
    setStatus(
      patient.status === 'inactive' || patient.status === 'abandoned' ? 'inactive' : 'active'
    );
    setErrorMsg('');
    setIsSaving(false);
  }, [isOpen, patient]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const trimmedName = fullName.trim();
    const phoneDigits = cleanNumeric(phone);
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setErrorMsg('Por favor, informe o nome completo do paciente.');
      return;
    }

    if (phoneDigits.length < 10) {
      setErrorMsg('Por favor, informe um telefone / WhatsApp válido com DDD (ex.: (11) 99999-9999).');
      return;
    }

    if (trimmedEmail && !isValidOptionalEmail(trimmedEmail)) {
      setErrorMsg('Por favor, informe um endereço de e-mail válido.');
      return;
    }

    const otherPatients = existingPatients.filter(p => p.key !== patient.key);
    const dup = checkDuplicatePatient(
      otherPatients,
      trimmedEmail,
      phoneDigits,
      patient.manualRecordId
    );
    if (dup.duplicate) {
      setErrorMsg(dup.reason || 'Já existe outro paciente cadastrado com este e-mail ou telefone.');
      return;
    }

    setIsSaving(true);
    try {
      let saved: ProfessionalPatient | undefined;
      if (patient.manualRecordId) {
        saved = await professionalPatientStorage.updatePatient(patient.manualRecordId, {
          fullName: trimmedName,
          phone,
          email: trimmedEmail,
          birthDate,
          notes,
          status,
        });
      }

      if (!saved) {
        const preferredId =
          /^[a-zA-Z0-9_.-]{1,128}$/.test(patient.patientId) ? patient.patientId : undefined;
        saved = await professionalPatientStorage.addPatient(
          professionalId,
          {
            fullName: trimmedName,
            phone,
            email: trimmedEmail || undefined,
            birthDate: birthDate || undefined,
            notes: notes.trim() || undefined,
          },
          otherPatients,
          { id: preferredId, status }
        );
      }

      setIsSaving(false);
      onPatientUpdated(saved);
      onClose();
    } catch (err) {
      setIsSaving(false);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar os dados do paciente. Tente novamente.'
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 flex items-start sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-patient-modal-title"
    >
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto max-h-[calc(100dvh-2rem)] flex flex-col transition-colors duration-200">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/90">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-950/70 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-700 dark:text-sky-400 shrink-0">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="edit-patient-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white leading-tight"
              >
                Editar Dados do Paciente
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Atualize as informações cadastrais e observações iniciais.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 overscroll-contain p-6 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span className="font-medium">{errorMsg}</span>
            </div>
          )}

          {/* Nome completo */}
          <div>
            <label
              htmlFor="edit-patient-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Nome completo <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                id="edit-patient-name"
                type="text"
                required
                maxLength={120}
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                placeholder="Ex.: Maria Clara Oliveira"
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600 focus:bg-white dark:focus:bg-slate-900 transition-colors"
                autoFocus
              />
            </div>
          </div>

          {/* Telefone / WhatsApp e E-mail */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="edit-patient-phone"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Telefone / WhatsApp <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  id="edit-patient-phone"
                  type="tel"
                  required
                  inputMode="tel"
                  value={phone}
                  onChange={e => setPhone(maskPhone(e.target.value))}
                  placeholder="(00) 00000-0000"
                  maxLength={15}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white tabular-nums focus:outline-hidden focus:ring-2 focus:ring-sky-600 focus:bg-white dark:focus:bg-slate-900 transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-patient-email"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                E-mail <span className="text-slate-400 font-normal">(opcional)</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  id="edit-patient-email"
                  type="email"
                  maxLength={150}
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="paciente@email.com"
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600 focus:bg-white dark:focus:bg-slate-900 transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Data de nascimento e Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="edit-patient-birthdate"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Data de nascimento <span className="text-slate-400 font-normal">(opcional)</span>
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  id="edit-patient-birthdate"
                  type="date"
                  max={todayStr}
                  value={birthDate}
                  onChange={e => setBirthDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white tabular-nums focus:outline-hidden focus:ring-2 focus:ring-sky-600 focus:bg-white dark:focus:bg-slate-900 transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="edit-patient-status"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Status do cadastro
              </label>
              <select
                id="edit-patient-status"
                value={status}
                onChange={e => setStatus(e.target.value as ProfessionalPatientStatus)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600 focus:bg-white dark:focus:bg-slate-900 transition-colors"
              >
                <option value="active">Ativo</option>
                <option value="inactive">Inativo</option>
              </select>
            </div>
          </div>

          {/* Observações iniciais / notas */}
          <div>
            <label
              htmlFor="edit-patient-notes"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Observações iniciais / notas gerais{' '}
              <span className="text-slate-400 font-normal">(opcional)</span>
            </label>
            <div className="relative">
              <FileText className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <textarea
                id="edit-patient-notes"
                rows={4}
                maxLength={2000}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Ex.: Motivo inicial de busca, horário preferido, encaminhamento, observações administrativas..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600 focus:bg-white dark:focus:bg-slate-900 transition-colors leading-relaxed"
              />
            </div>
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Salvar Alterações</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
