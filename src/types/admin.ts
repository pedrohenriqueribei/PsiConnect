export type AdminSection =
  | 'overview'
  | 'verifications'
  | 'users'
  | 'units_moderation'
  | 'support'
  | 'settings';

export interface AdminAccount {
  uid: string;
  email: string;
  name?: string;
  role: 'admin';
  grantedAt: string;
  grantedBy?: string;
  lastAccessAt?: string;
}

export type EmailTemplateKey =
  | 'passwordReset'
  | 'emailVerification'
  | 'welcome'
  | 'professionalApproval'
  | 'appointmentConfirmation';

export interface EmailTemplate {
  subject: string;
  body: string;
}

export type PlatformEmailTemplates = Record<EmailTemplateKey, EmailTemplate>;

export const DEFAULT_EMAIL_TEMPLATES: PlatformEmailTemplates = {
  passwordReset: {
    subject: 'Redefinição de senha — {{plataforma}}',
    body: 'Olá, {{nome}}!\n\nRecebemos uma solicitação para redefinir a senha da sua conta na {{plataforma}} ({{email}}).\n\nPara cadastrar uma nova senha com segurança, acesse o link enviado:\n{{link}}\n\nSe você não solicitou essa alteração, ignore este e-mail ou entre em contato com nosso suporte pelo endereço {{email_suporte}}.\n\nAtenciosamente,\nEquipe {{plataforma}}',
  },
  emailVerification: {
    subject: 'Confirme seu endereço de e-mail — {{plataforma}}',
    body: 'Olá, {{nome}}!\n\nBem-vindo(a) à {{plataforma}}. Para liberar agendamentos, prontuários e formulários clínicos com segurança, confirme seu endereço de e-mail acessando o link abaixo:\n{{link}}\n\nEm caso de dúvidas, fale com nossa equipe em {{email_suporte}}.\n\nAtenciosamente,\nEquipe {{plataforma}}',
  },
  welcome: {
    subject: 'Boas-vindas à {{plataforma}}',
    body: 'Olá, {{nome}}!\n\nSua conta na {{plataforma}} ({{email}}) foi criada com sucesso.\n\nAgora você pode completar seu perfil, encontrar especialistas verificados e acompanhar seus atendimentos em um ambiente seguro e sigiloso.\n\nSe precisar de ajuda, escreva para {{email_suporte}}.\n\nAtenciosamente,\nEquipe {{plataforma}}',
  },
  professionalApproval: {
    subject: 'Cadastro profissional homologado — {{plataforma}}',
    body: 'Olá, {{nome}}!\n\nTemos o prazer de informar que sua solicitação profissional na {{plataforma}} foi homologada após a conferência de suas credenciais.\n\nSeu perfil já está publicado no catálogo e você pode configurar sua agenda de horários no painel profissional.\n\nDúvidas? Fale conosco em {{email_suporte}}.\n\nAtenciosamente,\nEquipe {{plataforma}}',
  },
  appointmentConfirmation: {
    subject: 'Confirmação de agendamento — {{plataforma}}',
    body: 'Olá, {{nome}}!\n\nSeu atendimento na {{plataforma}} foi confirmado para {{data}} às {{horario}}.\n\nAcesse seu painel alguns minutos antes do horário combinado para entrar na sala de atendimento.\n\nEm caso de imprevistos, utilize seu painel ou contate {{email_suporte}}.\n\nAtenciosamente,\nEquipe {{plataforma}}',
  },
};

export interface PlatformConfig {
  id: 'global';
  platformName: string;
  supportEmail: string;
  allowPatientRegistration: boolean;
  allowProfessionalRegistration: boolean;
  requireManualProfessionalApproval: boolean;
  socialCareEnabled: boolean;
  maxSessionHourlyRate: number;
  defaultSessionDuration: number;
  maintenanceBannerEnabled: boolean;
  maintenanceBannerMessage: string;
  emailTemplates: PlatformEmailTemplates;
  contactChannelsInitialized?: boolean;
  updatedAt: string;
  updatedBy: string;
}

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  id: 'global',
  platformName: 'PsiConnect',
  supportEmail: 'psiconnect.plataforma@gmail.com',
  allowPatientRegistration: true,
  allowProfessionalRegistration: true,
  requireManualProfessionalApproval: true,
  socialCareEnabled: true,
  maxSessionHourlyRate: 1000,
  defaultSessionDuration: 50,
  maintenanceBannerEnabled: false,
  maintenanceBannerMessage: '',
  emailTemplates: DEFAULT_EMAIL_TEMPLATES,
  contactChannelsInitialized: false,
  updatedAt: new Date(0).toISOString(),
  updatedBy: 'system',
};

export type AdminAuditAction =
  | 'approve_professional'
  | 'reject_professional'
  | 'revoke_professional'
  | 'update_platform_config'
  | 'update_contact_inquiry'
  | 'delete_contact_inquiry'
  | 'create_contact_channel'
  | 'update_contact_channel'
  | 'delete_contact_channel'
  | 'restore_contact_channels'
  | 'delete_clinic_unit'
  | 'delete_testimonial'
  | 'grant_admin'
  | 'revoke_admin'
  | 'reset_user_password'
  | 'request_user_password_change'
  | 'set_temporary_password';

export interface AdminAuditLog {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: AdminAuditAction;
  targetId?: string;
  targetLabel?: string;
  details: string;
  createdAt: string;
}
