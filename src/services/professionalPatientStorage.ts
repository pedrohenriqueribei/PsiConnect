import {
  ProfessionalPatient,
  UnifiedProfessionalPatient,
  CreateProfessionalPatientInput,
  UpdateProfessionalPatientInput,
} from '../types/professionalPatient';
import { Appointment, UserRole, isProfessionalRole } from '../types';
import { PsychologicalRecord } from '../types/psychologicalRecord';
import { cleanNumeric, maskPhone } from '../utils/maskUtils';
import { db, OperationType, handleFirestoreError, stripUndefinedDeep } from './firebase';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  Unsubscribe,
} from 'firebase/firestore';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email?: string): string {
  return (email || '').trim().toLowerCase();
}

export function isValidOptionalEmail(email?: string): boolean {
  const clean = normalizeEmail(email);
  if (!clean) return true;
  return clean.length <= 150 && EMAIL_REGEX.test(clean);
}

/**
 * Unifica pacientes vindos de agendamentos, prontuários e cadastros manuais do profissional
 * em uma lista única sem duplicidade — garantindo 100% de consistência entre o contador
 * "Pessoas Atendidas" do Dashboard e a página "Meus Pacientes".
 */
export function buildUnifiedProfessionalPatients(
  appointments: Appointment[],
  manualPatients: ProfessionalPatient[],
  psychologicalRecords: PsychologicalRecord[]
): UnifiedProfessionalPatient[] {
  const result: UnifiedProfessionalPatient[] = [];

  const findExisting = (candidate: {
    patientId?: string;
    email?: string;
    phoneDigits?: string;
  }): UnifiedProfessionalPatient | undefined => {
    const emailNorm = normalizeEmail(candidate.email);
    const digits = cleanNumeric(candidate.phoneDigits || '');

    return result.find(item => {
      if (candidate.patientId && item.patientId === candidate.patientId) return true;
      if (emailNorm && item.email && normalizeEmail(item.email) === emailNorm) return true;
      if (digits.length >= 10 && item.phoneDigits.length >= 10 && item.phoneDigits === digits) {
        return true;
      }
      return false;
    });
  };

  // 1. Pacientes com consultas agendadas / realizadas
  for (const apt of appointments) {
    if (!apt.patientId) continue;
    const aptPhoneDigits = cleanNumeric(apt.patientPhone || '');
    const aptEmail = normalizeEmail(apt.patientEmail);
    const existing = findExisting({
      patientId: apt.patientId,
      email: aptEmail,
      phoneDigits: aptPhoneDigits,
    });

    if (existing) {
      existing.hasAppointment = true;
      existing.appointmentsCount += 1;
      if (apt.date && (!existing.lastAppointmentDate || apt.date > existing.lastAppointmentDate)) {
        existing.lastAppointmentDate = apt.date;
      }
      if (!existing.phone && apt.patientPhone) {
        existing.phone = maskPhone(apt.patientPhone);
        existing.phoneDigits = aptPhoneDigits;
      }
      if (!existing.email && aptEmail) {
        existing.email = aptEmail;
      }
      if (!existing.fullName && apt.patientName) {
        existing.fullName = apt.patientName;
      }
      if (!existing.createdAt && apt.createdAt) {
        existing.createdAt = apt.createdAt;
      }
    } else {
      result.push({
        key: `apt_${apt.patientId}`,
        patientId: apt.patientId,
        fullName: apt.patientName || 'Paciente',
        phone: apt.patientPhone ? maskPhone(apt.patientPhone) : '',
        phoneDigits: aptPhoneDigits,
        email: aptEmail,
        status: 'active',
        lastAppointmentDate: apt.date || undefined,
        appointmentsCount: 1,
        hasRecord: false,
        hasManualEntry: false,
        hasAppointment: true,
        createdAt: apt.createdAt,
      });
    }
  }

  // 2. Pacientes cadastrados manualmente pelo profissional
  for (const mp of manualPatients) {
    const mpEmail = normalizeEmail(mp.email);
    const mpDigits = cleanNumeric(mp.phoneDigits || mp.phone || '');
    const existing = findExisting({
      patientId: mp.id,
      email: mpEmail,
      phoneDigits: mpDigits,
    });

    if (existing) {
      existing.hasManualEntry = true;
      existing.manualRecordId = mp.id;
      if (mp.fullName) existing.fullName = mp.fullName;
      if (mp.phone) {
        existing.phone = maskPhone(mp.phone);
        existing.phoneDigits = mpDigits;
      }
      if (mpEmail) existing.email = mpEmail;
      if (mp.birthDate) existing.birthDate = mp.birthDate;
      if (mp.notes) existing.notes = mp.notes;
      existing.status = mp.status || 'active';
      if (!existing.createdAt) existing.createdAt = mp.createdAt;
    } else {
      result.push({
        key: `manual_${mp.id}`,
        patientId: mp.id,
        manualRecordId: mp.id,
        fullName: mp.fullName,
        phone: maskPhone(mp.phone),
        phoneDigits: mpDigits,
        email: mpEmail,
        birthDate: mp.birthDate,
        notes: mp.notes,
        status: mp.status || 'active',
        appointmentsCount: 0,
        hasRecord: false,
        hasManualEntry: true,
        hasAppointment: false,
        createdAt: mp.createdAt,
      });
    }
  }

  // 3. Pacientes com Prontuário Psicológico / Ficha Pastoral
  for (const rec of psychologicalRecords) {
    const recEmail = normalizeEmail(rec.identification?.email);
    const recPhoneDigits = cleanNumeric(rec.identification?.phone || '');
    const existing = findExisting({
      patientId: rec.patientId,
      email: recEmail,
      phoneDigits: recPhoneDigits,
    });

    const latestSessionDate =
      rec.sessions && rec.sessions.length > 0
        ? rec.sessions.reduce((max, s) => (s.date > max ? s.date : max), rec.sessions[0].date)
        : undefined;

    if (existing) {
      existing.hasRecord = true;
      existing.recordId = rec.id;
      if (rec.patientId) existing.patientId = rec.patientId;
      if (!existing.birthDate && rec.identification?.birthDate) {
        existing.birthDate = rec.identification.birthDate;
      }
      if (!existing.phone && rec.identification?.phone) {
        existing.phone = maskPhone(rec.identification.phone);
        existing.phoneDigits = recPhoneDigits;
      }
      if (!existing.email && recEmail) {
        existing.email = recEmail;
      }
      if (
        latestSessionDate &&
        (!existing.lastAppointmentDate || latestSessionDate > existing.lastAppointmentDate)
      ) {
        existing.lastAppointmentDate = latestSessionDate;
      }
      if (rec.status && rec.status !== 'active') {
        existing.status = rec.status;
      }
    } else {
      result.push({
        key: `rec_${rec.id}`,
        patientId: rec.patientId,
        recordId: rec.id,
        fullName: rec.identification?.fullName || 'Paciente',
        phone: rec.identification?.phone ? maskPhone(rec.identification.phone) : '',
        phoneDigits: recPhoneDigits,
        email: recEmail,
        birthDate: rec.identification?.birthDate,
        status: rec.status || 'active',
        lastAppointmentDate: latestSessionDate,
        appointmentsCount: rec.sessions?.length || 0,
        hasRecord: true,
        hasManualEntry: false,
        hasAppointment: false,
        createdAt: rec.createdAt,
      });
    }
  }

  return result.sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'));
}

