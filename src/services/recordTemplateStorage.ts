import {
  DEFAULT_RECORD_FIELDS,
  DEFAULT_RECORD_SECTIONS,
  MedicalRecordFieldConfig,
  MedicalRecordSectionConfig,
  ProfessionalRecordTemplate,
  RecordPrivateNotesDoc,
  TEMPLATE_LIMITS,
} from '../types/psychologicalRecord';
import { UserRole, isProfessionalRole } from '../types';
import { db, OperationType, handleFirestoreError, stripUndefinedDeep } from './firebase';
import { doc, onSnapshot, setDoc, getDoc, Unsubscribe } from 'firebase/firestore';

export function buildDefaultRecordTemplate(professionalId: string, tenantId?: string): ProfessionalRecordTemplate {
  return {
    professionalId,
    tenantId: tenantId || professionalId,
    updatedAt: new Date().toISOString(),
    sections: DEFAULT_RECORD_SECTIONS.map(s => ({ ...s })),
    fields: DEFAULT_RECORD_FIELDS.map(f => ({
      ...f,
      options: f.options ? [...f.options] : undefined,
    })),
  };
}

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now().toString(36)}`;
}

export function sanitizeTemplateForFirestore(template: ProfessionalRecordTemplate): ProfessionalRecordTemplate {
  // Ensure all system sections and normative fields always exist
  const sectionsMap = new Map<string, MedicalRecordSectionConfig>();
  DEFAULT_RECORD_SECTIONS.forEach(s => {
    sectionsMap.set(s.id, { ...s });
  });

  (template.sections || []).slice(0, TEMPLATE_LIMITS.MAX_SECTIONS).forEach((sec, idx) => {
    if (!sec || !sec.id) return;
    const id = sanitizeId(sec.id, 'sec');
    if (sectionsMap.has(id)) {
      const existing = sectionsMap.get(id)!;
      sectionsMap.set(id, {
        ...existing,
        order: typeof sec.order === 'number' ? sec.order : existing.order,
      });
    } else {
      sectionsMap.set(id, {
        id,
        badgeLabel: (sec.badgeLabel || '+').slice(0, 12),
        title: (sec.title || 'Nova Seção').trim().slice(0, TEMPLATE_LIMITS.MAX_SECTION_TITLE_LEN),
        description: sec.description ? sec.description.trim().slice(0, TEMPLATE_LIMITS.MAX_SECTION_DESC_LEN) : undefined,
        isSystemSection: false,
        isPrivateByDefault: Boolean(sec.isPrivateByDefault),
        order: typeof sec.order === 'number' ? sec.order : idx,
      });
    }
  });

  const sections = Array.from(sectionsMap.values())
    .sort((a, b) => a.order - b.order)
    .map((s, idx) => ({ ...s, order: idx }));

  const validSectionIds = new Set(sections.map(s => s.id));
  const systemFieldIds = new Set(DEFAULT_RECORD_FIELDS.filter(f => f.isSystemField).map(f => f.id));
  const nativeOptionalMap = new Map(
    DEFAULT_RECORD_FIELDS.filter(f => !f.isSystemField).map(f => [f.id, f])
  );

  const incomingFieldsById = new Map<string, MedicalRecordFieldConfig>();
  (template.fields || []).forEach(f => {
    if (f && f.id) incomingFieldsById.set(f.id, f);
  });

  const sanitizedFields: MedicalRecordFieldConfig[] = [];

  // 1) Guarantee all normative system fields keep integrity & cannot be deleted
  DEFAULT_RECORD_FIELDS.filter(f => f.isSystemField).forEach(sysField => {
    const incoming = incomingFieldsById.get(sysField.id);
    sanitizedFields.push({
      ...sysField,
      options: sysField.options ? [...sysField.options] : undefined,
      required: true,
      isSystemField: true,
      privacy: 'compartilhavel',
      order: typeof incoming?.order === 'number' ? incoming.order : sysField.order,
    });
  });

  // 2) Keep native optional fields (privacy & order customizable, label/type locked for data integrity)
  DEFAULT_RECORD_FIELDS.filter(f => !f.isSystemField).forEach(optField => {
    const incoming = incomingFieldsById.get(optField.id);
    if (!incoming) {
      sanitizedFields.push({
        ...optField,
        options: optField.options ? [...optField.options] : undefined,
      });
      return;
    }
    sanitizedFields.push({
      ...optField,
      options: optField.options ? [...optField.options] : undefined,
      isSystemField: false,
      isNativeOptional: true,
      privacy: incoming.privacy === 'sigiloso' ? 'sigiloso' : 'compartilhavel',
      placeholder:
        typeof incoming.placeholder === 'string'
          ? incoming.placeholder.trim().slice(0, TEMPLATE_LIMITS.MAX_PLACEHOLDER_LEN)
          : optField.placeholder,
      required: Boolean(incoming.required),
      order: typeof incoming.order === 'number' ? incoming.order : optField.order,
    });
  });

  // 3) Append custom fields up to MAX_FIELDS
  (template.fields || []).forEach((f, idx) => {
    if (sanitizedFields.length >= TEMPLATE_LIMITS.MAX_FIELDS) return;
    if (!f || !f.id) return;
    if (systemFieldIds.has(f.id) || nativeOptionalMap.has(f.id)) return;

    const cleanId = sanitizeId(f.id, 'custom');
    if (sanitizedFields.some(existing => existing.id === cleanId)) return;

    const targetSectionId = validSectionIds.has(f.sectionId) ? f.sectionId : 'demanda';
    const validType = ['text', 'textarea', 'number', 'date', 'select', 'checkbox'].includes(f.type)
      ? f.type
      : 'text';
    const options =
      validType === 'select' && Array.isArray(f.options)
        ? f.options
            .map(o => String(o || '').trim().slice(0, TEMPLATE_LIMITS.MAX_OPTION_LEN))
            .filter(Boolean)
            .slice(0, TEMPLATE_LIMITS.MAX_OPTIONS_COUNT)
        : undefined;

    sanitizedFields.push({
      id: cleanId,
      label: (f.label || 'Campo Personalizado').trim().slice(0, TEMPLATE_LIMITS.MAX_LABEL_LEN),
      sectionId: targetSectionId,
      type: validType,
      placeholder: f.placeholder ? f.placeholder.trim().slice(0, TEMPLATE_LIMITS.MAX_PLACEHOLDER_LEN) : undefined,
      options,
      required: Boolean(f.required),
      isSystemField: false,
      isNativeOptional: false,
      privacy: f.privacy === 'sigiloso' ? 'sigiloso' : 'compartilhavel',
      order: typeof f.order === 'number' ? f.order : idx + 100,
    });
  });

  // Normalize ordering per section
  const normalizedFields: MedicalRecordFieldConfig[] = [];
  sections.forEach(sec => {
    const inSec = sanitizedFields
      .filter(f => f.sectionId === sec.id)
      .sort((a, b) => a.order - b.order)
      .map((f, idx) => ({ ...f, order: idx }));
    normalizedFields.push(...inSec);
  });

  return {
    professionalId: template.professionalId,
    tenantId: template.tenantId || template.professionalId,
    updatedAt: new Date().toISOString(),
    sections,
    fields: normalizedFields,
  };
}

class RecordTemplateStorageService {
  private templateCache: Map<string, ProfessionalRecordTemplate> = new Map();
  private listeners: Set<(template: ProfessionalRecordTemplate | null) => void> = new Set();
  private unsub: Unsubscribe | null = null;
  private activeUid: string | null = null;
  private privateNotesCache: Map<string, Record<string, string | number | boolean>> = new Map();

  public startAuthSync(uid: string, role: UserRole, isAdmin = false): void {
    if (this.activeUid === uid && this.unsub) return;
    this.stopAuthSync();
    this.activeUid = uid;

    if (!isProfessionalRole(role) && !isAdmin) {
      return;
    }

    const docRef = doc(db, 'recordTemplates', uid);
    this.unsub = onSnapshot(
      docRef,
      snapshot => {
        if (snapshot.exists()) {
          const raw = snapshot.data() as ProfessionalRecordTemplate;
          const normalized = sanitizeTemplateForFirestore({
            ...raw,
            professionalId: uid,
            tenantId: raw.tenantId || uid,
          });
          this.templateCache.set(uid, normalized);
          this.notifyListeners(normalized);
        } else {
          const fallback = buildDefaultRecordTemplate(uid, uid);
          this.templateCache.set(uid, fallback);
          this.notifyListeners(fallback);
        }
      },
      error => {
        handleFirestoreError(error, OperationType.GET, `recordTemplates/${uid}`);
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
    this.templateCache.clear();
    this.privateNotesCache.clear();
    this.notifyListeners(null);
  }

  private notifyListeners(template: ProfessionalRecordTemplate | null): void {
    this.listeners.forEach(listener => {
      try {
        listener(template ? this.cloneTemplate(template) : null);
      } catch {
        // ignore isolated subscriber errors
      }
    });
  }

  private cloneTemplate(template: ProfessionalRecordTemplate): ProfessionalRecordTemplate {
    return {
      ...template,
      sections: template.sections.map(s => ({ ...s })),
      fields: template.fields.map(f => ({
        ...f,
        options: f.options ? [...f.options] : undefined,
      })),
    };
  }

  public subscribe(
    professionalId: string,
    listener: (template: ProfessionalRecordTemplate | null) => void
  ): () => void {
    this.listeners.add(listener);
    if (professionalId) {
      listener(this.getTemplate(professionalId));
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getTemplate(professionalId: string, tenantId?: string): ProfessionalRecordTemplate {
    if (!professionalId) {
      return buildDefaultRecordTemplate('', '');
    }
    const cached = this.templateCache.get(professionalId);
    if (cached) {
      return this.cloneTemplate(cached);
    }
    return buildDefaultRecordTemplate(professionalId, tenantId || professionalId);
  }

  public async saveTemplate(
    template: ProfessionalRecordTemplate
  ): Promise<{ success: boolean; template: ProfessionalRecordTemplate; error?: string }> {
    if (!template.professionalId) {
      return {
        success: false,
        template,
        error: 'Profissional autenticado não identificado.',
      };
    }

    const sanitized = sanitizeTemplateForFirestore(template);
    this.templateCache.set(sanitized.professionalId, sanitized);
    this.notifyListeners(sanitized);

    const path = `recordTemplates/${sanitized.professionalId}`;
    try {
      await setDoc(doc(db, 'recordTemplates', sanitized.professionalId), stripUndefinedDeep(sanitized));
      return { success: true, template: this.cloneTemplate(sanitized) };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  public async restoreDefault(
    professionalId: string,
    tenantId?: string
  ): Promise<{ success: boolean; template: ProfessionalRecordTemplate }> {
    const def = buildDefaultRecordTemplate(professionalId, tenantId || professionalId);
    const res = await this.saveTemplate(def);
    return { success: res.success, template: res.template };
  }

  /**
   * Security helper: strictly returns only fields marked as 'compartilhavel'
   * for PDF export, patient portal views, or external sharing.
   */
  public getExportableFields(template: ProfessionalRecordTemplate): MedicalRecordFieldConfig[] {
    return (template.fields || []).filter(field => field.privacy === 'compartilhavel');
  }

  /**
   * Returns fields marked as 'sigiloso' (exclusive to authoring professional).
   */
  public getPrivateFields(template: ProfessionalRecordTemplate): MedicalRecordFieldConfig[] {
    return (template.fields || []).filter(field => field.privacy === 'sigiloso');
  }

  /**
   * Checks whether a specific native or custom field ID is shareable in exports.
   */
  public isFieldExportable(template: ProfessionalRecordTemplate, fieldId: string): boolean {
    const found = template.fields.find(f => f.id === fieldId);
    if (!found) return false;
    return found.privacy === 'compartilhavel';
  }

  /**
   * Splits dynamic custom field values strictly into shareable vs privateNotes maps
   * so 'sigiloso' data is never persisted inside the shareable customFieldValues map.
   */
  public splitCustomValuesByPrivacy(
    template: ProfessionalRecordTemplate,
    allValues: Record<string, string | number | boolean>
  ): {
    shareableValues: Record<string, string | number | boolean>;
    privateNotesValues: Record<string, string | number | boolean>;
  } {
    const shareableValues: Record<string, string | number | boolean> = {};
    const privateNotesValues: Record<string, string | number | boolean> = {};

    const customFields = template.fields.filter(f => !f.isSystemField && !f.isNativeOptional);

    customFields.forEach(field => {
      const raw = allValues[field.id];
      if (raw === undefined || raw === '') return;

      const value =
        typeof raw === 'string'
          ? raw.slice(0, TEMPLATE_LIMITS.MAX_CUSTOM_VALUE_LEN)
          : raw;

      if (field.privacy === 'sigiloso') {
        privateNotesValues[field.id] = value;
      } else {
        shareableValues[field.id] = value;
      }
    });

    return { shareableValues, privateNotesValues };
  }

  /**
   * Saves restricted professional-only private notes into the protected subcollection:
   * /psychologicalRecords/{recordId}/privateNotes/author
   */
  public async savePrivateNotes(
    recordId: string,
    professionalId: string,
    tenantId: string,
    notes: Record<string, string | number | boolean>
  ): Promise<void> {
    if (!recordId || !professionalId) return;
    this.privateNotesCache.set(recordId, { ...notes });

    const payload: RecordPrivateNotesDoc = {
      recordId,
      professionalId,
      tenantId: tenantId || professionalId,
      notes,
      updatedAt: new Date().toISOString(),
    };
    const path = `psychologicalRecords/${recordId}/privateNotes/author`;
    try {
      await setDoc(doc(db, 'psychologicalRecords', recordId, 'privateNotes', 'author'), stripUndefinedDeep(payload));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  /**
   * Reads restricted professional-only private notes for a specific record.
   * Only succeeds when request.auth.uid == parent.professionalId.
   */
  public async loadPrivateNotes(
    recordId: string
  ): Promise<Record<string, string | number | boolean>> {
    if (!recordId) return {};
    const cached = this.privateNotesCache.get(recordId);
    if (cached) return { ...cached };

    const path = `psychologicalRecords/${recordId}/privateNotes/author`;
    try {
      const snap = await getDoc(doc(db, 'psychologicalRecords', recordId, 'privateNotes', 'author'));
      if (snap.exists()) {
        const data = snap.data() as RecordPrivateNotesDoc;
        const notes = data?.notes && typeof data.notes === 'object' ? data.notes : {};
        this.privateNotesCache.set(recordId, { ...notes });
        return { ...notes };
      }
      return {};
    } catch (err) {
      console.warn('Não foi possível carregar notas sigilosas:', path, err);
      return {};
    }
  }

  public getCachedPrivateNotes(recordId: string): Record<string, string | number | boolean> {
    const cached = this.privateNotesCache.get(recordId);
    return cached ? { ...cached } : {};
  }
}

export const recordTemplateStorage = new RecordTemplateStorageService();
