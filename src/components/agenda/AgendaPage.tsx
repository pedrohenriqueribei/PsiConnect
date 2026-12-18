import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  FileText,
  Lock,
  MapPin,
  Plus,
  Trash2,
  Unlock,
  User as UserIcon,
  Video,
  X,
} from 'lucide-react';
import {
  AGENDA_SERVICE_OPTIONS,
  AgendaModality,
  AgendaPeriodView,
  AgendaSlotItem,
  AgendaStatusFilter,
} from '../../types/agenda';
import { isProfessionalRole } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { storage } from '../../services/storage';
import { addLocalDaysYYYYMMDD, formatDateBR, getLocalDateYYYYMMDD } from '../../utils/dateUtils';

interface AgendaPageProps {
  embedded?: boolean;
  professionalName?: string;
}

const STORAGE_KEY = 'psiconnect_agenda_items_v1';

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const WEEKDAY_FULL = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];
const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

function parseLocalDate(yyyyMmDd: string): Date {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatLongDayPTBR(yyyyMmDd: string): string {
  const d = parseLocalDate(yyyyMmDd);
  const weekday = WEEKDAY_FULL[d.getDay()];
  const day = d.getDate();
  const month = MONTH_NAMES[d.getMonth()];
  const year = d.getFullYear();
  return `${weekday}, ${day} de ${month} de ${year}`;
}

function getWeekDays(anchorDateStr: string): string[] {
  const d = parseLocalDate(anchorDateStr);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMonday);
  return Array.from({ length: 7 }, (_, i) => addLocalDaysYYYYMMDD(i, monday));
}

function formatWeekRangePTBR(weekDays: string[]): string {
  if (weekDays.length < 7) return '';
  const start = parseLocalDate(weekDays[0]);
  const end = parseLocalDate(weekDays[6]);
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const sameYear = start.getFullYear() === end.getFullYear();

  if (sameMonth) {
    return `${start.getDate()} – ${end.getDate()} de ${MONTH_NAMES[end.getMonth()]} de ${end.getFullYear()}`;
  }
  if (sameYear) {
    return `${start.getDate()} de ${MONTH_NAMES[start.getMonth()]} – ${end.getDate()} de ${MONTH_NAMES[end.getMonth()]} de ${end.getFullYear()}`;
  }
  return `${formatDateBR(weekDays[0])} – ${formatDateBR(weekDays[6])}`;
}

function addMinutesToTime(timeStr: string, minutesToAdd: number): string {
  const [h, m] = timeStr.split(':').map(Number);
  const total = (h || 0) * 60 + (m || 0) + minutesToAdd;
  const clamped = Math.max(0, Math.min(23 * 60 + 59, total));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function sortByStartTime(a: AgendaSlotItem, b: AgendaSlotItem): number {
  return a.startTime.localeCompare(b.startTime);
}

function loadAgendaItems(): AgendaSlotItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AgendaSlotItem[];
      if (Array.isArray(parsed)) {
        return parsed.filter(item => item && typeof item.id === 'string' && !item.id.startsWith('mock-'));
      }
    }
  } catch {
    // Fallback to empty agenda
  }
  return [];
}

