import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Trash2,
  Edit3,
  Lock,
  Globe,
  RotateCcw,
  Save,
  ArrowUp,
  ArrowDown,
  Shield,
  SlidersHorizontal,
  FolderPlus,
  CheckCircle2,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import {
  FieldPrivacy,
  FieldType,
  MedicalRecordFieldConfig,
  MedicalRecordSectionConfig,
  ProfessionalRecordTemplate,
  TEMPLATE_LIMITS,
} from '../../types/psychologicalRecord';
import { recordTemplateStorage } from '../../services/recordTemplateStorage';

interface RecordConfigDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  professionalId: string;
  tenantId?: string;
  onTemplateSaved?: (template: ProfessionalRecordTemplate) => void;
}

const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  text: 'Texto curto',
  textarea: 'Texto longo',
  number: 'Número',
  date: 'Data',
  select: 'Seleção única',
  checkbox: 'Caixa de seleção',
};

const NEW_SECTION_OPTION = '__new_section__';

interface FieldDraft {
  id?: string;
  label: string;
  sectionId: string;
  type: FieldType;
  placeholder: string;
  optionsText: string;
  required: boolean;
  privacy: FieldPrivacy;
}

const emptyDraft = (defaultSectionId: string, defaultPrivacy: FieldPrivacy = 'compartilhavel'): FieldDraft => ({
  label: '',
  sectionId: defaultSectionId,
  type: 'text',
  placeholder: '',
  optionsText: '',
  required: false,
  privacy: defaultPrivacy,
});

