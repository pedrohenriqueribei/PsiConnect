export type AgendaPeriodView = 'day' | 'week';

export type AgendaStatusFilter = 'all' | 'scheduled' | 'available' | 'completed';

export type AgendaItemStatus =
  | 'scheduled'
  | 'confirmed'
  | 'available'
  | 'completed'
  | 'blocked';

export type AgendaModality = 'online' | 'presencial';

export interface AgendaSlotItem {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  status: AgendaItemStatus;
  clientName?: string;
  clientPhone?: string;
  clientEmail?: string;
  service?: string;
  modality?: AgendaModality;
  notes?: string;
  blockReason?: string;
  updatedAt?: string;
}

export const AGENDA_SERVICE_OPTIONS: string[] = [
  'Psicoterapia Individual (TCC)',
  'Sessão de Retorno',
  'Avaliação Psicológica Inicial',
  'Terapia de Casal',
  'Aconselhamento Pastoral',
  'Psicanálise Clínica',
  'Regulação Emocional & Estresse',
  'Devolutiva de Avaliação',
];
