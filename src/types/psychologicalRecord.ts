export type RecordStatus = 'active' | 'paused' | 'discharged' | 'abandoned' | 'referred';

export const RECORD_STATUS_LABELS: Record<RecordStatus, { label: string; color: string; bg: string; border: string }> = {
  active: { label: 'Ativo em Atendimento', color: 'text-emerald-800', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  paused: { label: 'Em Pausa Temporária', color: 'text-amber-800', bg: 'bg-amber-50', border: 'border-amber-200' },
  discharged: { label: 'Alta Clínica Concluída', color: 'text-sky-800', bg: 'bg-sky-50', border: 'border-sky-200' },
  abandoned: { label: 'Abandono de Tratamento', color: 'text-rose-800', bg: 'bg-rose-50', border: 'border-rose-200' },
  referred: { label: 'Encaminhado a Outro Especialista', color: 'text-purple-800', bg: 'bg-purple-50', border: 'border-purple-200' },
};

export type SuicideRiskLevel = 'none' | 'passive' | 'active' | 'imminent';
export type SelfHarmRiskLevel = 'none' | 'historical' | 'recent' | 'active';
export type ViolenceRiskLevel = 'none' | 'domestic' | 'third_party' | 'other';

export interface IdentifiedRisks {
  suicideRisk: SuicideRiskLevel;
  selfHarmRisk: SelfHarmRiskLevel;
  violenceRisk: ViolenceRiskLevel;
  hasActiveRisk: boolean;
  riskObservations?: string;
  safetyPlanActive?: boolean;
}

export type EvolutionTrend = 'melhora' | 'estavel' | 'piora';

export interface EvolutionScaleInfo {
  score: number; // 1 to 5
  trend: EvolutionTrend;
  label: string;
  description: string;
}

export const EVOLUTION_SCALE_MAP: Record<number, EvolutionScaleInfo> = {
  1: { score: 1, trend: 'piora', label: '1 - Piora Significativa', description: 'Agravamento acentuado de sintomas, sofrimento intenso ou crise aguda.' },
  2: { score: 2, trend: 'piora', label: '2 - Leve Piora', description: 'Oscilação negativa de humor, dificuldades pontuais ou reativação de queixas.' },
  3: { score: 3, trend: 'estavel', label: '3 - Estável / Sem Alterações', description: 'Manutenção do quadro clínico, sem recaídas nem ganhos substanciais.' },
  4: { score: 4, trend: 'melhora', label: '4 - Melhora Progressiva', description: 'Redução evidente de sintomas, adesão a tarefas e regulação emocional.' },
  5: { score: 5, trend: 'melhora', label: '5 - Melhora Expressiva / Excelente', description: 'Grande autonomia, resolução de conflitos centrais, aproximação da alta.' },
};

export interface SessionAttachment {
  id: string;
  name: string;
  category: 'test' | 'medical_report' | 'homework' | 'tcle' | 'other';
  url: string;
  size: string;
  uploadedAt: string;
}

export interface SessionVersionHistory {
  versionNumber: number;
  editedAt: string;
  editedBy: string;
  authorId: string;
  changesSummary: string;
  previousContent: {
    summaryContent: string;
    interventions: string;
    evolutionScore: number;
    evolutionTrend: EvolutionTrend;
    evolutionNotes: string;
    emotionalState: string;
    nextSessionTasks?: string;
  };
}

export interface EvolutionSession {
  id: string;
  sessionNumber: number; // 1, 2, 3...
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  modality: 'online' | 'presencial';
  emotionalState: string; // Estado emocional observado (ex: Ansioso, Eutímico, Lábil)
  summaryContent: string; // Resumo do conteúdo da sessão (dado sensível criptografado)
  interventions: string; // Intervenções e técnicas realizadas (dado sensível criptografado)
  evolutionTrend: EvolutionTrend;
  evolutionScore: number; // 1 a 5
  evolutionNotes: string; // Observações da evolução
  risks: IdentifiedRisks; // Ideação, autolesão, violência com alerta visual
  nextSessionTasks?: string; // Tarefas / orientações para a próxima sessão
  nextSessionAppointmentId?: string; // Vinculado a agendamento
  nextSessionDate?: string; // Data e horário previsto
  attachments?: SessionAttachment[];
  createdAt: string;
  updatedAt: string;
  versions: SessionVersionHistory[]; // Histórico imutável de alterações
  milestoneAchieved?: string; // Marco clínico alcançado nesta sessão
  milestoneCategory?: 'alliance' | 'insight' | 'symptom_reduction' | 'behavioral' | 'autonomy' | 'discharge';
}

export interface ClinicalMilestone {
  id: string;
  title: string;
  description: string;
  sessionNumber?: number;
  date: string;
  category: 'alliance' | 'insight' | 'symptom_reduction' | 'behavioral' | 'autonomy' | 'discharge';
  achieved: boolean;
  notes?: string;
}

export interface RecordIdentification {
  fullName: string;
  socialName?: string;
  birthDate: string; // YYYY-MM-DD
  gender: string; // Feminino, Masculino, Não-binário, Outro
  cpf: string;
  phone: string;
  email: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  zipCode: string;
  profession: string;
  education: string;
  maritalStatus: string;
}

export interface LegalGuardian {
  name: string;
  relationship: string; // Mãe, Pai, Tutor Legal, etc.
  cpf: string;
  contact: string;
}

export interface EmergencyContact {
  name: string;
  relationship: string;
  phonePrimary: string;
  phoneSecondary?: string;
}

export interface ResponsibleProfessional {
  id: string;
  name: string;
  type: 'psychologist' | 'therapist' | 'psychoanalyst' | 'pastor';
  role?: string;
  registration: string; // CRP, CRT, etc.
  email?: string;
}

export interface InitialDemand {
  chiefComplaint: string; // Queixa principal
  reasonForCare: string; // Motivo da busca
  treatmentStartDate: string; // Data de início
  referral?: string; // Encaminhamento (médico, escola, etc.)
}

export interface PatientClinicalHistory {
  familyHistory: string; // Dinâmica e histórico familiar
  socialHistory: string; // Rede de apoio, trabalho, social
  previousMentalHealth: string; // Saúde mental anterior e diagnósticos prévios
  medications: string; // Medicações em uso atual e dosagens
  psychiatricFollowUp: boolean; // Faz acompanhamento psiquiátrico?
  psychiatristName?: string;
  hospitalizationHistory: string; // Histórico de internações
}

export interface InitialAssessment {
  diagnosticHypothesis: string; // Hipótese diagnóstica / CID-11 / DSM-5 / Formulação
  theoreticalApproach: string; // TCC, Fenomenologia, Psicanálise, Gestalt, etc.
}

export interface TherapeuticPlan {
  goals: string[]; // Objetivos do tratamento
  sessionFrequency: 'weekly' | 'biweekly' | 'twice_weekly' | 'monthly';
  strategiesAndTechniques: string[];
  reassessmentMilestone?: string;
}

export interface ConsentsAndLGPD {
  tcleAccepted: boolean;
  tcleAcceptedAt?: string;
  lgpdAuthorized: boolean;
  lgpdAuthorizedAt?: string;
  signatureType: 'digital' | 'electronic' | 'manual';
  signedBy: string;
  consentDocumentUrl?: string;
}

export interface GeneralAttachment {
  id: string;
  name: string;
  category: 'tcle' | 'scale_inventory' | 'psychiatric_report' | 'school_report' | 'legal_document' | 'other';
  fileType: string;
  size: string;
  url?: string;
  uploadedAt: string;
  notes?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action:
    | 'visualizacao'
    | 'criacao_prontuario'
    | 'edicao_dados'
    | 'registro_sessao'
    | 'edicao_sessao'
    | 'exportacao_pdf'
    | 'alteracao_status';
  actorId: string;
  actorName: string;
  actorRole: string;
  ipOrDevice: string;
  details: string;
  legalBasis: string; // 'CFP Resolução 01/2009 & LGPD Art. 11'
}

export interface PsychologicalRecord {
  id: string;
  patientId: string;
  professionalId: string;
  createdAt: string;
  updatedAt: string;
  status: RecordStatus;
  closureDate?: string;
  closureReason?: string;

  // 1. Identificação
  identification: RecordIdentification;

  // 2. Responsável legal (obrigatório se menor de 18 anos)
  isMinor: boolean;
  legalGuardian?: LegalGuardian;

  // 3. Contato de emergência
  emergencyContact: EmergencyContact;

  // 4. Profissional responsável
  professional: ResponsibleProfessional;

  // 5. Demanda inicial
  initialDemand: InitialDemand;

  // 6. Histórico
  history: PatientClinicalHistory;

  // 7. Avaliação inicial
  initialAssessment: InitialAssessment;

  // 8. Plano terapêutico
  therapeuticPlan: TherapeuticPlan;

  // 9. Consentimentos
  consents: ConsentsAndLGPD;

  // Registros de Sessões (Evoluções)
  sessions: EvolutionSession[];

  // Marcos Clínicos da Jornada do Paciente
  milestones?: ClinicalMilestone[];

  // Anexos gerais do prontuário
  attachments: GeneralAttachment[];

  // Logs de Auditoria
  auditLogs: AuditLogEntry[];

  // Conformidade & Criptografia
  isEncrypted: boolean;
  encryptionAlgorithm: string;
  retentionUntil: string; // 5 anos mínimo conforme Resolução CFP 01/2009 art. 4º

  // Isolamento por tenant e valores dinâmicos configuráveis
  tenantId?: string;
  customFieldValues?: Record<string, string | number | boolean>; // Apenas campos 'compartilhavel'
  privateNotes?: Record<string, string | number | boolean>; // Em memória / persistido no subdoc privateNotes/author (estritamente sigiloso)
}

// =========================================================================
// Configuração Dinâmica do Prontuário & Controle de Sigilo por Campo
// =========================================================================

export type FieldPrivacy = 'compartilhavel' | 'sigiloso';
export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox';

export interface MedicalRecordFieldConfig {
  id: string;
  label: string;
  sectionId: string; // ex: 'identificacao', 'responsavel_legal', 'contato_emergencia', 'demanda', 'historico', 'avaliacao', 'consentimentos', 'anotacoes_pessoais'
  type: FieldType;
  placeholder?: string;
  options?: string[]; // usado quando type === 'select'
  required: boolean;
  isSystemField: boolean; // true = campo nativo normativo obrigatório (impede exclusão)
  isNativeOptional?: boolean; // true = campo nativo opcional (pode ter privacidade ajustada, não pode quebrar o schema)
  privacy: FieldPrivacy; // define se entra no PDF/compartilhamento ou se é exclusivo do profissional
  order: number;
}

export interface MedicalRecordSectionConfig {
  id: string;
  badgeLabel: string; // ex: '1', '2', '3', '5', '6', '7 & 8', '9 & 10', '+'
  title: string;
  description?: string;
  isSystemSection: boolean;
  isPrivateByDefault?: boolean;
  order: number;
}

export interface ProfessionalRecordTemplate {
  professionalId: string;
  tenantId: string;
  updatedAt: string;
  sections: MedicalRecordSectionConfig[];
  fields: MedicalRecordFieldConfig[];
}

export interface RecordPrivateNotesDoc {
  recordId: string;
  professionalId: string;
  tenantId: string;
  notes: Record<string, string | number | boolean>;
  updatedAt: string;
}

export const TEMPLATE_LIMITS = {
  MAX_SECTIONS: 25,
  MAX_FIELDS: 80,
  MAX_LABEL_LEN: 120,
  MAX_PLACEHOLDER_LEN: 200,
  MAX_OPTION_LEN: 100,
  MAX_OPTIONS_COUNT: 30,
  MAX_SECTION_TITLE_LEN: 120,
  MAX_SECTION_DESC_LEN: 300,
  MAX_CUSTOM_VALUE_LEN: 4000,
} as const;

export const DEFAULT_RECORD_SECTIONS: MedicalRecordSectionConfig[] = [
  {
    id: 'identificacao',
    badgeLabel: '1',
    title: '1. Identificação',
    description: 'Dados cadastrais e de contato obrigatórios do paciente.',
    isSystemSection: true,
    order: 0,
  },
  {
    id: 'responsavel_legal',
    badgeLabel: '2',
    title: '2. Responsável Legal',
    description: 'Obrigatório por lei para pacientes menores de 18 anos.',
    isSystemSection: true,
    order: 1,
  },
  {
    id: 'contato_emergencia',
    badgeLabel: '3',
    title: '3. Contato de Emergência',
    description: 'Pessoa de confiança para acionamento em situações críticas.',
    isSystemSection: true,
    order: 2,
  },
  {
    id: 'demanda',
    badgeLabel: '5',
    title: '5. Demanda Inicial',
    description: 'Queixa principal, motivo da busca e encaminhamento.',
    isSystemSection: true,
    order: 3,
  },
  {
    id: 'historico',
    badgeLabel: '6',
    title: '6. Histórico Clínico e Social',
    description: 'Antecedentes familiares, rede de apoio, saúde mental e medicações.',
    isSystemSection: true,
    order: 4,
  },
  {
    id: 'avaliacao',
    badgeLabel: '7 & 8',
    title: '7 & 8. Avaliação Inicial & Plano Terapêutico',
    description: 'Hipótese diagnóstica, abordagem teórica e objetivos pactuados.',
    isSystemSection: true,
    order: 5,
  },
  {
    id: 'consentimentos',
    badgeLabel: '9 & 10',
    title: '9 & 10. Consentimentos & LGPD',
    description: 'Termo de Consentimento Livre e Esclarecido (TCLE) e autorização LGPD.',
    isSystemSection: true,
    order: 6,
  },
];

export const DEFAULT_RECORD_FIELDS: MedicalRecordFieldConfig[] = [
  // 1. Identificação
  { id: 'fullName', label: 'Nome Completo', sectionId: 'identificacao', type: 'text', placeholder: 'Nome civil completo do paciente', required: true, isSystemField: true, privacy: 'compartilhavel', order: 0 },
  { id: 'socialName', label: 'Nome Social', sectionId: 'identificacao', type: 'text', placeholder: 'Se houver', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 1 },
  { id: 'birthDate', label: 'Data de Nascimento', sectionId: 'identificacao', type: 'date', required: true, isSystemField: true, privacy: 'compartilhavel', order: 2 },
  { id: 'gender', label: 'Sexo / Gênero', sectionId: 'identificacao', type: 'select', options: ['Feminino', 'Masculino', 'Não-binário', 'Outro'], required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 3 },
  { id: 'cpf', label: 'CPF', sectionId: 'identificacao', type: 'text', placeholder: '000.000.000-00', required: true, isSystemField: true, privacy: 'compartilhavel', order: 4 },
  { id: 'phone', label: 'Telefone', sectionId: 'identificacao', type: 'text', placeholder: '(11) 90000-0000', required: true, isSystemField: true, privacy: 'compartilhavel', order: 5 },
  { id: 'email', label: 'E-mail', sectionId: 'identificacao', type: 'text', placeholder: 'paciente@exemplo.com', required: true, isSystemField: true, privacy: 'compartilhavel', order: 6 },
  { id: 'maritalStatus', label: 'Estado Civil', sectionId: 'identificacao', type: 'select', options: ['Solteiro(a)', 'Casado(a)', 'União Estável', 'Divorciado(a)', 'Viúvo(a)'], required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 7 },
  { id: 'profession', label: 'Profissão / Ocupação', sectionId: 'identificacao', type: 'text', placeholder: 'Ex: Engenheiro, Estudante...', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 8 },
  { id: 'education', label: 'Escolaridade', sectionId: 'identificacao', type: 'select', options: ['Ensino Fundamental', 'Ensino Médio Incompleto', 'Ensino Médio Completo', 'Superior Incompleto', 'Superior Completo', 'Pós-graduação Completa'], required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 9 },
  { id: 'cityState', label: 'Cidade / UF', sectionId: 'identificacao', type: 'text', placeholder: 'Ex: São Paulo / SP', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 10 },

  // 2. Responsável Legal
  { id: 'guardianName', label: 'Nome do Responsável', sectionId: 'responsavel_legal', type: 'text', placeholder: 'Nome completo do pai, mãe ou tutor', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 0 },
  { id: 'guardianRelationship', label: 'Parentesco', sectionId: 'responsavel_legal', type: 'text', placeholder: 'Ex: Mãe, Pai, Tutor Legal', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 1 },
  { id: 'guardianCpf', label: 'CPF do Responsável', sectionId: 'responsavel_legal', type: 'text', placeholder: '000.000.000-00', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 2 },
  { id: 'guardianContact', label: 'Contato do Responsável', sectionId: 'responsavel_legal', type: 'text', placeholder: 'Telefone e e-mail do responsável', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 3 },

  // 3. Contato de Emergência
  { id: 'emergencyName', label: 'Nome do Contato', sectionId: 'contato_emergencia', type: 'text', placeholder: 'Nome do contato de confiança', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 0 },
  { id: 'emergencyRelationship', label: 'Vínculo / Parentesco', sectionId: 'contato_emergencia', type: 'text', placeholder: 'Ex: Cônjuge, Irmão, Amigo...', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 1 },
  { id: 'emergencyPhonePrimary', label: 'Telefone de Emergência', sectionId: 'contato_emergencia', type: 'text', placeholder: '(11) 90000-0000', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 2 },

  // 5. Demanda Inicial
  { id: 'chiefComplaint', label: 'Queixa Principal', sectionId: 'demanda', type: 'textarea', placeholder: 'Descreva a queixa que motivou a procura do atendimento...', required: true, isSystemField: true, privacy: 'compartilhavel', order: 0 },
  { id: 'reasonForCare', label: 'Motivo da Busca', sectionId: 'demanda', type: 'text', placeholder: 'Ex: Sofrimento psíquico, recomendação médica...', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 1 },
  { id: 'referral', label: 'Encaminhamento', sectionId: 'demanda', type: 'text', placeholder: 'Ex: Psiquiatra, Escola, Busca espontânea...', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 2 },

  // 6. Histórico Clínico e Social
  { id: 'familyHistory', label: 'Histórico Familiar', sectionId: 'historico', type: 'textarea', placeholder: 'Dinâmica familiar, antecedentes de saúde mental...', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 0 },
  { id: 'socialHistory', label: 'Histórico Social', sectionId: 'historico', type: 'textarea', placeholder: 'Trabalho, lazer, rede de apoio e vínculos sociais...', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 1 },
  { id: 'previousMentalHealth', label: 'Saúde Mental Anterior', sectionId: 'historico', type: 'text', placeholder: 'Tratamentos prévios, psicoterapias passadas...', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 2 },
  { id: 'medications', label: 'Uso de Medicações', sectionId: 'historico', type: 'text', placeholder: 'Fármacos contínuos e dosagens...', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 3 },

  // 7 & 8. Avaliação Inicial & Plano Terapêutico
  { id: 'diagnosticHypothesis', label: 'Hipótese Diagnóstica / Impressão Clínica', sectionId: 'avaliacao', type: 'text', placeholder: 'Ex: F41.1 - Ansiedade Generalizada ou formulação inicial', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 0 },
  { id: 'theoreticalApproach', label: 'Abordagem Teórica', sectionId: 'avaliacao', type: 'text', placeholder: 'Ex: TCC, Psicanálise, Gestalt-terapia...', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 1 },
  { id: 'goalsText', label: 'Objetivos do Plano Terapêutico', sectionId: 'avaliacao', type: 'textarea', placeholder: 'Um objetivo por linha', required: false, isSystemField: false, isNativeOptional: true, privacy: 'compartilhavel', order: 2 },

  // 9 & 10. Consentimentos & LGPD
  { id: 'tcleAccepted', label: 'TCLE', sectionId: 'consentimentos', type: 'checkbox', required: true, isSystemField: true, privacy: 'compartilhavel', order: 0 },
  { id: 'lgpdAuthorized', label: 'LGPD', sectionId: 'consentimentos', type: 'checkbox', required: true, isSystemField: true, privacy: 'compartilhavel', order: 1 },
];