export function checkDuplicatePatient(
  existingPatients: UnifiedProfessionalPatient[],
  email?: string,
  phone?: string,
  excludeManualRecordId?: string
): { duplicate: boolean; reason?: string } {
  const emailNorm = normalizeEmail(email);
  const digits = cleanNumeric(phone || '');

  for (const patient of existingPatients) {
    if (excludeManualRecordId && patient.manualRecordId === excludeManualRecordId) {
      continue;
    }
    if (emailNorm && patient.email && normalizeEmail(patient.email) === emailNorm) {
      return {
        duplicate: true,
        reason: `Já existe um paciente cadastrado com este e-mail (${patient.fullName}).`,
      };
    }
    if (digits.length >= 10 && patient.phoneDigits.length >= 10 && patient.phoneDigits === digits) {
      return {
        duplicate: true,
        reason: `Já existe um paciente cadastrado com este telefone (${patient.fullName}).`,
      };
    }
  }

  return { duplicate: false };
}

class ProfessionalPatientStorageService {
  private patientsCache: ProfessionalPatient[] = [];
  private listeners: Set<(patients: ProfessionalPatient[]) => void> = new Set();
  private unsub: Unsubscribe | null = null;
  private activeUid: string | null = null;
  private synced = false;

  public hasSynced(): boolean {
    return this.synced;
  }

