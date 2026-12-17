export type ContactSubject =
  | 'support'
  | 'questions'
  | 'professional'
  | 'partnerships'
  | 'ethics'
  | 'other';

export interface ContactSubjectOption {
  value: ContactSubject;
  label: string;
}

export const CONTACT_SUBJECT_OPTIONS: ContactSubjectOption[] = [
  { value: 'support', label: 'Suporte Técnico' },
  { value: 'questions', label: 'Dúvidas Gerais' },
  { value: 'professional', label: 'Cadastro de Profissionais' },
  { value: 'partnerships', label: 'Parcerias & Convênios' },
  { value: 'ethics', label: 'Orientações sobre Sigilo & CFP' },
  { value: 'other', label: 'Outros Assuntos' }
];

export function getContactSubjectLabel(subject: string): string {
  const found = CONTACT_SUBJECT_OPTIONS.find(opt => opt.value === subject);
  return found ? found.label : subject || 'Assunto não informado';
}

export interface ContactFormData {
  name: string;
  email: string;
  phone: string;
  subject: ContactSubject | '';
  message: string;
}

export interface ContactFormErrors {
  name?: string;
  email?: string;
  phone?: string;
  subject?: string;
  message?: string;
}

export interface ContactInquiry extends ContactFormData {
  id: string;
  firestoreDocId?: string;
  protocol: string;
  status: 'pending' | 'in_progress' | 'reviewed' | 'resolved';
  source?: string;
  senderUid?: string;
  senderRole?: string;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  adminNotes?: string;
}

export interface ContactSubmissionResult {
  success: boolean;
  protocol: string;
  createdAt: string;
  error?: string;
}

export type ContactChannelType =
  | 'email'
  | 'whatsapp'
  | 'phone'
  | 'hours'
  | 'location'
  | 'link';

export interface ContactChannel {
  id: string;
  type: ContactChannelType;
  title: string;
  value: string;
  subtitle?: string;
  actionUrl?: string;
  badgeText?: string;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export type ContactChannelInput = Omit<
  ContactChannel,
  'id' | 'createdAt' | 'updatedAt' | 'updatedBy'
>;

export const CONTACT_CHANNEL_TYPE_OPTIONS: {
  value: ContactChannelType;
  label: string;
  placeholderValue: string;
  placeholderTitle: string;
  supportsCopy: boolean;
}[] = [
  {
    value: 'email',
    label: 'E-mail de Atendimento',
    placeholderTitle: 'Ex: E-mail de Suporte',
    placeholderValue: 'suporte@psiconnect.com.br',
    supportsCopy: true,
  },
  {
    value: 'whatsapp',
    label: 'WhatsApp',
    placeholderTitle: 'Ex: Atendimento via WhatsApp',
    placeholderValue: '(11) 98765-4321',
    supportsCopy: true,
  },
  {
    value: 'phone',
    label: 'Telefone / Central',
    placeholderTitle: 'Ex: Central Telefônica',
    placeholderValue: '(11) 4002-8922',
    supportsCopy: true,
  },
  {
    value: 'hours',
    label: 'Horário de Atendimento',
    placeholderTitle: 'Ex: Horário de Atendimento',
    placeholderValue: 'Segunda a Sexta: 08h às 20h',
    supportsCopy: false,
  },
  {
    value: 'location',
    label: 'Localização / Endereço',
    placeholderTitle: 'Ex: Localização & Abrangência',
    placeholderValue: 'Sede Operacional: São Paulo - SP',
    supportsCopy: false,
  },
  {
    value: 'link',
    label: 'Link / Rede Social / Outro Canal',
    placeholderTitle: 'Ex: Ouvidoria ou Instagram',
    placeholderValue: 'instagram.com/psiconnect',
    supportsCopy: false,
  },
];

export function getContactChannelTypeLabel(type: ContactChannelType): string {
  return CONTACT_CHANNEL_TYPE_OPTIONS.find(o => o.value === type)?.label || 'Canal de Contato';
}

export function isSafeActionUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('tel:')
  );
}

export function getSafeContactChannelHref(channel: Pick<ContactChannel, 'type' | 'value' | 'actionUrl'>): string | null {
  const custom = (channel.actionUrl || '').trim();
  if (custom) {
    return isSafeActionUrl(custom) ? custom : null;
  }
  const val = (channel.value || '').trim();
  if (!val) return null;

  if (channel.type === 'email') {
    return `mailto:${val}`;
  }
  if (channel.type === 'whatsapp') {
    const digits = val.replace(/\D/g, '');
    if (digits.length < 10) return null;
    const withCountry = digits.startsWith('55') ? digits : `55${digits}`;
    return `https://wa.me/${withCountry}`;
  }
  if (channel.type === 'phone') {
    const digits = val.replace(/\D/g, '');
    if (digits.length < 8) return null;
    const withCountry = digits.startsWith('55') ? digits : `55${digits}`;
    return `tel:+${withCountry}`;
  }
  if (channel.type === 'link') {
    if (val.startsWith('https://') || val.startsWith('http://')) {
      return val;
    }
    if (!val.includes(':') && val.includes('.')) {
      return `https://${val}`;
    }
  }
  return null;
}

export function buildDefaultContactChannels(
  supportEmail = 'suporte@psiconnect.com.br'
): ContactChannel[] {
  const now = new Date().toISOString();
  const cleanEmail = (supportEmail || 'suporte@psiconnect.com.br').trim();
  return [
    {
      id: 'ch_default_email',
      type: 'email',
      title: 'E-mail de Suporte',
      value: cleanEmail,
      subtitle: 'Resposta média em até 24h úteis',
      actionUrl: `mailto:${cleanEmail}`,
      isActive: true,
      displayOrder: 1,
      createdAt: now,
      updatedAt: now,
      updatedBy: 'system',
    },
    {
      id: 'ch_default_whatsapp',
      type: 'whatsapp',
      title: 'WhatsApp',
      value: '(11) 98765-4321',
      subtitle: 'Atendimento rápido via mensagem',
      badgeText: 'Online',
      actionUrl:
        'https://wa.me/5511987654321?text=Ol%C3%A1%2C%20gostaria%20de%20informa%C3%A7%C3%B5es%20sobre%20a%20plataforma%20PsiConnect',
      isActive: true,
      displayOrder: 2,
      createdAt: now,
      updatedAt: now,
      updatedBy: 'system',
    },
    {
      id: 'ch_default_phone',
      type: 'phone',
      title: 'Central Telefônica',
      value: '(11) 4002-8922',
      subtitle: 'Atendimento telefônico em dias úteis',
      actionUrl: 'tel:+551140028922',
      isActive: true,
      displayOrder: 3,
      createdAt: now,
      updatedAt: now,
      updatedBy: 'system',
    },
    {
      id: 'ch_default_hours',
      type: 'hours',
      title: 'Horário de Atendimento',
      value: 'Segunda a Sexta: 08h às 20h',
      subtitle: 'Sábados: 08h às 14h (Horário de Brasília)',
      isActive: true,
      displayOrder: 4,
      createdAt: now,
      updatedAt: now,
      updatedBy: 'system',
    },
    {
      id: 'ch_default_location',
      type: 'location',
      title: 'Localização & Abrangência',
      value: 'Sede Operacional: São Paulo - SP',
      subtitle: 'Atendimento 100% digital em todo o Brasil e para brasileiros no exterior',
      isActive: true,
      displayOrder: 5,
      createdAt: now,
      updatedAt: now,
      updatedBy: 'system',
    },
  ];
}

