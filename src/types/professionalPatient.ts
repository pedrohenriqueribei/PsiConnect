export type ProfessionalPatientStatus = 'active' | 'inactive';

/**
 * Paciente / assessorado cadastrado manualmente pelo profissional.
 * Armazenado em /professionalPatients/{id} com isolamento estrito por professionalId.
 */
export interface ProfessionalPatient {
  id: string;
  professionalId: string;
  fullName: string;
  phone: string; // formato exibível (ex: (11) 99999-9999)
  phoneDigits: string; // somente dígitos para busca e detecção de duplicidade
  email?: string;
  birthDate?: string; // YYYY-MM-DD
  notes?: string;
  status: ProfessionalPatientStatus;
  createdAt: string;
  updatedAt: string;
}

export interface UnifiedProfessionalPatient {
  key: string;
  patientId: string;
  manualRecordId?: string;
  recordId?: string;
  fullName: string;
  phone: string;
  phoneDigits: string;
  email: string;
  birthDate?: string;
  notes?: string;
  status: 'active' | 'inactive' | 'paused' | 'discharged' | 'abandoned' | 'referred';
  lastAppointmentDate?: string; // YYYY-MM-DD
  appointmentsCount: number;
  hasRecord: boolean;
  hasManualEntry: boolean;
  hasAppointment: boolean;
  createdAt?: string;
}

export interface CreateProfessionalPatientInput {
  fullName: string;
  phone: string;
  email?: string;
  birthDate?: string;
  notes?: string;
}

export interface UpdateProfessionalPatientInput {
  fullName?: string;
  phone?: string;
  email?: string;
  birthDate?: string;
  notes?: string;
  status?: ProfessionalPatientStatus;
}