  public startAuthSync(uid: string, role: UserRole, isAdmin = false): void {
    if (this.activeUid === uid && this.unsub) return;
    this.stopAuthSync();
    this.activeUid = uid;

    if (!isProfessionalRole(role) && !isAdmin) {
      this.synced = true;
      return;
    }

    const q = isAdmin
      ? collection(db, 'professionalPatients')
      : query(collection(db, 'professionalPatients'), where('professionalId', '==', uid));

    this.unsub = onSnapshot(
      q,
      snapshot => {
        const docs: ProfessionalPatient[] = [];
        snapshot.forEach(d => docs.push(d.data() as ProfessionalPatient));
        this.patientsCache = docs;
        this.synced = true;
        this.notifyListeners();
      },
      error => {
        this.synced = true;
        handleFirestoreError(error, OperationType.LIST, 'professionalPatients');
      }
    );
  }

  public stopAuthSync(): void {
    if (this.unsub) {
      try {
        this.unsub();
      } catch {
        // ignore
      }
      this.unsub = null;
    }
    this.activeUid = null;
    this.synced = false;
    this.patientsCache = [];
    this.notifyListeners();
  }

  private notifyListeners(): void {
    this.listeners.forEach(listener => {
      try {
        listener([...this.patientsCache]);
      } catch {
        // ignore isolated subscriber errors
      }
    });
  }

  subscribe(listener: (patients: ProfessionalPatient[]) => void): () => void {
    this.listeners.add(listener);
    listener([...this.patientsCache]);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getPatientsByProfessional(professionalId: string): ProfessionalPatient[] {
    return this.patientsCache.filter(p => p.professionalId === professionalId);
  }

  async fetchPatientByIdSecure(
    patientId: string,
    professionalId: string
  ): Promise<ProfessionalPatient | null> {
    if (!patientId || !professionalId || !/^[a-zA-Z0-9_.-]{1,128}$/.test(patientId)) {
      return null;
    }

    const cached = this.patientsCache.find(
      p => p.id === patientId && p.professionalId === professionalId
    );
    if (cached) return cached;

    try {
      const snap = await getDoc(doc(db, 'professionalPatients', patientId));
      if (!snap.exists()) return null;
      const data = snap.data() as ProfessionalPatient;
      if (data.professionalId !== professionalId) {
        return null;
      }
      this.patientsCache = [data, ...this.patientsCache.filter(p => p.id !== data.id)];
      this.notifyListeners();
      return data;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied' || code === 'not-found') {
        return null;
      }
      return null;
    }
  }