export const AgendaPage: React.FC<AgendaPageProps> = ({
  embedded = false,
  professionalName,
}) => {
  const { user } = useAuth();
  const isProf = Boolean(user && isProfessionalRole(user.role));
  const todayStr = useMemo(() => getLocalDateYYYYMMDD(), []);

  const [items, setItems] = useState<AgendaSlotItem[]>(() => loadAgendaItems());
  const [firestoreAppointments, setFirestoreAppointments] = useState(() =>
    user && isProfessionalRole(user.role) ? storage.getAppointments(user.id, 'psychologist') : []
  );
  const [availabilitySlots, setAvailabilitySlots] = useState(() =>
    user && isProfessionalRole(user.role) ? storage.getAvailabilitySlots(user.id) : []
  );
  const [confirmedFirestoreIds, setConfirmedFirestoreIds] = useState<Record<string, boolean>>({});
  const [periodView, setPeriodView] = useState<AgendaPeriodView>('day');
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [statusFilter, setStatusFilter] = useState<AgendaStatusFilter>('all');

  useEffect(() => {
    if (!user || !isProf) {
      setFirestoreAppointments([]);
      setAvailabilitySlots([]);
      return;
    }
    const sync = () => {
      setFirestoreAppointments(storage.getAppointments(user.id, 'psychologist'));
      setAvailabilitySlots(storage.getAvailabilitySlots(user.id));
    };
    sync();
    const unsub = storage.subscribe(sync);
    return () => unsub();
  }, [user, isProf]);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Active modals
  const [selectedScheduledItem, setSelectedScheduledItem] = useState<AgendaSlotItem | null>(null);
  const [selectedAvailableSlot, setSelectedAvailableSlot] = useState<AgendaSlotItem | null>(null);
  const [selectedCompletedItem, setSelectedCompletedItem] = useState<AgendaSlotItem | null>(null);
  const [selectedBlockedSlot, setSelectedBlockedSlot] = useState<AgendaSlotItem | null>(null);

  // New appointment modal state
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [replacingSlotId, setReplacingSlotId] = useState<string | null>(null);
  const [formClientName, setFormClientName] = useState('');
  const [formClientPhone, setFormClientPhone] = useState('');
  const [formService, setFormService] = useState(AGENDA_SERVICE_OPTIONS[0]);
  const [formDate, setFormDate] = useState(todayStr);
  const [formStartTime, setFormStartTime] = useState('10:00');
  const [formEndTime, setFormEndTime] = useState('10:50');
  const [formModality, setFormModality] = useState<AgendaModality>('online');
  const [formConfirmed, setFormConfirmed] = useState(false);
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Sub-actions inside modals
  const [rescheduleMode, setRescheduleMode] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState(todayStr);
  const [rescheduleStart, setRescheduleStart] = useState('09:00');
  const [rescheduleEnd, setRescheduleEnd] = useState('09:50');
  const [completeMode, setCompleteMode] = useState(false);
  const [completeNotes, setCompleteNotes] = useState('');
  const [cancelConfirmMode, setCancelConfirmMode] = useState(false);

  // Block slot reason state
  const [blockReasonInput, setBlockReasonInput] = useState('Compromisso pessoal');

  // Edit completed notes state
  const [editingCompletedNotes, setEditingCompletedNotes] = useState(false);
  const [completedNotesDraft, setCompletedNotesDraft] = useState('');

  // Persist to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  }, [items]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  // Close active modal on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNewModalOpen(false);
        setSelectedScheduledItem(null);
        setSelectedAvailableSlot(null);
        setSelectedCompletedItem(null);
        setSelectedBlockedSlot(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  // Period computation
  const weekDays = useMemo(() => getWeekDays(selectedDate), [selectedDate]);
  const visibleDates = useMemo(
    () => (periodView === 'day' ? [selectedDate] : weekDays),
    [periodView, selectedDate, weekDays]
  );

  const periodItems = useMemo(() => {
    const dateSet = new Set(visibleDates);

    // 1. Itens locais criados/gerenciados na página
    const localInPeriod = items.filter(i => dateSet.has(i.date));

    // 2. Agendamentos reais do profissional autenticado
    const realAppointments: AgendaSlotItem[] = firestoreAppointments
      .filter(apt => apt.status !== 'cancelled' && dateSet.has(apt.date))
      .map(apt => ({
        id: apt.id,
        date: apt.date,
        startTime: apt.time,
        endTime: apt.endTime,
        status:
          apt.status === 'completed'
            ? 'completed'
            : confirmedFirestoreIds[apt.id]
            ? 'confirmed'
            : 'scheduled',
        clientName: apt.patientName,
        clientPhone: apt.patientPhone,
        clientEmail: apt.patientEmail,
        service: apt.isSocial ? 'Atendimento Social' : 'Atendimento Clínico',
        modality: apt.meetingType === 'external' || apt.meetingType === 'native' ? 'online' : 'presencial',
        notes: apt.notesFromPatient,
      }));

    const occupiedKeys = new Set<string>();
    for (const item of [...localInPeriod, ...realAppointments]) {
      occupiedKeys.add(`${item.date}|${item.startTime}`);
    }

    // 3. Horários vagos vindos da grade de disponibilidade configurada pelo profissional
    const generatedAvailable: AgendaSlotItem[] = [];
    if (isProf && availabilitySlots.length > 0) {
      for (const dateStr of visibleDates) {
        const dow = parseLocalDate(dateStr).getDay();
        for (const slot of availabilitySlots) {
          if (!slot.isActive || slot.dayOfWeek !== dow) continue;
          if (slot.startDate && dateStr < slot.startDate) continue;
          if (slot.endDate && dateStr > slot.endDate) continue;
          const key = `${dateStr}|${slot.startTime}`;
          if (occupiedKeys.has(key)) continue;
          occupiedKeys.add(key);
          generatedAvailable.push({
            id: `slot-${slot.id}-${dateStr}`,
            date: dateStr,
            startTime: slot.startTime,
            endTime: slot.endTime,
            status: 'available',
          });
        }
      }
    }

    return [...localInPeriod, ...realAppointments, ...generatedAvailable].sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return sortByStartTime(a, b);
    });
  }, [
    items,
    visibleDates,
    firestoreAppointments,
    confirmedFirestoreIds,
    isProf,
    availabilitySlots,
  ]);

  // KPI counts for current period
  const summaryCounts = useMemo(() => {
    let scheduled = 0;
    let confirmed = 0;
    let pending = 0;
    let available = 0;
    let completed = 0;

    for (const item of periodItems) {
      if (item.status === 'scheduled' || item.status === 'confirmed') {
        scheduled++;
        if (item.status === 'confirmed') confirmed++;
        else pending++;
      } else if (item.status === 'available') {
        available++;
      } else if (item.status === 'completed') {
        completed++;
      }
    }

    return {
      total: periodItems.length,
      scheduled,
      confirmed,
      pending,
      available,
      completed,
    };
  }, [periodItems]);

  const matchesFilter = (item: AgendaSlotItem, filter: AgendaStatusFilter): boolean => {
    if (filter === 'all') return true;
    if (filter === 'scheduled') return item.status === 'scheduled' || item.status === 'confirmed';
    if (filter === 'available') return item.status === 'available';
    if (filter === 'completed') return item.status === 'completed';
    return true;
  };

  const filteredPeriodItems = useMemo(
    () => periodItems.filter(i => matchesFilter(i, statusFilter)),
    [periodItems, statusFilter]
  );

  // Date navigation handlers
  const handlePrevPeriod = () => {
    const base = parseLocalDate(selectedDate);
    const delta = periodView === 'day' ? -1 : -7;
    setSelectedDate(addLocalDaysYYYYMMDD(delta, base));
  };

  const handleNextPeriod = () => {
    const base = parseLocalDate(selectedDate);
    const delta = periodView === 'day' ? 1 : 7;
    setSelectedDate(addLocalDaysYYYYMMDD(delta, base));
  };

  const handleGoToday = () => {
    setSelectedDate(todayStr);
  };

  // Open New Appointment Modal
  const openNewAppointmentModal = (prefill?: { date?: string; startTime?: string; endTime?: string; replaceSlotId?: string }) => {
    setReplacingSlotId(prefill?.replaceSlotId || null);
    setFormClientName('');
    setFormClientPhone('');
    setFormService(AGENDA_SERVICE_OPTIONS[0]);
    setFormDate(prefill?.date || selectedDate);
    const start = prefill?.startTime || '10:00';
    setFormStartTime(start);
    setFormEndTime(prefill?.endTime || addMinutesToTime(start, 50));
    setFormModality('online');
    setFormConfirmed(false);
    setFormNotes('');
    setFormError(null);
    setNewModalOpen(true);
  };

  const handleCreateAppointment = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = formClientName.trim();
    if (!trimmedName) {
      setFormError('Informe o nome do cliente para agendar.');
      return;
    }
    if (!formDate || !formStartTime || !formEndTime) {
      setFormError('Preencha data e intervalo de horário.');
      return;
    }
    if (formEndTime <= formStartTime) {
      setFormError('O horário de término deve ser posterior ao início.');
      return;
    }

    const newAppointment: AgendaSlotItem = {
      id: `apt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: formDate,
      startTime: formStartTime,
      endTime: formEndTime,
      status: formConfirmed ? 'confirmed' : 'scheduled',
      clientName: trimmedName,
      clientPhone: formClientPhone.trim() || undefined,
      service: formService,
      modality: formModality,
      notes: formNotes.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };

    setItems(prev => {
      const filtered = replacingSlotId
        ? prev.filter(item => item.id !== replacingSlotId)
        : prev.filter(
            item =>
              !(
                item.status === 'available' &&
                item.date === formDate &&
                item.startTime === formStartTime
              )
          );
      return [...filtered, newAppointment];
    });

    setNewModalOpen(false);
    setReplacingSlotId(null);
    setSelectedDate(formDate);
    showToast(`Atendimento agendado para ${trimmedName} às ${formStartTime}.`);
  };

  // Scheduled item modal helpers
  const openScheduledModal = (item: AgendaSlotItem) => {
    setSelectedScheduledItem(item);
    setRescheduleMode(false);
    setRescheduleDate(item.date);
    setRescheduleStart(item.startTime);
    setRescheduleEnd(item.endTime);
    setCompleteMode(false);
    setCompleteNotes(item.notes || '');
    setCancelConfirmMode(false);
  };

  const handleConfirmAppointment = (item: AgendaSlotItem) => {
    const isFirestoreApt = firestoreAppointments.some(a => a.id === item.id);
    if (isFirestoreApt) {
      setConfirmedFirestoreIds(prev => ({ ...prev, [item.id]: true }));
    } else {
      setItems(prev =>
        prev.map(i =>
          i.id === item.id ? { ...i, status: 'confirmed', updatedAt: new Date().toISOString() } : i
        )
      );
    }
    setSelectedScheduledItem(null);
    showToast(`Atendimento de ${item.clientName} confirmado.`);
  };

  const handleRescheduleAppointment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedScheduledItem) return;
    if (!rescheduleDate || !rescheduleStart || !rescheduleEnd || rescheduleEnd <= rescheduleStart) {
      return;
    }

    const oldDate = selectedScheduledItem.date;
    const oldStart = selectedScheduledItem.startTime;
    const oldEnd = selectedScheduledItem.endTime;
    const isFirestoreApt = firestoreAppointments.some(a => a.id === selectedScheduledItem.id);

    if (isFirestoreApt) {
      storage.updateAppointmentStatus(selectedScheduledItem.id, 'cancelled');
      setItems(prev => [
        ...prev.filter(
          i => !(i.status === 'available' && i.date === rescheduleDate && i.startTime === rescheduleStart)
        ),
        {
          ...selectedScheduledItem,
          id: `apt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          date: rescheduleDate,
          startTime: rescheduleStart,
          endTime: rescheduleEnd,
          status: 'scheduled',
          updatedAt: new Date().toISOString(),
        },
      ]);
    } else {
      setItems(prev => {
        const next = prev.filter(
          i =>
            !(
              i.status === 'available' &&
              i.date === rescheduleDate &&
              i.startTime === rescheduleStart
            )
        );

        const updated = next.map(i =>
          i.id === selectedScheduledItem.id
            ? {
                ...i,
                date: rescheduleDate,
                startTime: rescheduleStart,
                endTime: rescheduleEnd,
                status: 'scheduled' as const,
                updatedAt: new Date().toISOString(),
              }
            : i
        );

        if (oldDate !== rescheduleDate || oldStart !== rescheduleStart) {
          updated.push({
            id: `vago-${oldDate}-${oldStart}-${Date.now()}`,
            date: oldDate,
            startTime: oldStart,
            endTime: oldEnd,
            status: 'available',
          });
        }

        return updated;
      });
    }

    setSelectedScheduledItem(null);
    showToast(`Remarcado para ${formatDateBR(rescheduleDate)} às ${rescheduleStart}.`);
  };

  const handleCompleteAppointment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedScheduledItem) return;
    const isFirestoreApt = firestoreAppointments.some(a => a.id === selectedScheduledItem.id);
    if (isFirestoreApt) {
      storage.updateAppointmentStatus(selectedScheduledItem.id, 'completed');
    } else {
      setItems(prev =>
        prev.map(i =>
          i.id === selectedScheduledItem.id
            ? {
                ...i,
                status: 'completed',
                notes: completeNotes.trim() || i.notes,
                updatedAt: new Date().toISOString(),
              }
            : i
        )
      );
    }
    setSelectedScheduledItem(null);
    showToast(`Atendimento de ${selectedScheduledItem.clientName} concluído.`);
  };

  const handleCancelAppointment = (keepSlotAvailable: boolean) => {
    if (!selectedScheduledItem) return;
    const clientName = selectedScheduledItem.clientName || 'Cliente';
    const isFirestoreApt = firestoreAppointments.some(a => a.id === selectedScheduledItem.id);

    if (isFirestoreApt) {
      storage.updateAppointmentStatus(selectedScheduledItem.id, 'cancelled');
      if (keepSlotAvailable) {
        setItems(prev => [
          ...prev,
          {
            id: `vago-${selectedScheduledItem.date}-${selectedScheduledItem.startTime}-${Date.now()}`,
            date: selectedScheduledItem.date,
            startTime: selectedScheduledItem.startTime,
            endTime: selectedScheduledItem.endTime,
            status: 'available',
          },
        ]);
      }
    } else {
      setItems(prev => {
        if (keepSlotAvailable) {
          return prev.map(i =>
            i.id === selectedScheduledItem.id
              ? {
                  id: `vago-${i.date}-${i.startTime}-${Date.now()}`,
                  date: i.date,
                  startTime: i.startTime,
                  endTime: i.endTime,
                  status: 'available',
                }
              : i
          );
        }
        return prev.filter(i => i.id !== selectedScheduledItem.id);
      });
    }
    setSelectedScheduledItem(null);
    showToast(
      keepSlotAvailable
        ? `Atendimento de ${clientName} cancelado e horário liberado.`
        : `Atendimento de ${clientName} cancelado.`
    );
  };

  // Available slot actions
  const openAvailableModal = (slot: AgendaSlotItem) => {
    setBlockReasonInput('Almoço / Intervalo');
    setSelectedAvailableSlot(slot);
  };

  const handleBlockAvailableSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAvailableSlot) return;
    const isGeneratedSlot = selectedAvailableSlot.id.startsWith('slot-');
    setItems(prev => {
      const blockedItem: AgendaSlotItem = {
        id: isGeneratedSlot ? `blocked-${Date.now()}` : selectedAvailableSlot.id,
        date: selectedAvailableSlot.date,
        startTime: selectedAvailableSlot.startTime,
        endTime: selectedAvailableSlot.endTime,
        status: 'blocked',
        blockReason: blockReasonInput.trim() || 'Horário bloqueado',
        updatedAt: new Date().toISOString(),
      };
      if (isGeneratedSlot) {
        return [...prev, blockedItem];
      }
      return prev.map(i => (i.id === selectedAvailableSlot.id ? blockedItem : i));
    });
    setSelectedAvailableSlot(null);
    showToast(`Horário ${selectedAvailableSlot.startTime} – ${selectedAvailableSlot.endTime} bloqueado.`);
  };

  const handleUnblockSlot = (slot: AgendaSlotItem) => {
    setItems(prev =>
      prev.map(i =>
        i.id === slot.id
          ? {
              id: i.id,
              date: i.date,
              startTime: i.startTime,
              endTime: i.endTime,
              status: 'available',
            }
          : i
      )
    );
    setSelectedBlockedSlot(null);
    showToast(`Horário ${slot.startTime} – ${slot.endTime} liberado novamente.`);
  };

  // Completed item modal helpers
  const openCompletedModal = (item: AgendaSlotItem) => {
    setSelectedCompletedItem(item);
    setCompletedNotesDraft(item.notes || '');
    setEditingCompletedNotes(false);
  };

  const handleSaveCompletedNotes = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCompletedItem) return;
    const trimmed = completedNotesDraft.trim();
    setItems(prev =>
      prev.map(i =>
        i.id === selectedCompletedItem.id
          ? { ...i, notes: trimmed || undefined, updatedAt: new Date().toISOString() }
          : i
      )
    );
    setSelectedCompletedItem(prev => (prev ? { ...prev, notes: trimmed || undefined } : null));
    setEditingCompletedNotes(false);
    showToast('Observações do atendimento atualizadas.');
  };

  // Available slots for quick reschedule suggestion
  const availableOptionsForReschedule = useMemo(
    () =>
      items
        .filter(i => i.status === 'available' && i.date >= todayStr)
        .sort((a, b) => (a.date !== b.date ? a.date.localeCompare(b.date) : sortByStartTime(a, b)))
        .slice(0, 6),
    [items, todayStr]
  );

  const periodHeadingLabel =
    periodView === 'day' ? formatLongDayPTBR(selectedDate) : formatWeekRangePTBR(weekDays);

  const getEmptyStateContent = () => {
    if (statusFilter === 'scheduled') {
      return {
        title:
          periodView === 'day'
            ? 'Nenhum atendimento agendado para este dia'
            : 'Nenhum atendimento agendado nesta semana',
        subtitle:
          'Você pode registrar um novo atendimento ou visualizar todos os horários disponíveis no período.',
      };
    }
    if (statusFilter === 'available') {
      return {
        title:
          periodView === 'day'
            ? 'Nenhum horário vago disponível para este dia'
            : 'Nenhum horário vago disponível nesta semana',
        subtitle:
          'Todos os horários deste período já estão ocupados ou não há grade aberta configurada.',
      };
    }
    if (statusFilter === 'completed') {
      return {
        title:
          periodView === 'day'
            ? 'Nenhum atendimento realizado neste dia'
            : 'Nenhum atendimento realizado nesta semana',
        subtitle:
          'Assim que você concluir atendimentos, eles aparecerão aqui com suas observações clínicas.',
      };
    }
    return {
      title:
        periodView === 'day'
          ? 'Nenhum atendimento para este dia'
          : 'Nenhum atendimento para esta semana',
      subtitle:
        'Aproveite para organizar sua rotina clicando abaixo para criar um novo atendimento.',
    };
  };

  const emptyState = getEmptyStateContent();

  if (!user || !isProf) {
    return null;
  }

  return (
    <div
      className={
        embedded
          ? 'space-y-6'
          : 'max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6'
      }
    >
      {/* Floating feedback toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium px-4 py-3 rounded-xl shadow-lg border border-slate-700"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Fechar aviso"
            className="text-slate-400 hover:text-white ml-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Cabeçalho e Navegação */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl sm:text-[26px] font-bold text-slate-900 dark:text-white tracking-tight text-balance">
                Agenda de Atendimentos
              </h1>
              {professionalName && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  · {professionalName}
                </span>
              )}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 capitalize">
              {periodHeadingLabel}
              {periodView === 'day' && selectedDate === todayStr && (
                <span className="text-sky-700 dark:text-sky-400 font-semibold normal-case">
                  {' '}
                  · Hoje
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openNewAppointmentModal({ date: selectedDate })}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Novo atendimento</span>
            </button>
          </div>
        </div>

        {/* Barra de controles: Período + Navegação de Datas + Filtro de Status */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Esquerda: Seletor de Período & Navegação de Datas */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Alternador Diária / Semanal */}
            <div
              role="group"
              aria-label="Modo de visualização da agenda"
              className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl"
            >
              <button
                type="button"
                onClick={() => setPeriodView('day')}
                className={`px-3.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  periodView === 'day'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Diária
              </button>
              <button
                type="button"
                onClick={() => setPeriodView('week')}
                className={`px-3.5 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  periodView === 'week'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Semanal
              </button>
            </div>

            {/* Navegação de Datas */}
            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={handlePrevPeriod}
                aria-label={periodView === 'day' ? 'Dia anterior' : 'Semana anterior'}
                className="px-2.5 py-2 min-h-[40px] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer border-r border-slate-200 dark:border-slate-700"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleGoToday}
                className={`px-3.5 py-2 min-h-[40px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedDate === todayStr
                    ? 'text-sky-700 dark:text-sky-400 bg-sky-50/70 dark:bg-sky-950/40'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={handleNextPeriod}
                aria-label={periodView === 'day' ? 'Próximo dia' : 'Próxima semana'}
                className="px-2.5 py-2 min-h-[40px] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer border-l border-slate-200 dark:border-slate-700"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Seletor rápido de data */}
            <label className="relative inline-flex items-center">
              <span className="sr-only">Ir para data específica</span>
              <input
                type="date"
                value={selectedDate}
                onChange={e => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="px-3 py-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums focus:outline-hidden focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              />
            </label>
          </div>

          {/* Direita: Filtro Rápido por Status */}
          <div
            role="group"
            aria-label="Filtrar por status"
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto max-w-full"
          >
            {(
              [
                { id: 'all', label: 'Todos', count: summaryCounts.total },
                { id: 'scheduled', label: 'Agendados', count: summaryCounts.scheduled },
                { id: 'available', label: 'Vagos', count: summaryCounts.available },
                { id: 'completed', label: 'Realizados', count: summaryCounts.completed },
              ] as const
            ).map(tab => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Resumo Rápido (3 cards no topo) */}
      <section aria-label="Resumo do período" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'scheduled' ? 'all' : 'scheduled')}
          className={`text-left bg-white dark:bg-slate-900 p-5 rounded-2xl border transition-colors cursor-pointer ${
            statusFilter === 'scheduled'
              ? 'border-sky-400 dark:border-sky-600 ring-2 ring-sky-500/15'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium">Atendimentos agendados</span>
            <Calendar className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {summaryCounts.scheduled}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {summaryCounts.scheduled > 0
              ? `${summaryCounts.confirmed} confirmado(s) · ${summaryCounts.pending} pendente(s)`
              : 'Nenhum pendente no período'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'available' ? 'all' : 'available')}
          className={`text-left bg-white dark:bg-slate-900 p-5 rounded-2xl border transition-colors cursor-pointer ${
            statusFilter === 'available'
              ? 'border-sky-400 dark:border-sky-600 ring-2 ring-sky-500/15'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium">Horários vagos disponíveis</span>
            <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {summaryCounts.available}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {summaryCounts.available > 0
              ? 'Clique em um horário livre para agendar'
              : 'Sem horários livres no filtro atual'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'completed' ? 'all' : 'completed')}
          className={`text-left bg-white dark:bg-slate-900 p-5 rounded-2xl border transition-colors cursor-pointer ${
            statusFilter === 'completed'
              ? 'border-emerald-400 dark:border-emerald-600 ring-2 ring-emerald-500/15'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-medium">Atendimentos realizados</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {summaryCounts.completed}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {summaryCounts.completed > 0
              ? 'Toque para consultar observações'
              : 'Nenhuma sessão concluída neste período'}
          </p>
        </button>
      </section>

      {/* Grade da Agenda */}
      <section aria-label="Grade da agenda">
        {periodView === 'day' ? (
          /* VISUALIZAÇÃO DIÁRIA */
          filteredPeriodItems.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-6 py-16 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mx-auto">
                <Calendar className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {emptyState.title}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {emptyState.subtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => openNewAppointmentModal({ date: selectedDate })}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Agendar atendimento</span>
                </button>
                {statusFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <span>Mostrar todos</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPeriodItems.map(item => {
                // 1. HORÁRIO VAGO
                if (item.status === 'available') {
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => openAvailableModal(item)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openAvailableModal(item);
                        }
                      }}
                      className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/35 hover:bg-sky-50/60 dark:hover:bg-sky-950/30 hover:border-sky-400 dark:hover:border-sky-600 transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sky-500"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="w-24 shrink-0 font-mono text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.startTime} – {item.endTime}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-600 dark:text-slate-300 group-hover:text-sky-900 dark:group-hover:text-sky-200">
                            Horário vago
                          </p>
                          <p className="text-xs text-slate-400 dark:text-slate-500">
                            Intervalo disponível para agendamento ou bloqueio
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400 group-hover:underline">
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>Agendar</span>
                        </span>
                        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Bloquear
                        </span>
                      </div>
                    </div>
                  );
                }

                // 2. HORÁRIO BLOQUEADO
                if (item.status === 'blocked') {
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedBlockedSlot(item)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedBlockedSlot(item);
                        }
                      }}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/75 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sky-500"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="w-24 shrink-0 font-mono text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.startTime} – {item.endTime}
                        </div>
                        <div className="min-w-0 flex items-center gap-2">
                          <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                              Horário bloqueado
                            </p>
                            {item.blockReason && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {item.blockReason}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 self-end sm:self-center shrink-0">
                        <Unlock className="w-3.5 h-3.5" />
                        <span>Desbloquear</span>
                      </span>
                    </div>
                  );
                }

                // 3. ATENDIMENTO REALIZADO (estilo visual suave)
                if (item.status === 'completed') {
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => openCompletedModal(item)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openCompletedModal(item);
                        }
                      }}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/55 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sky-500"
                    >
                      <div className="flex items-start sm:items-center gap-4 min-w-0">
                        <div className="w-24 shrink-0 font-mono text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 tabular-nums pt-0.5 sm:pt-0">
                          {item.startTime} – {item.endTime}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm sm:text-base font-semibold text-slate-700 dark:text-slate-300">
                              {item.clientName}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Realizado</span>
                            </span>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500 dark:text-slate-400">
                            <span>{item.service}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.modality === 'presencial' ? 'Presencial' : 'Teleconsulta'}</span>
                          </div>
                          {item.notes && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                              Obs.: {item.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 self-end sm:self-center shrink-0">
                        <FileText className="w-3.5 h-3.5" />
                        <span>Ver observações</span>
                      </div>
                    </div>
                  );
                }

                // 4. ATENDIMENTO AGENDADO / CONFIRMADO
                const isConfirmed = item.status === 'confirmed';
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openScheduledModal(item)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openScheduledModal(item);
                      }
                    }}
                    className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-4 sm:px-5 py-4 sm:py-5 rounded-xl border border-sky-200 dark:border-sky-800/80 bg-white dark:bg-slate-900 hover:border-sky-400 dark:hover:border-sky-600 transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sky-500"
                  >
                    <div className="flex items-start sm:items-center gap-4 min-w-0">
                      <div className="w-24 shrink-0 pt-0.5 sm:pt-0">
                        <span className="block font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                          {item.startTime}
                        </span>
                        <span className="block font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          até {item.endTime}
                        </span>
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="text-base font-bold text-slate-900 dark:text-white">
                            {item.clientName}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              isConfirmed
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {isConfirmed ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{isConfirmed ? 'Confirmado' : 'Agendado'}</span>
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600 dark:text-slate-300">
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            {item.service}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                            {item.modality === 'presencial' ? (
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Video className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{item.modality === 'presencial' ? 'Presencial' : 'Teleconsulta'}</span>
                          </span>
                        </div>

                        {item.notes && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                            {item.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Ações rápidas inline no desktop + indicador clicável */}
                    <div
                      className="flex items-center gap-2 flex-wrap self-end lg:self-center shrink-0"
                      onClick={e => e.stopPropagation()}
                    >
                      {!isConfirmed && (
                        <button
                          type="button"
                          onClick={() => handleConfirmAppointment(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Confirmar</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openScheduledModal(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Gerenciar</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          /* VISUALIZAÇÃO SEMANAL */
          filteredPeriodItems.length === 0 && statusFilter !== 'all' ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-6 py-16 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mx-auto">
                <Calendar className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {emptyState.title}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {emptyState.subtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => openNewAppointmentModal({ date: selectedDate })}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Agendar atendimento</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  <span>Mostrar todos</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-3">
              {weekDays.map(dayStr => {
                const dateObj = parseLocalDate(dayStr);
                const weekdayLabel = WEEKDAY_SHORT[dateObj.getDay()];
                const dayNumber = String(dateObj.getDate()).padStart(2, '0');
                const monthNumber = String(dateObj.getMonth() + 1).padStart(2, '0');
                const isToday = dayStr === todayStr;

                const dayItems = filteredPeriodItems.filter(i => i.date === dayStr);

                return (
                  <div
                    key={dayStr}
                    className={`flex flex-col rounded-2xl border bg-white dark:bg-slate-900 overflow-hidden ${
                      isToday
                        ? 'border-sky-300 dark:border-sky-700'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {/* Cabeçalho do dia */}
                    <div
                      className={`px-3.5 py-3 border-b flex items-center justify-between gap-2 ${
                        isToday
                          ? 'bg-sky-50/70 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800/80'
                          : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-100 dark:border-slate-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(dayStr);
                          setPeriodView('day');
                        }}
                        className="text-left group cursor-pointer min-w-0"
                        title={`Abrir visualização diária de ${formatDateBR(dayStr)}`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-sky-700 dark:group-hover:text-sky-400">
                            {weekdayLabel}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {dayNumber}/{monthNumber}
                          </span>
                        </div>
                        {isToday && (
                          <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 block">
                            Hoje
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => openNewAppointmentModal({ date: dayStr })}
                        aria-label={`Agendar em ${formatDateBR(dayStr)}`}
                        title="Novo atendimento neste dia"
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-sky-700 dark:text-slate-400 dark:hover:text-sky-300 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Lista de horários do dia */}
                    <div className="p-2.5 space-y-2 flex-1">
                      {dayItems.length === 0 ? (
                        <div className="py-6 px-2 text-center space-y-2">
                          <p className="text-xs text-slate-400 dark:text-slate-500">
                            Nenhum atendimento para este dia
                          </p>
                          <button
                            type="button"
                            onClick={() => openNewAppointmentModal({ date: dayStr })}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Agendar</span>
                          </button>
                        </div>
                      ) : (
                        dayItems.map(item => {
                          if (item.status === 'available') {
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => openAvailableModal(item)}
                                className="w-full text-left p-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/30 hover:border-sky-400 hover:bg-sky-50/50 dark:hover:bg-sky-950/30 transition-colors cursor-pointer space-y-0.5"
                              >
                                <div className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                                  {item.startTime} – {item.endTime}
                                </div>
                                <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                                  Horário vago
                                </div>
                              </button>
                            );
                          }

                          if (item.status === 'blocked') {
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setSelectedBlockedSlot(item)}
                                className="w-full text-left p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/75 dark:bg-slate-800/40 hover:border-slate-300 transition-colors cursor-pointer space-y-0.5"
                              >
                                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {item.startTime} – {item.endTime}
                                </div>
                                <div className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1">
                                  <Lock className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{item.blockReason || 'Bloqueado'}</span>
                                </div>
                              </button>
                            );
                          }

                          if (item.status === 'completed') {
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => openCompletedModal(item)}
                                className="w-full text-left p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/50 hover:border-slate-300 transition-colors cursor-pointer space-y-1"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                                    {item.startTime}
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                    <span>Realizado</span>
                                  </span>
                                </div>
                                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                                  {item.clientName}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {item.service}
                                </p>
                              </button>
                            );
                          }

                          const isConfirmed = item.status === 'confirmed';
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => openScheduledModal(item)}
                              className="w-full text-left p-2.5 rounded-xl border border-sky-200 dark:border-sky-800/80 bg-white dark:bg-slate-900 hover:border-sky-400 dark:hover:border-sky-600 transition-colors cursor-pointer space-y-1"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono text-[11px] font-bold text-slate-900 dark:text-white tabular-nums">
                                  {item.startTime}
                                </span>
                                <span
                                  className={`text-[11px] font-semibold ${
                                    isConfirmed
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {isConfirmed ? 'Confirmado' : 'Agendado'}
                                </span>
                              </div>
                              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {item.clientName}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {item.service}
                              </p>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </section>

      {/* MODAL 1: Novo Atendimento */}
      {newModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-new-appointment-title"
          onClick={() => setNewModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2
                  id="modal-new-appointment-title"
                  className="text-base font-bold text-slate-900 dark:text-white"
                >
                  Novo atendimento
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Preencha os dados para registrar na agenda.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewModalOpen(false)}
                aria-label="Fechar janela"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAppointment} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-800 dark:text-rose-200">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Nome do cliente *
                  </label>
                  <input
                    type="text"
                    value={formClientName}
                    onChange={e => setFormClientName(e.target.value)}
                    placeholder="Ex: Maria Clara Oliveira"
                    required
                    className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Serviço / Procedimento
                  </label>
                  <select
                    value={formService}
                    onChange={e => setFormService(e.target.value)}
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  >
                    {AGENDA_SERVICE_OPTIONS.map(opt => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Telefone / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={formClientPhone}
                    onChange={e => setFormClientPhone(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Data *
                  </label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white tabular-nums focus:outline-hidden focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Início *
                    </label>
                    <input
                      type="time"
                      value={formStartTime}
                      onChange={e => {
                        const v = e.target.value;
                        setFormStartTime(v);
                        if (v) setFormEndTime(addMinutesToTime(v, 50));
                      }}
                      required
                      className="w-full px-2.5 py-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white tabular-nums focus:outline-hidden focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Término *
                    </label>
                    <input
                      type="time"
                      value={formEndTime}
                      onChange={e => setFormEndTime(e.target.value)}
                      required
                      className="w-full px-2.5 py-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white tabular-nums focus:outline-hidden focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Modalidade
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setFormModality('online')}
                      className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        formModality === 'online'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Teleconsulta
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormModality('presencial')}
                      className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        formModality === 'presencial'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Presencial
                    </button>
                  </div>
                </div>

                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formConfirmed}
                      onChange={e => setFormConfirmed(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-sky-700 focus:ring-sky-500"
                    />
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Marcar como já confirmado
                    </span>
                  </label>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Observações iniciais (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={e => setFormNotes(e.target.value)}
                    placeholder="Motivo da consulta, foco terapêutico ou lembrete..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setNewModalOpen(false)}
                  className="px-4 py-2.5 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2.5 min-h-[40px] rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Salvar agendamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Ações do Atendimento Agendado */}
      {selectedScheduledItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-scheduled-title"
          onClick={() => setSelectedScheduledItem(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    {formatDateBR(selectedScheduledItem.date)} · {selectedScheduledItem.startTime} –{' '}
                    {selectedScheduledItem.endTime}
                  </span>
                </div>
                <h2
                  id="modal-scheduled-title"
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  {selectedScheduledItem.clientName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedScheduledItem.service} ·{' '}
                  {selectedScheduledItem.modality === 'presencial' ? 'Presencial' : 'Teleconsulta'} ·{' '}
                  <span
                    className={
                      selectedScheduledItem.status === 'confirmed'
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : 'text-amber-700 dark:text-amber-400 font-semibold'
                    }
                  >
                    {selectedScheduledItem.status === 'confirmed' ? 'Confirmado' : 'Agendado'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedScheduledItem(null)}
                aria-label="Fechar janela"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {(selectedScheduledItem.clientPhone || selectedScheduledItem.notes) && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
                  {selectedScheduledItem.clientPhone && (
                    <p className="text-slate-600 dark:text-slate-300 tabular-nums">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        Contato:
                      </span>{' '}
                      {selectedScheduledItem.clientPhone}
                    </p>
                  )}
                  {selectedScheduledItem.notes && (
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        Observações:
                      </span>{' '}
                      {selectedScheduledItem.notes}
                    </p>
                  )}
                </div>
              )}

              {/* Subfluxo: Remarcar */}
              {rescheduleMode && (
                <form
                  onSubmit={handleRescheduleAppointment}
                  className="p-4 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/40 dark:bg-sky-950/30 space-y-3"
                >
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Escolher nova data e horário
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Nova data
                      </label>
                      <input
                        type="date"
                        value={rescheduleDate}
                        onChange={e => setRescheduleDate(e.target.value)}
                        required
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Início
                      </label>
                      <input
                        type="time"
                        value={rescheduleStart}
                        onChange={e => {
                          setRescheduleStart(e.target.value);
                          if (e.target.value) setRescheduleEnd(addMinutesToTime(e.target.value, 50));
                        }}
                        required
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Término
                      </label>
                      <input
                        type="time"
                        value={rescheduleEnd}
                        onChange={e => setRescheduleEnd(e.target.value)}
                        required
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white tabular-nums"
                      />
                    </div>
                  </div>

                  {availableOptionsForReschedule.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Sugestões de horários vagos:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {availableOptionsForReschedule.map(slot => (
                          <button
                            key={slot.id}
                            type="button"
                            onClick={() => {
                              setRescheduleDate(slot.date);
                              setRescheduleStart(slot.startTime);
                              setRescheduleEnd(slot.endTime);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-sky-400 text-[11px] font-medium text-slate-700 dark:text-slate-200 tabular-nums cursor-pointer"
                          >
                            {formatDateBR(slot.date).slice(0, 5)} · {slot.startTime}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setRescheduleMode(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Voltar
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      Confirmar remarcação
                    </button>
                  </div>
                </form>
              )}

              {/* Subfluxo: Concluir */}
              {completeMode && (
                <form
                  onSubmit={handleCompleteAppointment}
                  className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/30 space-y-3"
                >
                  <label className="block text-xs font-bold text-slate-900 dark:text-white">
                    Registrar observações da sessão
                  </label>
                  <textarea
                    rows={3}
                    value={completeNotes}
                    onChange={e => setCompleteNotes(e.target.value)}
                    placeholder="Resumo da evolução, encaminhamentos ou combinados para a próxima sessão..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCompleteMode(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Voltar
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      Concluir atendimento
                    </button>
                  </div>
                </form>
              )}

              {/* Subfluxo: Cancelar */}
              {cancelConfirmMode && (
                <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/30 space-y-3">
                  <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                    Deseja cancelar este atendimento?
                  </p>
                  <p className="text-xs text-rose-800/80 dark:text-rose-300">
                    Você pode liberar este horário como vago para outros pacientes ou removê-lo da grade.
                  </p>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setCancelConfirmMode(false)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Manter atendimento
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCancelAppointment(false)}
                      className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100/60 cursor-pointer"
                    >
                      Cancelar e remover
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCancelAppointment(true)}
                      className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Cancelar e liberar vaga
                    </button>
                  </div>
                </div>
              )}

              {/* Botões principais de ação rápida */}
              {!rescheduleMode && !completeMode && !cancelConfirmMode && (
                <div className="grid grid-cols-2 gap-2.5">
                  {selectedScheduledItem.status !== 'confirmed' && (
                    <button
                      type="button"
                      onClick={() => handleConfirmAppointment(selectedScheduledItem)}
                      className="flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>Confirmar</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setRescheduleMode(true)}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Calendar className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                    <span>Remarcar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCompleteMode(true)}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Concluir</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCancelConfirmMode(true)}
                    className={`flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold transition-colors cursor-pointer ${
                      selectedScheduledItem.status === 'confirmed' ? 'col-span-2 sm:col-span-1' : ''
                    }`}
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Cancelar</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Horário Vago (Agendar rapidamente ou Bloquear) */}
      {selectedAvailableSlot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-available-title"
          onClick={() => setSelectedAvailableSlot(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                  {formatDateBR(selectedAvailableSlot.date)} · {selectedAvailableSlot.startTime} –{' '}
                  {selectedAvailableSlot.endTime}
                </p>
                <h2
                  id="modal-available-title"
                  className="text-base font-bold text-slate-900 dark:text-white mt-0.5"
                >
                  Horário disponível
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAvailableSlot(null)}
                aria-label="Fechar janela"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <button
                type="button"
                onClick={() => {
                  const slot = selectedAvailableSlot;
                  setSelectedAvailableSlot(null);
                  openNewAppointmentModal({
                    date: slot.date,
                    startTime: slot.startTime,
                    endTime: slot.endTime,
                    replaceSlotId: slot.id,
                  });
                }}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>Agendar atendimento neste horário</span>
              </button>

              <form
                onSubmit={handleBlockAvailableSlot}
                className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3"
              >
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Ou bloquear este intervalo na agenda
                </label>
                <input
                  type="text"
                  value={blockReasonInput}
                  onChange={e => setBlockReasonInput(e.target.value)}
                  placeholder="Motivo (ex: Almoço, Supervisão clínica)"
                  className="w-full px-3.5 py-2.5 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Bloquear horário</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Horário Bloqueado (Desbloquear) */}
      {selectedBlockedSlot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-blocked-title"
          onClick={() => setSelectedBlockedSlot(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl p-5 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatDateBR(selectedBlockedSlot.date)} · {selectedBlockedSlot.startTime} –{' '}
                  {selectedBlockedSlot.endTime}
                </p>
                <h2
                  id="modal-blocked-title"
                  className="text-base font-bold text-slate-900 dark:text-white mt-0.5"
                >
                  Horário bloqueado
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBlockedSlot(null)}
                aria-label="Fechar janela"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">
              Motivo registrado: <strong>{selectedBlockedSlot.blockReason || 'Sem motivo informado'}</strong>
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedBlockedSlot(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => handleUnblockSlot(selectedBlockedSlot)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Desbloquear horário</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Detalhes e Observações do Atendimento Realizado */}
      {selectedCompletedItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-completed-title"
          onClick={() => setSelectedCompletedItem(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Atendimento realizado</span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 font-medium tabular-nums">
                    {formatDateBR(selectedCompletedItem.date)} · {selectedCompletedItem.startTime} –{' '}
                    {selectedCompletedItem.endTime}
                  </span>
                </div>
                <h2
                  id="modal-completed-title"
                  className="text-lg font-bold text-slate-900 dark:text-white"
                >
                  {selectedCompletedItem.clientName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedCompletedItem.service} ·{' '}
                  {selectedCompletedItem.modality === 'presencial' ? 'Presencial' : 'Teleconsulta'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCompletedItem(null)}
                aria-label="Fechar janela"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {selectedCompletedItem.clientPhone && (
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                  <span>Contato: {selectedCompletedItem.clientPhone}</span>
                </div>
              )}

              {editingCompletedNotes ? (
                <form onSubmit={handleSaveCompletedNotes} className="space-y-3">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Observações registradas
                  </label>
                  <textarea
                    rows={4}
                    value={completedNotesDraft}
                    onChange={e => setCompletedNotesDraft(e.target.value)}
                    placeholder="Registre observações da sessão, evolução ou orientações..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingCompletedNotes(false)}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      Salvar observações
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Observações registradas
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingCompletedNotes(true)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{selectedCompletedItem.notes ? 'Editar' : 'Adicionar'}</span>
                    </button>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {selectedCompletedItem.notes
                      ? selectedCompletedItem.notes
                      : 'Nenhuma observação clínica registrada para este atendimento.'}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
