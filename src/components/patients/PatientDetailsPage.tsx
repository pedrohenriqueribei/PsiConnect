import React, { useState, useMemo, useEffect } from 'react';
import {
  ArrowLeft,
  User,
  Phone,
  Mail,
  Calendar,
  Clock,
  FileText,
  ShieldCheck,
  Edit3,
  CalendarPlus,
  Building2,
  ClipboardList,
  Video,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Lock,
  Trash2,
  X,
  MessageCircle,
  IdCard,
  History,
  Check,
  ChevronDown,
  ChevronUp,
  Send,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { storage } from '../../services/storage';
import {
  professionalPatientStorage,
  buildUnifiedProfessionalPatients,
  normalizeEmail,
} from '../../services/professionalPatientStorage';
import { psychologicalRecordStorage } from '../../services/psychologicalRecordStorage';
import { clinicalFormStorage } from '../../services/clinicalFormStorage';
import { clinicUnitStorage } from '../../services/clinicUnitStorage';
import {
  Appointment,
  MedicalRecord,
  isProfessionalRole,
} from '../../types';
import {
  ProfessionalPatient,
  UnifiedProfessionalPatient,
} from '../../types/professionalPatient';
import { PsychologicalRecord } from '../../types/psychologicalRecord';
import {
  FormDispatch,
  FormSubmission,
  QuestionAnswer,
} from '../../types/clinicalForm';
import {
  cleanNumeric,
  formatDateBR,
  formatDateTimeBR,
  maskCPF,
  maskPhone,
} from '../../utils/maskUtils';
import { EditPatientModal } from './EditPatientModal';

type PatientDetailsTab = 'registration' | 'history' | 'triage';

interface PatientDetailsPageProps {
  patientId: string;
  onBackToList: () => void;
  onOpenRecord: (patientId: string) => void;
  onNewAppointment: () => void;
  onOpenForms?: (patientId: string) => void;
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

const APPOINTMENT_STATUS_MAP: Record<
  Appointment['status'],
  { label: string; className: string }
> = {
  completed: {
    label: 'Realizada',
    className:
      'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  scheduled: {
    label: 'Agendada',
    className:
      'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  },
  in_progress: {
    label: 'Em andamento',
    className:
      'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  cancelled: {
    label: 'Cancelada',
    className:
      'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
};

function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

function calculateAge(birthDateStr?: string): number | null {
  if (!birthDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(birthDateStr)) return null;
  const [y, m, d] = birthDateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  const today = new Date();
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : null;
}

function formatCpfDisplay(raw?: string): string {
  if (!raw) return '';
  const digits = cleanNumeric(raw);
  if (digits.length === 11) return maskCPF(digits);
  return raw.trim();
}

interface UnifiedHistoryItem {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  endTime?: string;
  modality: 'teleconsulta' | 'presencial';
  status: Appointment['status'];
  source: 'appointment' | 'record';
  notes?: string;
  chiefComplaint?: string;
  evolution?: string;
  recommendations?: string;
  emotionalState?: string;
  isSocial?: boolean;
}

const PatientDetailsSkeleton: React.FC = () => (
  <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6 animate-pulse">
    <div className="h-9 w-52 rounded-xl bg-slate-200/80 dark:bg-slate-800" />
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-xs space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-slate-200/80 dark:bg-slate-800 shrink-0" />
          <div className="space-y-2">
            <div className="h-6 w-56 rounded-lg bg-slate-200/80 dark:bg-slate-800" />
            <div className="h-4 w-72 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-28 rounded-xl bg-slate-100 dark:bg-slate-800" />
          <div className="h-9 w-36 rounded-xl bg-slate-200/80 dark:bg-slate-800" />
        </div>
      </div>

      <div className="flex gap-2 border-t border-slate-100 dark:border-slate-800 pt-5">
        <div className="h-10 w-36 rounded-xl bg-slate-200/80 dark:bg-slate-800" />
        <div className="h-10 w-44 rounded-xl bg-slate-100 dark:bg-slate-800/70" />
        <div className="h-10 w-48 rounded-xl bg-slate-100 dark:bg-slate-800/70" />
      </div>
    </div>

    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-xs space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3, 4, 5, 6].map(i => (
          <div
            key={i}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 space-y-2"
          >
            <div className="h-3 w-24 rounded bg-slate-200/70 dark:bg-slate-700" />
            <div className="h-4 w-40 rounded bg-slate-200/90 dark:bg-slate-700/80" />
          </div>
        ))}
      </div>
      <div className="h-24 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800" />
    </div>
  </div>
);

const renderAnswerContent = (ans: QuestionAnswer) => {
  if (ans.questionType === 'likert_scale') {
    const score =
      typeof ans.scaleValue === 'number'
        ? ans.scaleValue
        : typeof ans.value === 'number'
        ? ans.value
        : Number(ans.value);
    const hasScore = Number.isFinite(score);
    const pct = hasScore ? Math.max(0, Math.min(100, (score / 10) * 100)) : 0;
    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-300 font-bold text-xs tabular-nums">
            {hasScore ? `${score} / 10` : String(ans.value ?? '—')}
          </span>
        </div>
        {hasScore && (
          <div className="w-full max-w-xs h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
            <div
              className="h-full rounded-full bg-sky-600 dark:bg-sky-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
      </div>
    );
  }

  if (ans.questionType === 'checkbox' && Array.isArray(ans.value)) {
    if (ans.value.length === 0) {
      return <span className="text-slate-400 italic">Nenhuma opção selecionada</span>;
    }
    return (
      <div className="flex flex-wrap gap-1.5">
        {ans.value.map((item, idx) => (
          <span
            key={idx}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium"
          >
            <Check className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>{String(item)}</span>
          </span>
        ))}
      </div>
    );
  }

  if (ans.questionType === 'yes_no_justification') {
    const isYes =
      ans.value === true ||
      String(ans.value).toLowerCase() === 'sim' ||
      String(ans.value).toLowerCase() === 'true';
    return (
      <div className="space-y-1.5">
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${
            isYes
              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
          }`}
        >
          {isYes ? 'Sim' : 'Não'}
        </span>
        {ans.justification && (
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 rounded-lg p-2.5">
            {ans.justification}
          </p>
        )}
      </div>
    );
  }

  if (ans.value === null || ans.value === undefined || String(ans.value).trim() === '') {
    return <span className="text-slate-400 italic">Sem resposta</span>;
  }

  return (
    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
      {Array.isArray(ans.value) ? ans.value.join(', ') : String(ans.value)}
    </p>
  );
};

export const PatientDetailsPage: React.FC<PatientDetailsPageProps> = ({
  patientId,
  onBackToList,
  onOpenRecord,
  onNewAppointment,
  onOpenForms,
}) => {
  const { user, role, authReady } = useAuth();
  const isProf = isProfessionalRole(role);
  const isPastor =
    user?.professionalType === 'pastor' || user?.role === 'pastor';
  const recordLabel = isPastor ? 'Ficha Pastoral' : 'Prontuário';

  const [activeTab, setActiveTab] = useState<PatientDetailsTab>('registration');
  const [isLoading, setIsLoading] = useState(true);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [expandedSubmissionIds, setExpandedSubmissionIds] = useState<Record<string, boolean>>({});

  // Reactive tenant-scoped stores
  const [appointments, setAppointments] = useState<Appointment[]>(() =>
    user?.id ? storage.getAppointments(user.id, 'psychologist') : []
  );
  const [medicalRecords, setMedicalRecords] = useState<MedicalRecord[]>(() =>
    user?.id ? storage.getMedicalRecords(user.id) : []
  );
  const [manualPatients, setManualPatients] = useState<ProfessionalPatient[]>(() =>
    user?.id ? professionalPatientStorage.getPatientsByProfessional(user.id) : []
  );
  const [psychologicalRecords, setPsychologicalRecords] = useState<PsychologicalRecord[]>(() =>
    user?.id ? psychologicalRecordStorage.getRecordsByProfessional(user.id) : []
  );
  const [allDispatches, setAllDispatches] = useState<FormDispatch[]>(() =>
    user?.id ? clinicalFormStorage.getDispatchesByProfessional(user.id) : []
  );
  const [allSubmissions, setAllSubmissions] = useState<FormSubmission[]>(() =>
    user?.id ? clinicalFormStorage.getSubmissionsByProfessional(user.id) : []
  );

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 4500);
  };

  // Strict auth-gated subscription + direct Firestore verification on mount / route change
  useEffect(() => {
    if (!authReady) return;
    if (!user?.id || !isProf) {
      setIsLoading(false);
      return;
    }

    const profId = user.id;
    let cancelled = false;
    setIsLoading(true);
    setActiveTab('registration');
    setConfirmDelete(false);

    const syncLocal = () => {
      if (cancelled) return;
      setAppointments(storage.getAppointments(profId, 'psychologist'));
      setMedicalRecords(storage.getMedicalRecords(profId));
      setManualPatients(professionalPatientStorage.getPatientsByProfessional(profId));
      setPsychologicalRecords(psychologicalRecordStorage.getRecordsByProfessional(profId));
      setAllDispatches(clinicalFormStorage.getDispatchesByProfessional(profId));
      setAllSubmissions(clinicalFormStorage.getSubmissionsByProfessional(profId));
    };

    syncLocal();

    const unsubStorage = storage.subscribe(syncLocal);
    const unsubManual = professionalPatientStorage.subscribe(all => {
      if (!cancelled) {
        setManualPatients(all.filter(p => p.professionalId === profId));
      }
    });
    const unsubRecords = psychologicalRecordStorage.subscribe(all => {
      if (!cancelled) {
        setPsychologicalRecords(all.filter(r => r.professionalId === profId));
      }
    });
    const unsubForms = clinicalFormStorage.subscribe(() => {
      if (!cancelled) {
        setAllDispatches(clinicalFormStorage.getDispatchesByProfessional(profId));
        setAllSubmissions(clinicalFormStorage.getSubmissionsByProfessional(profId));
      }
    });

    // Direct Firestore queries strictly isolated to authenticated professionalId
    Promise.allSettled([
      storage.fetchAppointmentsForUser(profId, 'psychologist'),
      professionalPatientStorage.fetchPatientByIdSecure(patientId, profId),
    ]).finally(() => {
      if (!cancelled) {
        syncLocal();
        // Allow brief tick for onSnapshot caches to settle cleanly
        window.setTimeout(() => {
          if (!cancelled) {
            setIsLoading(false);
          }
        }, 250);
      }
    });

    return () => {
      cancelled = true;
      unsubStorage();
      unsubManual();
      unsubRecords();
      unsubForms();
    };
  }, [authReady, user?.id, isProf, patientId]);

  const unifiedPatients = useMemo(
    () => buildUnifiedProfessionalPatients(appointments, manualPatients, psychologicalRecords),
    [appointments, manualPatients, psychologicalRecords]
  );

  // Strict lookup ensuring the requested patient belongs to the authenticated professional
  const patient = useMemo(() => {
    if (!user?.id || !isProf || !patientId) return undefined;
    return unifiedPatients.find(
      p => p.patientId === patientId || p.manualRecordId === patientId || p.key === patientId
    );
  }, [unifiedPatients, patientId, user?.id, isProf]);

  const linkedPsychRecord = useMemo(() => {
    if (!user?.id || !patient) return undefined;
    return psychologicalRecords.find(r => {
      if (r.professionalId !== user.id) return false;
      if (patient.recordId && r.id === patient.recordId) return true;
      if (r.patientId === patient.patientId) return true;
      const recEmail = normalizeEmail(r.identification?.email);
      if (patient.email && recEmail && recEmail === normalizeEmail(patient.email)) return true;
      const recPhone = cleanNumeric(r.identification?.phone || '');
      if (patient.phoneDigits.length >= 10 && recPhone.length >= 10 && recPhone === patient.phoneDigits) {
        return true;
      }
      return false;
    });
  }, [psychologicalRecords, patient, user?.id]);

  // Linked clinic unit from professional profile
  const clinicUnit = useMemo(() => {
    if (!user) return undefined;
    if (user.clinicUnit) return user.clinicUnit;
    if (user.clinicUnitId) {
      return clinicUnitStorage.getClinicUnitById(user.clinicUnitId);
    }
    return undefined;
  }, [user]);

  // Chronological appointment / consultation history strictly scoped to logged professional & patient
  const historyItems = useMemo<UnifiedHistoryItem[]>(() => {
    if (!user?.id || !patient) return [];

    const patientEmailNorm = normalizeEmail(patient.email);
    const matchesPatient = (pid?: string, pEmail?: string, pPhone?: string) => {
      if (pid && (pid === patient.patientId || (patient.manualRecordId && pid === patient.manualRecordId))) {
        return true;
      }
      const emailNorm = normalizeEmail(pEmail);
      if (patientEmailNorm && emailNorm && emailNorm === patientEmailNorm) return true;
      const digits = cleanNumeric(pPhone || '');
      if (patient.phoneDigits.length >= 10 && digits.length >= 10 && digits === patient.phoneDigits) {
        return true;
      }
      return false;
    };

    const items: UnifiedHistoryItem[] = [];
    const seenDateTimes = new Set<string>();

    const profAppointments = appointments.filter(
      a => a.psychologistId === user.id && matchesPatient(a.patientId, a.patientEmail, a.patientPhone)
    );

    for (const apt of profAppointments) {
      const medRec = medicalRecords.find(
        m => m.psychologistId === user.id && m.appointmentId === apt.id
      );
      const key = `${apt.date}_${(apt.time || '').slice(0, 5)}`;
      seenDateTimes.add(key);

      items.push({
        id: `apt_${apt.id}`,
        date: apt.date,
        time: apt.time,
        endTime: apt.endTime,
        modality: 'teleconsulta',
        status: apt.status,
        source: 'appointment',
        notes: apt.notesFromPatient,
        chiefComplaint: medRec?.chiefComplaint,
        evolution: medRec?.clinicalEvolution,
        recommendations: medRec?.recommendations,
        isSocial: apt.isSocial,
      });
    }

    if (linkedPsychRecord?.sessions?.length) {
      for (const sess of linkedPsychRecord.sessions) {
        const key = `${sess.date}_${(sess.startTime || '').slice(0, 5)}`;
        if (seenDateTimes.has(key)) continue;

        items.push({
          id: `sess_${sess.id}`,
          date: sess.date,
          time: sess.startTime || '—',
          endTime: sess.endTime,
          modality: sess.modality === 'presencial' ? 'presencial' : 'teleconsulta',
          status: 'completed',
          source: 'record',
          notes: sess.evolutionNotes || sess.summaryContent,
          emotionalState: sess.emotionalState,
        });
      }
    }

    return items.sort((a, b) => {
      const dtA = `${a.date}T${a.time || '00:00'}`;
      const dtB = `${b.date}T${b.time || '00:00'}`;
      return dtB.localeCompare(dtA);
    });
  }, [appointments, medicalRecords, linkedPsychRecord, patient, user?.id]);

  // Triage / clinical forms strictly scoped to logged professional & patient
  const patientSubmissions = useMemo(() => {
    if (!user?.id || !patient) return [];
    const emailNorm = normalizeEmail(patient.email);

    return allSubmissions
      .filter(s => {
        if (s.professionalId !== user.id) return false;
        if (
          s.patientId === patient.patientId ||
          s.submittedByUid === patient.patientId ||
          (patient.manualRecordId && s.patientId === patient.manualRecordId)
        ) {
          return true;
        }
        if (emailNorm && s.patientEmail && normalizeEmail(s.patientEmail) === emailNorm) {
          return true;
        }
        return false;
      })
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  }, [allSubmissions, patient, user?.id]);

  const pendingDispatches = useMemo(() => {
    if (!user?.id || !patient) return [];
    const emailNorm = normalizeEmail(patient.email);

    return allDispatches
      .filter(d => {
        if (d.professionalId !== user.id) return false;
        if (d.status !== 'pending') return false;
        if (
          d.patientId === patient.patientId ||
          (patient.manualRecordId && d.patientId === patient.manualRecordId)
        ) {
          return true;
        }
        if (emailNorm && d.patientEmail && normalizeEmail(d.patientEmail) === emailNorm) {
          return true;
        }
        return false;
      })
      .sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());
  }, [allDispatches, patient, user?.id]);

  // Expand the latest submission by default
  useEffect(() => {
    if (patientSubmissions.length > 0 && Object.keys(expandedSubmissionIds).length === 0) {
      setExpandedSubmissionIds({ [patientSubmissions[0].id]: true });
    }
  }, [patientSubmissions, expandedSubmissionIds]);

  const unreadSubmissionsCount = useMemo(
    () => patientSubmissions.filter(s => !s.isReadByProfessional).length,
    [patientSubmissions]
  );

  const handleToggleSubmission = (id: string) => {
    setExpandedSubmissionIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleMarkSubmissionRead = async (submissionId: string) => {
    if (!user?.id) return;
    await clinicalFormStorage.markSubmissionAsRead(submissionId, user.id);
    showToast('Ficha marcada como lida.');
  };

  const handleDeleteManualPatient = async () => {
    if (!patient?.manualRecordId) return;
    setIsDeleting(true);
    try {
      await professionalPatientStorage.deletePatient(patient.manualRecordId);
      onBackToList();
    } catch {
      showToast('Não foi possível remover o cadastro. Tente novamente.');
      setIsDeleting(false);
    }
  };

  // Loading state
  if (!authReady || isLoading) {
    return <PatientDetailsSkeleton />;
  }

  // Unauthorized or invalid/foreign patient ID
  if (!user || !isProf || !patient) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 sm:p-10 text-center shadow-xs space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto text-slate-500 dark:text-slate-400">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Paciente não encontrado ou sem permissão
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              Não foi possível acessar esta ficha. O endereço informado pode estar incorreto ou este paciente não pertence à sua lista de atendimentos.
            </p>
          </div>
          <div className="pt-1">
            <button
              type="button"
              onClick={onBackToList}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar para Meus Pacientes</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const statusBadge = STATUS_BADGE_MAP[patient.status] || STATUS_BADGE_MAP.active;
  const age = calculateAge(patient.birthDate || linkedPsychRecord?.identification?.birthDate);
  const effectiveBirthDate = patient.birthDate || linkedPsychRecord?.identification?.birthDate;
  const effectiveCpf = formatCpfDisplay(linkedPsychRecord?.identification?.cpf);
  const whatsappDigits = cleanNumeric(patient.phoneDigits || patient.phone || '');
  const whatsappHref =
    whatsappDigits.length >= 10
      ? `https://wa.me/55${whatsappDigits}`
      : undefined;

  const tabs: {
    id: PatientDetailsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
    highlight?: boolean;
  }[] = [
    {
      id: 'registration',
      label: 'Dados Cadastrais',
      icon: User,
    },
    {
      id: 'history',
      label: 'Histórico de Consultas',
      icon: History,
      count: historyItems.length > 0 ? historyItems.length : undefined,
    },
    {
      id: 'triage',
      label: 'Respostas de Triagem / Acolhimento',
      icon: ClipboardList,
      count: patientSubmissions.length > 0 ? patientSubmissions.length : undefined,
      highlight: unreadSubmissionsCount > 0,
    },
  ];

  const clinicAddressParts = clinicUnit
    ? [
        [clinicUnit.street, clinicUnit.number].filter(Boolean).join(', '),
        clinicUnit.neighborhood,
        [clinicUnit.city, clinicUnit.state].filter(Boolean).join(' - '),
      ].filter(Boolean)
    : [];

  const patientRecordAddressParts = linkedPsychRecord?.identification
    ? [
        [
          linkedPsychRecord.identification.street,
          linkedPsychRecord.identification.number,
        ]
          .filter(Boolean)
          .join(', '),
        linkedPsychRecord.identification.complement,
        linkedPsychRecord.identification.neighborhood,
        [
          linkedPsychRecord.identification.city,
          linkedPsychRecord.identification.state,
        ]
          .filter(Boolean)
          .join(' - '),
      ].filter(Boolean)
    : [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6 animate-in fade-in duration-200">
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

      {/* Back Button */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToList}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white shadow-2xs transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para Meus Pacientes</span>
        </button>

        <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
          <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Acesso restrito ao profissional responsável</span>
        </span>
      </div>

      {/* Patient Header Card + Navigation Tabs */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 md:p-8 shadow-xs space-y-6 transition-colors duration-200">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          {/* Identity Summary */}
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="w-16 h-16 rounded-2xl bg-sky-50 dark:bg-sky-950/70 border border-sky-200/80 dark:border-sky-800/80 text-sky-800 dark:text-sky-300 font-bold text-xl flex items-center justify-center shrink-0">
              {getInitials(patient.fullName)}
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white tracking-tight truncate">
                  {patient.fullName}
                </h1>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border shrink-0 ${statusBadge.className}`}
                >
                  {statusBadge.label}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                {patient.phone && (
                  <span className="inline-flex items-center gap-1.5 tabular-nums text-slate-600 dark:text-slate-300">
                    <Phone className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
                    <span>{maskPhone(patient.phone)}</span>
                  </span>
                )}
                {patient.email && (
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 break-all">
                    <Mail className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
                    <span>{patient.email}</span>
                  </span>
                )}
                {historyItems.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>
                      {historyItems.length}{' '}
                      {historyItems.length === 1 ? 'consulta' : 'consultas'}
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Secondary Header Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsEditOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Editar dados</span>
            </button>

            <button
              type="button"
              onClick={onNewAppointment}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
              <span>Novo agendamento</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenRecord(patient.patientId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Abrir {recordLabel}</span>
            </button>
          </div>
        </div>

        {/* Responsive Tab Navigation */}
        <div
          role="tablist"
          aria-label="Seções do paciente"
          className="flex items-center gap-1.5 p-1.5 bg-slate-100/90 dark:bg-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {tabs.map(tab => {
            const IconComp = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-white dark:bg-slate-900 text-sky-800 dark:text-sky-300 shadow-xs border border-slate-200/90 dark:border-slate-700 font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-700/50 border border-transparent'
                }`}
              >
                <IconComp
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-sky-700 dark:text-sky-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold tabular-nums border ${
                      tab.highlight
                        ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                        : isActive
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                        : 'bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border-transparent'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Panel 1: Dados Cadastrais */}
      {activeTab === 'registration' && (
        <div role="tabpanel" className="space-y-6 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 md:p-8 shadow-xs space-y-6">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <User className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  <span>Dados Cadastrais</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Informações básicas de identificação, contato e vínculo do paciente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-xl transition-colors cursor-pointer shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Editar</span>
              </button>
            </div>

            {/* Structured Info Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" />
                  Nome completo
                </span>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {patient.fullName}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5" />
                  Telefone / WhatsApp
                </span>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                    {patient.phone ? maskPhone(patient.phone) : 'Não informado'}
                  </p>
                  {whatsappHref && (
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors shrink-0"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5" />
                  E-mail
                </span>
                <p className="text-sm font-semibold text-slate-900 dark:text-white break-all">
                  {patient.email || 'Não informado'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  Data de nascimento / Idade
                </span>
                <p className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                  {effectiveBirthDate
                    ? `${formatDateBR(effectiveBirthDate)}${
                        age !== null ? ` · ${age} ${age === 1 ? 'ano' : 'anos'}` : ''
                      }`
                    : 'Não informado'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <IdCard className="w-3.5 h-3.5" />
                  CPF / Documento
                </span>
                <p className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                  {effectiveCpf || 'Não informado'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Data de cadastro
                </span>
                <p className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                  {patient.createdAt ? formatDateBR(patient.createdAt) : 'Não informado'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-1 sm:col-span-2 lg:col-span-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  Unidade / Clínica vinculada
                </span>
                {clinicUnit ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {clinicUnit.tradeName || clinicUnit.legalName}
                      </p>
                      {clinicAddressParts.length > 0 && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {clinicAddressParts.join(' · ')}
                        </p>
                      )}
                    </div>
                    {clinicUnit.receptionWhatsapp && (
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        Recepção: {maskPhone(clinicUnit.receptionWhatsapp)}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    {user.city && user.state
                      ? `Atendimento particular · ${user.city} - ${user.state}`
                      : 'Atendimento particular / Teleconsulta'}
                  </p>
                )}
              </div>
            </div>

            {/* Observações iniciais / notas gerais */}
            <div className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                  <span>Observações iniciais / Notas gerais</span>
                </h3>
              </div>

              {patient.notes ? (
                <div className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80">
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {patient.notes}
                  </p>
                </div>
              ) : (
                <div className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/20 text-xs text-slate-500 dark:text-slate-400">
                  Nenhuma observação inicial registrada para este paciente ainda. Use o botão{' '}
                  <button
                    type="button"
                    onClick={() => setIsEditOpen(true)}
                    className="font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Editar dados
                  </button>{' '}
                  para adicionar anotações gerais.
                </div>
              )}
            </div>

            {/* Complementary info from PsychologicalRecord when present */}
            {linkedPsychRecord &&
              (patientRecordAddressParts.length > 0 ||
                linkedPsychRecord.emergencyContact?.name ||
                (linkedPsychRecord.isMinor && linkedPsychRecord.legalGuardian?.name)) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
                  {patientRecordAddressParts.length > 0 && (
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/70 space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5" />
                        Endereço (do {recordLabel})
                      </span>
                      <p className="text-slate-700 dark:text-slate-200 font-medium leading-relaxed">
                        {patientRecordAddressParts.join(', ')}
                      </p>
                      {linkedPsychRecord.identification.zipCode && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          CEP: {linkedPsychRecord.identification.zipCode}
                        </p>
                      )}
                    </div>
                  )}

                  {linkedPsychRecord.emergencyContact?.name && (
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/70 space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Contato de emergência
                      </span>
                      <p className="text-slate-800 dark:text-slate-100 font-semibold">
                        {linkedPsychRecord.emergencyContact.name}
                        {linkedPsychRecord.emergencyContact.relationship
                          ? ` (${linkedPsychRecord.emergencyContact.relationship})`
                          : ''}
                      </p>
                      {linkedPsychRecord.emergencyContact.phonePrimary && (
                        <p className="text-slate-600 dark:text-slate-300 tabular-nums">
                          {maskPhone(linkedPsychRecord.emergencyContact.phonePrimary)}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

            {/* Discrete delete option only for manual-only entries */}
            {patient.manualRecordId && !patient.hasAppointment && !patient.hasRecord && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end">
                {confirmDelete ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Remover este cadastro permanentemente?
                    </span>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={handleDeleteManualPatient}
                      className="px-3 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {isDeleting ? 'Removendo...' : 'Confirmar exclusão'}
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remover cadastro manual</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab Panel 2: Histórico de Consultas */}
      {activeTab === 'history' && (
        <div role="tabpanel" className="space-y-6 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 md:p-8 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  <span>Histórico de Consultas</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Linha cronológica de atendimentos agendados, realizados e cancelados.
                </p>
              </div>
              <button
                type="button"
                onClick={onNewAppointment}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Agendar sessão</span>
              </button>
            </div>

            {historyItems.length === 0 ? (
              <div className="py-14 px-6 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto text-slate-400 dark:text-slate-500">
                  <Calendar className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    Nenhuma consulta registrada ainda
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Quando este paciente realizar agendamentos ou evoluções no {recordLabel.toLowerCase()}, os atendimentos aparecerão aqui em ordem cronológica.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {historyItems.map(item => {
                  const statusInfo =
                    APPOINTMENT_STATUS_MAP[item.status] || APPOINTMENT_STATUS_MAP.scheduled;
                  const isTele = item.modality === 'teleconsulta';

                  return (
                    <div
                      key={item.id}
                      className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:border-slate-300 dark:hover:border-slate-700 transition-colors space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white tabular-nums">
                            <Calendar className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
                            <span>{formatDateBR(item.date)}</span>
                          </span>

                          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 tabular-nums">
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>
                              {item.time}
                              {item.endTime ? ` – ${item.endTime}` : ''}
                            </span>
                          </span>

                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-[11px] font-medium">
                            {isTele ? (
                              <>
                                <Video className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                                <span>Teleconsulta</span>
                              </>
                            ) : (
                              <>
                                <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span>Presencial</span>
                              </>
                            )}
                          </span>

                          {item.isSocial && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                              Vaga social
                            </span>
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-semibold border self-start sm:self-auto shrink-0 ${statusInfo.className}`}
                        >
                          {statusInfo.label}
                        </span>
                      </div>

                      {(item.chiefComplaint ||
                        item.evolution ||
                        item.recommendations ||
                        item.notes ||
                        item.emotionalState) && (
                        <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2 text-xs">
                          {item.emotionalState && (
                            <p className="text-slate-600 dark:text-slate-300">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                Estado emocional observado:{' '}
                              </span>
                              {item.emotionalState}
                            </p>
                          )}
                          {item.chiefComplaint && (
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                Demanda / Queixa:{' '}
                              </span>
                              {item.chiefComplaint}
                            </p>
                          )}
                          {item.evolution && (
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                Observações da sessão:{' '}
                              </span>
                              {item.evolution}
                            </p>
                          )}
                          {item.recommendations && (
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                Orientações:{' '}
                              </span>
                              {item.recommendations}
                            </p>
                          )}
                          {!item.evolution && item.notes && (
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                Observações:{' '}
                              </span>
                              {item.notes}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab Panel 3: Respostas de Triagem / Acolhimento */}
      {activeTab === 'triage' && (
        <div role="tabpanel" className="space-y-6 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 md:p-8 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  <span>Respostas de Triagem / Acolhimento</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Fichas, escalas e formulários de acolhimento respondidos pelo paciente.
                </p>
              </div>
              {onOpenForms && (
                <button
                  type="button"
                  onClick={() => onOpenForms(patient.patientId)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-xl transition-colors cursor-pointer self-start sm:self-auto"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Gerenciar formulários</span>
                </button>
              )}
            </div>

            {pendingDispatches.length > 0 && (
              <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/70 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5" />
                  <span>Aguardando preenchimento ({pendingDispatches.length})</span>
                </span>
                <div className="space-y-1.5">
                  {pendingDispatches.map(d => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200"
                    >
                      <span className="font-semibold">{d.formTitle}</span>
                      <span className="text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
                        Enviado em {formatDateBR(d.sentAt)}
                        {d.deadline ? ` · Prazo: ${formatDateBR(d.deadline)}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {patientSubmissions.length === 0 ? (
              <div className="py-14 px-6 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto text-slate-400 dark:text-slate-500">
                  <ClipboardList className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    Nenhuma ficha de triagem ou acolhimento preenchida até o momento
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Assim que o paciente enviar um formulário de triagem, acolhimento ou acompanhamento, as perguntas e respostas ficarão organizadas aqui.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {patientSubmissions.map(sub => {
                  const isExpanded = Boolean(expandedSubmissionIds[sub.id]);
                  const answers = sub.answers || [];
                  return (
                    <div
                      key={sub.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleSubmission(sub.id)}
                        className="w-full px-5 py-4 bg-slate-50/90 dark:bg-slate-800/60 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                              {sub.formTitle || 'Ficha de Triagem / Acolhimento'}
                            </h3>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                sub.isReadByProfessional
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                              }`}
                            >
                              {sub.isReadByProfessional ? 'Lida' : 'Nova resposta'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Preenchida em {formatDateTimeBR(sub.submittedAt)}
                            {answers.length > 0
                              ? ` · ${answers.length} ${
                                  answers.length === 1 ? 'resposta' : 'respostas'
                                }`
                              : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 text-slate-400">
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="p-5 space-y-4 border-t border-slate-100 dark:border-slate-800">
                          {answers.length === 0 ? (
                            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                              <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              <span>
                                Este envio está protegido por criptografia ponta a ponta e não pôde ser descriptografado neste navegador.
                              </span>
                            </div>
                          ) : (
                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                              {answers.map((ans, idx) => (
                                <div
                                  key={`${sub.id}_${ans.questionId || idx}`}
                                  className="py-3.5 first:pt-0 last:pb-0 space-y-1.5"
                                >
                                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                    <span className="text-slate-400 mr-1.5 tabular-nums">
                                      {idx + 1}.
                                    </span>
                                    {ans.questionTitle}
                                  </p>
                                  <div className="pl-4">{renderAnswerContent(ans)}</div>
                                </div>
                              ))}
                            </div>
                          )}

                          {sub.notesFromProfessional && (
                            <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/70 text-xs text-sky-950 dark:text-sky-200 space-y-1">
                              <span className="font-bold block text-[10px] uppercase tracking-wider text-sky-700 dark:text-sky-400">
                                Anotação do profissional
                              </span>
                              <p className="leading-relaxed whitespace-pre-wrap">
                                {sub.notesFromProfessional}
                              </p>
                            </div>
                          )}

                          {!sub.isReadByProfessional && (
                            <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
                              <button
                                type="button"
                                onClick={() => handleMarkSubmissionRead(sub.id)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-xl transition-colors cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Marcar como lida</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Basic Data Modal */}
      <EditPatientModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        professionalId={user.id}
        patient={patient}
        existingPatients={unifiedPatients}
        onPatientUpdated={() => showToast('Dados cadastrais atualizados com sucesso!')}
      />
    </div>
  );
};