  async addPatient(
    professionalId: string,
    input: CreateProfessionalPatientInput,
    existingUnified: UnifiedProfessionalPatient[],
    options?: { id?: string; status?: 'active' | 'inactive' }
  ): Promise<ProfessionalPatient> {
    const fullName = input.fullName.trim().slice(0, 120);
    const phoneDigits = cleanNumeric(input.phone).slice(0, 11);
    const formattedPhone = maskPhone(phoneDigits);
    const emailNorm = normalizeEmail(input.email).slice(0, 150);
    const birthDate = (input.birthDate || '').trim();
    const notes = (input.notes || '').trim().slice(0, 2000);

    if (!fullName) {
      throw new Error('Por favor, informe o nome completo do paciente.');
    }
    if (phoneDigits.length < 10) {
      throw new Error('Por favor, informe um telefone / WhatsApp válido com DDD.');
    }
    if (emailNorm && !isValidOptionalEmail(emailNorm)) {
      throw new Error('Por favor, informe um endereço de e-mail válido.');
    }

    const dup = checkDuplicatePatient(existingUnified, emailNorm, phoneDigits);
    if (dup.duplicate) {
      throw new Error(dup.reason || 'Já existe um paciente cadastrado com estes dados.');
    }

    const now = new Date().toISOString();
    const safeCustomId =
      options?.id && /^[a-zA-Z0-9_.-]{1,128}$/.test(options.id) ? options.id : undefined;
    const id =
      safeCustomId ||
      'ppat_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 7);

    const newPatient: ProfessionalPatient = stripUndefinedDeep({
      id,
      professionalId,
      fullName,
      phone: formattedPhone,
      phoneDigits,
      email: emailNorm || undefined,
      birthDate: /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? birthDate : undefined,
      notes: notes || undefined,
      status: options?.status || 'active',
      createdAt: now,
      updatedAt: now,
    });

    const path = `professionalPatients/${id}`;
    try {
      await setDoc(doc(db, 'professionalPatients', id), newPatient);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }

    this.patientsCache = [newPatient, ...this.patientsCache.filter(p => p.id !== id)];
    this.notifyListeners();
    return newPatient;
  }

  async updatePatient(
    patientId: string,
    updates: UpdateProfessionalPatientInput
  ): Promise<ProfessionalPatient | undefined> {
    const current = this.patientsCache.find(p => p.id === patientId);
    if (!current) return undefined;

    const now = new Date().toISOString();
    const nextPhoneDigits =
      updates.phone !== undefined ? cleanNumeric(updates.phone).slice(0, 11) : current.phoneDigits;
    const nextPhone = updates.phone !== undefined ? maskPhone(nextPhoneDigits) : current.phone;
    const nextEmail =
      updates.email !== undefined ? normalizeEmail(updates.email).slice(0, 150) : current.email;

    if (updates.fullName !== undefined && !updates.fullName.trim()) {
      throw new Error('O nome completo do paciente não pode ficar vazio.');
    }
    if (updates.phone !== undefined && nextPhoneDigits.length < 10) {
      throw new Error('Por favor, informe um telefone / WhatsApp válido com DDD.');
    }
    if (updates.email !== undefined && nextEmail && !isValidOptionalEmail(nextEmail)) {
      throw new Error('Por favor, informe um endereço de e-mail válido.');
    }

    const updated: ProfessionalPatient = stripUndefinedDeep({
      ...current,
      fullName: updates.fullName !== undefined ? updates.fullName.trim().slice(0, 120) : current.fullName,
      phone: nextPhone,
      phoneDigits: nextPhoneDigits,
      email: nextEmail || undefined,
      birthDate: updates.birthDate !== undefined ? (updates.birthDate || undefined) : current.birthDate,
      notes: updates.notes !== undefined ? (updates.notes.trim().slice(0, 2000) || undefined) : current.notes,
      status: updates.status ?? current.status,
      updatedAt: now,
    });

    const path = `professionalPatients/${patientId}`;
    try {
      await updateDoc(doc(db, 'professionalPatients', patientId), stripUndefinedDeep({
        fullName: updated.fullName,
        phone: updated.phone,
        phoneDigits: updated.phoneDigits,
        email: updated.email ?? '',
        birthDate: updated.birthDate ?? '',
        notes: updated.notes ?? '',
        status: updated.status,
        updatedAt: updated.updatedAt,
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }

    this.patientsCache = this.patientsCache.map(p => (p.id === patientId ? updated : p));
    this.notifyListeners();
    return updated;
  }

  async deletePatient(patientId: string): Promise<void> {
    const path = `professionalPatients/${patientId}`;
    try {
      await deleteDoc(doc(db, 'professionalPatients', patientId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    this.patientsCache = this.patientsCache.filter(p => p.id !== patientId);
    this.notifyListeners();
  }
}

export const professionalPatientStorage = new ProfessionalPatientStorageService();