export const RecordConfigDrawer: React.FC<RecordConfigDrawerProps> = ({
  isOpen,
  onClose,
  professionalId,
  tenantId,
  onTemplateSaved,
}) => {
  const [template, setTemplate] = useState<ProfessionalRecordTemplate>(() =>
    recordTemplateStorage.getTemplate(professionalId, tenantId)
  );
  const [hasChanges, setHasChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Add/Edit Field Modal Panel
  const [fieldEditorOpen, setFieldEditorOpen] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [fieldDraft, setFieldDraft] = useState<FieldDraft>(() => emptyDraft('demanda'));
  const [inlineNewSectionTitle, setInlineNewSectionTitle] = useState('');
  const [inlineNewSectionPrivate, setInlineNewSectionPrivate] = useState(true);
  const [fieldEditorError, setFieldEditorError] = useState('');

  // New Section Panel
  const [newSectionOpen, setNewSectionOpen] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionDesc, setNewSectionDesc] = useState('');
  const [newSectionPrivateDefault, setNewSectionPrivateDefault] = useState(true);

  // Restore Default Confirm
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);

  // Delete Section Confirm
  const [pendingDeleteSectionId, setPendingDeleteSectionId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const loaded = recordTemplateStorage.getTemplate(professionalId, tenantId);
    setTemplate(loaded);
    setHasChanges(false);
    setFeedback(null);
    setFieldEditorOpen(false);
    setNewSectionOpen(false);
    setConfirmRestoreOpen(false);
    setPendingDeleteSectionId(null);
  }, [isOpen, professionalId, tenantId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmRestoreOpen && !pendingDeleteSectionId) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose, confirmRestoreOpen, pendingDeleteSectionId]);

  if (!isOpen) return null;

  const sortedSections = [...template.sections].sort((a, b) => a.order - b.order);
  const totalFields = template.fields.length;
  const shareableCount = template.fields.filter(f => f.privacy === 'compartilhavel').length;
  const privateCount = template.fields.filter(f => f.privacy === 'sigiloso').length;

  const createCustomSectionObject = (
    title: string,
    description: string | undefined,
    isPrivateByDefault: boolean
  ): MedicalRecordSectionConfig => {
    const slug = title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 48);
    const id = `${slug || 'secao'}_${Date.now().toString(36)}`;
    return {
      id,
      badgeLabel: isPrivateByDefault ? 'S' : '+',
      title: title.trim().slice(0, TEMPLATE_LIMITS.MAX_SECTION_TITLE_LEN),
      description: description?.trim()
        ? description.trim().slice(0, TEMPLATE_LIMITS.MAX_SECTION_DESC_LEN)
        : undefined,
      isSystemSection: false,
      isPrivateByDefault,
      order: template.sections.length,
    };
  };

  const handleTogglePrivacy = (fieldId: string) => {
    setTemplate(prev => ({
      ...prev,
      fields: prev.fields.map(f => {
        if (f.id !== fieldId || f.isSystemField) return f;
        return {
          ...f,
          privacy: f.privacy === 'compartilhavel' ? 'sigiloso' : 'compartilhavel',
        };
      }),
    }));
    setHasChanges(true);
    setFeedback(null);
  };

  const handleMoveField = (field: MedicalRecordFieldConfig, direction: 'up' | 'down') => {
    setTemplate(prev => {
      const sectionFields = prev.fields
        .filter(f => f.sectionId === field.sectionId)
        .sort((a, b) => a.order - b.order);
      const currentIndex = sectionFields.findIndex(f => f.id === field.id);
      const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
      if (targetIndex < 0 || targetIndex >= sectionFields.length) return prev;

      const reordered = [...sectionFields];
      const [moved] = reordered.splice(currentIndex, 1);
      reordered.splice(targetIndex, 0, moved);

      const newOrderMap = new Map<string, number>();
      reordered.forEach((f, idx) => newOrderMap.set(f.id, idx));

      return {
        ...prev,
        fields: prev.fields.map(f =>
          newOrderMap.has(f.id) ? { ...f, order: newOrderMap.get(f.id)! } : f
        ),
      };
    });
    setHasChanges(true);
  };

  const handleDeleteField = (fieldId: string) => {
    setTemplate(prev => {
      const target = prev.fields.find(f => f.id === fieldId);
      if (!target || target.isSystemField || target.isNativeOptional) return prev;
      return {
        ...prev,
        fields: prev.fields.filter(f => f.id !== fieldId),
      };
    });
    setHasChanges(true);
    setFeedback(null);
  };

  const openAddField = (sectionId?: string) => {
    const targetSec = sectionId
      ? template.sections.find(s => s.id === sectionId)
      : sortedSections[0];
    setEditingFieldId(null);
    setFieldDraft(
      emptyDraft(
        targetSec?.id || 'demanda',
        targetSec?.isPrivateByDefault ? 'sigiloso' : 'compartilhavel'
      )
    );
    setInlineNewSectionTitle('');
    setInlineNewSectionPrivate(true);
    setFieldEditorError('');
    setFieldEditorOpen(true);
    setNewSectionOpen(false);
  };

  const openEditField = (field: MedicalRecordFieldConfig) => {
    if (field.isSystemField) return;
    setEditingFieldId(field.id);
    setFieldDraft({
      id: field.id,
      label: field.label,
      sectionId: field.sectionId,
      type: field.type,
      placeholder: field.placeholder || '',
      optionsText: field.options ? field.options.join('\n') : '',
      required: field.required,
      privacy: field.privacy,
    });
    setInlineNewSectionTitle('');
    setFieldEditorError('');
    setFieldEditorOpen(true);
    setNewSectionOpen(false);
  };

  const handleSaveFieldDraft = (e: React.FormEvent) => {
    e.preventDefault();
    setFieldEditorError('');

    const editingExisting = editingFieldId
      ? template.fields.find(f => f.id === editingFieldId)
      : null;

    if (!editingExisting?.isNativeOptional && !fieldDraft.label.trim()) {
      setFieldEditorError('Informe o Nome do Campo (Label).');
      return;
    }

    let finalSectionId = fieldDraft.sectionId;
    let updatedSections = [...template.sections];

    if (fieldDraft.sectionId === NEW_SECTION_OPTION) {
      if (!inlineNewSectionTitle.trim()) {
        setFieldEditorError('Informe o nome da nova seção de destino.');
        return;
      }
      if (updatedSections.length >= TEMPLATE_LIMITS.MAX_SECTIONS) {
        setFieldEditorError(`Limite máximo de ${TEMPLATE_LIMITS.MAX_SECTIONS} seções atingido.`);
        return;
      }
      const created = createCustomSectionObject(
        inlineNewSectionTitle,
        inlineNewSectionPrivate
          ? 'Seção exclusiva do profissional — omitida em exportações e compartilhamentos.'
          : undefined,
        inlineNewSectionPrivate
      );
      updatedSections.push(created);
      finalSectionId = created.id;
    }

    const parsedOptions =
      fieldDraft.type === 'select'
        ? fieldDraft.optionsText
            .split('\n')
            .map(s => s.trim())
            .filter(Boolean)
            .slice(0, TEMPLATE_LIMITS.MAX_OPTIONS_COUNT)
        : undefined;

    if (!editingExisting?.isNativeOptional && fieldDraft.type === 'select' && (!parsedOptions || parsedOptions.length === 0)) {
      setFieldEditorError('Adicione pelo menos uma opção (uma por linha) para campos de seleção única.');
      return;
    }

    if (editingFieldId && editingExisting) {
      setTemplate(prev => ({
        ...prev,
        sections: updatedSections,
        fields: prev.fields.map(f => {
          if (f.id !== editingFieldId) return f;
          if (f.isNativeOptional) {
            return {
              ...f,
              placeholder: fieldDraft.placeholder.trim().slice(0, TEMPLATE_LIMITS.MAX_PLACEHOLDER_LEN) || undefined,
              required: fieldDraft.required,
              privacy: fieldDraft.privacy,
            };
          }
          return {
            ...f,
            label: fieldDraft.label.trim().slice(0, TEMPLATE_LIMITS.MAX_LABEL_LEN),
            sectionId: finalSectionId,
            type: fieldDraft.type,
            placeholder: fieldDraft.placeholder.trim().slice(0, TEMPLATE_LIMITS.MAX_PLACEHOLDER_LEN) || undefined,
            options: parsedOptions,
            required: fieldDraft.required,
            privacy: fieldDraft.privacy,
          };
        }),
      }));
    } else {
      if (template.fields.length >= TEMPLATE_LIMITS.MAX_FIELDS) {
        setFieldEditorError(`Limite máximo de ${TEMPLATE_LIMITS.MAX_FIELDS} campos atingido.`);
        return;
      }
      const inTargetCount = template.fields.filter(f => f.sectionId === finalSectionId).length;
      const newField: MedicalRecordFieldConfig = {
        id: `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        label: fieldDraft.label.trim().slice(0, TEMPLATE_LIMITS.MAX_LABEL_LEN),
        sectionId: finalSectionId,
        type: fieldDraft.type,
        placeholder: fieldDraft.placeholder.trim().slice(0, TEMPLATE_LIMITS.MAX_PLACEHOLDER_LEN) || undefined,
        options: parsedOptions,
        required: fieldDraft.required,
        isSystemField: false,
        isNativeOptional: false,
        privacy: fieldDraft.privacy,
        order: inTargetCount,
      };
      setTemplate(prev => ({
        ...prev,
        sections: updatedSections,
        fields: [...prev.fields, newField],
      }));
    }

    setHasChanges(true);
    setFieldEditorOpen(false);
    setEditingFieldId(null);
    setFeedback(null);
  };

  const handleAddSection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSectionTitle.trim()) return;
    if (template.sections.length >= TEMPLATE_LIMITS.MAX_SECTIONS) {
      setFeedback({ type: 'error', message: `Limite máximo de ${TEMPLATE_LIMITS.MAX_SECTIONS} seções atingido.` });
      return;
    }

    const created = createCustomSectionObject(
      newSectionTitle,
      newSectionDesc ||
        (newSectionPrivateDefault
          ? 'Anotações pessoais e técnicas restritas ao profissional autor.'
          : undefined),
      newSectionPrivateDefault
    );

    setTemplate(prev => ({
      ...prev,
      sections: [...prev.sections, created],
    }));
    setNewSectionTitle('');
    setNewSectionDesc('');
    setNewSectionPrivateDefault(true);
    setNewSectionOpen(false);
    setHasChanges(true);
    setFeedback({
      type: 'success',
      message: `Seção "${created.title}" criada. Clique em "Salvar Configuração" para persistir.`,
    });
  };

  const handleDeleteSection = (sectionId: string) => {
    setTemplate(prev => ({
      ...prev,
      sections: prev.sections.filter(s => s.id !== sectionId),
      fields: prev.fields.filter(f => f.sectionId !== sectionId || f.isSystemField || f.isNativeOptional),
    }));
    setPendingDeleteSectionId(null);
    setHasChanges(true);
  };

  const handleSaveTemplate = async () => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await recordTemplateStorage.saveTemplate({
        ...template,
        professionalId,
        tenantId: tenantId || professionalId,
      });
      if (res.success) {
        setTemplate(res.template);
        setHasChanges(false);
        setFeedback({
          type: 'success',
          message: 'Configuração do prontuário salva com sucesso e isolada para sua conta.',
        });
        onTemplateSaved?.(res.template);
      } else {
        setFeedback({ type: 'error', message: res.error || 'Não foi possível salvar a configuração.' });
      }
    } catch {
      setFeedback({
        type: 'error',
        message: 'Erro ao salvar configuração no banco de dados. Tente novamente.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmRestoreDefault = async () => {
    setIsSaving(true);
    setConfirmRestoreOpen(false);
    setFeedback(null);
    try {
      const res = await recordTemplateStorage.restoreDefault(professionalId, tenantId);
      setTemplate(res.template);
      setHasChanges(false);
      setFeedback({
        type: 'success',
        message: 'Campos e seções restaurados para o padrão nativo CFP/LGPD.',
      });
      onTemplateSaved?.(res.template);
    } catch {
      setFeedback({
        type: 'error',
        message: 'Não foi possível restaurar o padrão agora. Tente novamente.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const editingNativeOptional = editingFieldId
    ? Boolean(template.fields.find(f => f.id === editingFieldId)?.isNativeOptional)
    : false;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60 backdrop-blur-xs">
      {/* Backdrop click */}
      <div className="flex-1" onClick={onClose} aria-hidden="true" />

      {/* Wide Lateral Drawer */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="config-prontuario-title"
        className="relative w-full max-w-4xl bg-white dark:bg-slate-950 h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center border border-sky-400/30 shrink-0">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="config-prontuario-title" className="text-base font-bold truncate">
                Configurar Prontuário Clínico
              </h3>
              <p className="text-xs text-slate-400 truncate">
                Personalize seções, campos e nível de sigilo (salvo e isolado exclusivamente para o seu perfil)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors shrink-0"
            aria-label="Fechar configuração de prontuário"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary & Primary Controls Toolbar */}
        <div className="px-6 py-3.5 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 flex-wrap tabular-nums">
            <span>
              <strong className="text-slate-900 dark:text-white">{totalFields}</strong> campos
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
              <Globe className="w-3.5 h-3.5" />
              {shareableCount} compartilháveis
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
              <Lock className="w-3.5 h-3.5" />
              {privateCount} sigilosos
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setNewSectionOpen(prev => !prev);
                setFieldEditorOpen(false);
              }}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Nova Seção</span>
            </button>

            <button
              type="button"
              onClick={() => openAddField()}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar Campo</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          {/* Privacy Explanation Banner */}
          <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 flex items-start gap-3">
            <Shield className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
            <div className="text-slate-700 dark:text-slate-300 leading-relaxed space-y-0.5">
              <p className="font-semibold text-slate-900 dark:text-white">
                Controle real de sigilo na exportação e no banco de dados
              </p>
              <p>
                Campos marcados como <strong className="text-emerald-800 dark:text-emerald-300">Compartilhável</strong> entram normalmente em PDFs e compartilhamentos com o paciente. Campos marcados como <strong className="text-amber-800 dark:text-amber-300">Sigiloso</strong> são isolados em subdocumento restrito ao profissional autor e omitidos automaticamente de qualquer exportação.
              </p>
            </div>
          </div>

          {/* Feedback Alert */}
          {feedback && (
            <div
              className={`p-3 rounded-xl border flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border-rose-200 dark:border-rose-800'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {/* Create New Section Form */}
          {newSectionOpen && (
            <form
              onSubmit={handleAddSection}
              className="p-5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FolderPlus className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  <span>Criar Nova Seção</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setNewSectionOpen(false)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nome da Seção *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={TEMPLATE_LIMITS.MAX_SECTION_TITLE_LEN}
                    value={newSectionTitle}
                    onChange={e => setNewSectionTitle(e.target.value)}
                    placeholder="Ex: Anotações Pessoais / Sigilosas do Profissional"
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Descrição (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={TEMPLATE_LIMITS.MAX_SECTION_DESC_LEN}
                    value={newSectionDesc}
                    onChange={e => setNewSectionDesc(e.target.value)}
                    placeholder="Ex: Impressões clínicas reservadas e hipóteses internas."
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-slate-800 dark:text-slate-200 pt-1">
                <input
                  type="checkbox"
                  checked={newSectionPrivateDefault}
                  onChange={e => setNewSectionPrivateDefault(e.target.checked)}
                  className="rounded text-amber-600 focus:ring-amber-500"
                />
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                  Definir novos campos desta seção como Sigilosos por padrão
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setNewSectionOpen(false)}
                  className="px-3 py-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 font-bold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors"
                >
                  Criar Seção
                </button>
              </div>
            </form>
          )}

          {/* Add / Edit Field Form */}
          {fieldEditorOpen && (
            <form
              onSubmit={handleSaveFieldDraft}
              className="p-5 rounded-xl bg-white dark:bg-slate-900 border-2 border-sky-600/40 dark:border-sky-500/40 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Plus className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  <span>
                    {editingFieldId
                      ? editingNativeOptional
                        ? 'Ajustar Privacidade e Ajuda do Campo Nativo'
                        : 'Editar Campo Personalizado'
                      : 'Adicionar Novo Campo ao Prontuário'}
                  </span>
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setFieldEditorOpen(false);
                    setEditingFieldId(null);
                  }}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {fieldEditorError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{fieldEditorError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nome do Campo (Label) *
                  </label>
                  <input
                    type="text"
                    required={!editingNativeOptional}
                    disabled={editingNativeOptional}
                    maxLength={TEMPLATE_LIMITS.MAX_LABEL_LEN}
                    value={fieldDraft.label}
                    onChange={e => setFieldDraft(prev => ({ ...prev, label: e.target.value }))}
                    placeholder="Ex: Qualidade do sono, Impressões de contratransferência..."
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500 focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Seção de Destino
                  </label>
                  <select
                    disabled={editingNativeOptional}
                    value={fieldDraft.sectionId}
                    onChange={e => {
                      const val = e.target.value;
                      const sec = template.sections.find(s => s.id === val);
                      setFieldDraft(prev => ({
                        ...prev,
                        sectionId: val,
                        privacy:
                          !editingFieldId && sec?.isPrivateByDefault
                            ? 'sigiloso'
                            : prev.privacy,
                      }));
                    }}
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                  >
                    {sortedSections.map(sec => (
                      <option key={sec.id} value={sec.id}>
                        {sec.title}
                      </option>
                    ))}
                    {!editingNativeOptional && (
                      <option value={NEW_SECTION_OPTION}>+ Criar nova seção...</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de Entrada
                  </label>
                  <select
                    disabled={editingNativeOptional}
                    value={fieldDraft.type}
                    onChange={e =>
                      setFieldDraft(prev => ({ ...prev, type: e.target.value as FieldType }))
                    }
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800 focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                  >
                    <option value="text">Texto curto (text)</option>
                    <option value="textarea">Texto longo (textarea)</option>
                    <option value="number">Número (number)</option>
                    <option value="date">Data (date)</option>
                    <option value="select">Seleção única (select)</option>
                    <option value="checkbox">Caixa de seleção (checkbox)</option>
                  </select>
                </div>

                {fieldDraft.sectionId === NEW_SECTION_OPTION && !editingNativeOptional && (
                  <div className="sm:col-span-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      Nome da Nova Seção *
                    </label>
                    <input
                      type="text"
                      value={inlineNewSectionTitle}
                      onChange={e => setInlineNewSectionTitle(e.target.value)}
                      placeholder="Ex: Anotações Pessoais / Sigilosas do Profissional"
                      className="w-full px-3 py-1.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                    />
                    <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={inlineNewSectionPrivate}
                        onChange={e => setInlineNewSectionPrivate(e.target.checked)}
                        className="rounded text-amber-600"
                      />
                      <span>Seção sigilosa por padrão</span>
                    </label>
                  </div>
                )}

                {fieldDraft.type === 'select' && !editingNativeOptional && (
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Opções de Seleção (uma por linha) *
                    </label>
                    <textarea
                      rows={3}
                      value={fieldDraft.optionsText}
                      onChange={e =>
                        setFieldDraft(prev => ({ ...prev, optionsText: e.target.value }))
                      }
                      placeholder={'Leve\nModerado\nIntenso'}
                      className="w-full p-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Placeholder / Texto de Ajuda (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={TEMPLATE_LIMITS.MAX_PLACEHOLDER_LEN}
                    value={fieldDraft.placeholder}
                    onChange={e =>
                      setFieldDraft(prev => ({ ...prev, placeholder: e.target.value }))
                    }
                    placeholder="Dica exibida dentro do campo durante o preenchimento..."
                    className="w-full px-3 py-2 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                  />
                </div>

                {/* Privacy Selector */}
                <div className="sm:col-span-2 space-y-2">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Nível de Sigilo e Compartilhamento
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setFieldDraft(prev => ({ ...prev, privacy: 'compartilhavel' }))}
                      className={`p-3 rounded-xl border text-left transition-colors flex items-start gap-2.5 ${
                        fieldDraft.privacy === 'compartilhavel'
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500/40'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white block">
                          Compartilhável
                        </span>
                        <span className="text-[11px] text-slate-600 dark:text-slate-400">
                          Aparece normalmente em PDFs e compartilhamentos com o paciente.
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFieldDraft(prev => ({ ...prev, privacy: 'sigiloso' }))}
                      className={`p-3 rounded-xl border text-left transition-colors flex items-start gap-2.5 ${
                        fieldDraft.privacy === 'sigiloso'
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 ring-1 ring-amber-500/40'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white block">
                          Sigiloso (Exclusivo do Profissional)
                        </span>
                        <span className="text-[11px] text-slate-600 dark:text-slate-400">
                          Restrito ao autor. Omitido automaticamente de PDFs e visões do paciente.
                        </span>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Required Toggle */}
                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none text-slate-800 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={fieldDraft.required}
                      onChange={e =>
                        setFieldDraft(prev => ({ ...prev, required: e.target.checked }))
                      }
                      className="rounded text-sky-700 focus:ring-sky-600"
                    />
                    <span className="font-semibold">Campo obrigatório no preenchimento</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setFieldEditorOpen(false);
                    setEditingFieldId(null);
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 rounded-lg transition-colors"
                >
                  {editingFieldId ? 'Aplicar Alterações' : 'Adicionar ao Formulário'}
                </button>
              </div>
            </form>
          )}

          {/* Sections & Fields List */}
          <div className="space-y-5">
            {sortedSections.map(section => {
              const sectionFields = template.fields
                .filter(f => f.sectionId === section.id)
                .sort((a, b) => a.order - b.order);

              return (
                <div
                  key={section.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                >
                  {/* Section Header */}
                  <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                          section.isPrivateByDefault
                            ? 'bg-amber-600 text-white'
                            : 'bg-sky-700 text-white'
                        }`}
                      >
                        {section.badgeLabel}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-bold text-slate-900 dark:text-white text-xs">
                            {section.title}
                          </h4>
                          {section.isPrivateByDefault && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 px-2 py-0.5 rounded-full">
                              <Lock className="w-2.5 h-2.5" />
                              Seção Sigilosa
                            </span>
                          )}
                        </div>
                        {section.description && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {section.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openAddField(section.id)}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 dark:text-sky-300 bg-white dark:bg-slate-900 hover:bg-sky-50 dark:hover:bg-sky-950/50 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Campo</span>
                      </button>

                      {!section.isSystemSection && (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteSectionId(section.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                          title="Excluir seção personalizada"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Fields Table / List */}
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sectionFields.length === 0 ? (
                      <div className="px-4 py-6 text-center text-slate-400 dark:text-slate-500 text-[11px]">
                        Nenhum campo cadastrado nesta seção ainda. Clique em <strong>+ Campo</strong> acima para adicionar.
                      </div>
                    ) : (
                      sectionFields.map((field, idx) => {
                        const isNormative = field.isSystemField;
                        const isCustom = !field.isSystemField && !field.isNativeOptional;

                        return (
                          <div
                            key={field.id}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  {field.label}
                                  {field.required && <span className="text-rose-600 ml-0.5">*</span>}
                                </span>

                                {isNormative && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                                    Obrigatório (Normativo)
                                  </span>
                                )}

                                {isCustom && (
                                  <span className="text-[10px] font-semibold text-sky-700 dark:text-sky-400">
                                    Personalizado
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
                                <span>{FIELD_TYPE_LABELS[field.type]}</span>
                                {field.placeholder && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate max-w-xs">{field.placeholder}</span>
                                  </>
                                )}
                                {field.type === 'select' && field.options && field.options.length > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{field.options.length} opções</span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
                              {/* Privacy Badge / Toggle */}
                              {isNormative ? (
                                <span
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap"
                                  title="Campo normativo obrigatório: visibilidade fixa como compartilhável nos documentos oficiais."
                                >
                                  <Globe className="w-3 h-3" />
                                  <span>Compartilhável</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleTogglePrivacy(field.id)}
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                                    field.privacy === 'compartilhavel'
                                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100'
                                      : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 hover:bg-amber-100'
                                  }`}
                                  title="Clique para alternar entre Compartilhável (entra no PDF) e Sigiloso (exclusivo do profissional)"
                                >
                                  {field.privacy === 'compartilhavel' ? (
                                    <>
                                      <Globe className="w-3 h-3" />
                                      <span>Compartilhável</span>
                                    </>
                                  ) : (
                                    <>
                                      <Lock className="w-3 h-3" />
                                      <span>Sigiloso</span>
                                    </>
                                  )}
                                </button>
                              )}

                              {/* Reorder */}
                              <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveField(field, 'up')}
                                  className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition-colors"
                                  title="Mover para cima"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === sectionFields.length - 1}
                                  onClick={() => handleMoveField(field, 'down')}
                                  className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition-colors border-l border-slate-200 dark:border-slate-700"
                                  title="Mover para baixo"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {/* Edit & Delete */}
                              {!isNormative ? (
                                <button
                                  type="button"
                                  onClick={() => openEditField(field)}
                                  className="p-1.5 text-slate-500 hover:text-sky-700 dark:hover:text-sky-400 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors"
                                  title="Editar campo"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <span
                                  className="p-1.5 text-slate-300 dark:text-slate-600"
                                  title="Campo normativo obrigatório não pode ser excluído"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                </span>
                              )}

                              {isCustom && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteField(field.id)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                                  title="Remover campo personalizado"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-6 py-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setConfirmRestoreOpen(true)}
            disabled={isSaving}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-400 border border-slate-300 dark:border-slate-700 hover:border-rose-300 dark:hover:border-rose-800 rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar Padrão</span>
          </button>

          <div className="flex items-center gap-2.5 self-end sm:self-auto">
            {hasChanges && (
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                Alterações não salvas
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handleSaveTemplate}
              disabled={isSaving}
              className="flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-60 rounded-xl shadow-xs transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'Salvando...' : 'Salvar Configuração'}</span>
            </button>
          </div>
        </div>

        {/* Inline Confirmation Modal: Restore Default */}
        {confirmRestoreOpen && (
          <div className="absolute inset-0 z-10 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-6 max-w-md w-full space-y-4 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                    Restaurar Configuração Padrão?
                  </h4>
                  <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    Os campos e seções personalizados serão removidos da estrutura do formulário de abertura e todos os campos nativos retornarão ao padrão original. Prontuários já salvos não serão apagados.
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setConfirmRestoreOpen(false)}
                  className="px-3.5 py-2 font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmRestoreDefault}
                  className="px-4 py-2 font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg"
                >
                  Confirmar e Restaurar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Inline Confirmation Modal: Delete Custom Section */}
        {pendingDeleteSectionId && (
          <div className="absolute inset-0 z-10 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-6 max-w-md w-full space-y-4 text-xs">
              <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                Remover Seção Personalizada?
              </h4>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Os campos personalizados dentro desta seção serão removidos do modelo do formulário.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPendingDeleteSectionId(null)}
                  className="px-3.5 py-2 font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSection(pendingDeleteSectionId)}
                  className="px-4 py-2 font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg"
                >
                  Remover Seção
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
