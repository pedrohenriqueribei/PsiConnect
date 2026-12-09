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
  | 'delete_clinic_unit'
  | 'delete_testimonial'
  | 'grant_admin'
  | 'revoke_admin';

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
