import {
  AdminAccount,
  AdminAuditAction,
  AdminAuditLog,
  DEFAULT_EMAIL_TEMPLATES,
  DEFAULT_PLATFORM_CONFIG,
  EmailTemplateKey,
  PlatformConfig,
  PlatformEmailTemplates,
  ADMIN_BOOTSTRAP_EMAIL,
  ProfessionalType,
  User,
  isProfessionalRole,
} from '../types';
import {
  ContactChannel,
  ContactChannelInput,
  ContactInquiry,
  buildDefaultContactChannels,
  isSafeActionUrl,
} from '../types/contact';
import { ClinicUnit } from '../types/clinicUnit';
import { PatientTestimonial } from '../types';
import { db, auth, sendPasswordResetEmail, OperationType, handleFirestoreError, stripUndefinedDeep } from './firebase';
import { buildUserFirestoreWritePayload } from './storage';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  Unsubscribe,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

const PLATFORM_CONFIG_DOC = doc(db, 'platformConfig', 'global');

function isExcludedAdminUser(u: Partial<User>): boolean {
  if (!u) return false;
  if (u.role === 'admin' || u.isAdmin === true) return true;
  if (u.email && u.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) return true;
  return false;
}

function normalizeEmailTemplates(
  raw?: Partial<PlatformEmailTemplates>
): PlatformEmailTemplates {
  const keys: EmailTemplateKey[] = [
    'passwordReset',
    'emailVerification',
    'welcome',
    'professionalApproval',
    'appointmentConfirmation',
  ];
  const result = {} as PlatformEmailTemplates;
  for (const k of keys) {
    const fallback = DEFAULT_EMAIL_TEMPLATES[k];
    const incoming = raw?.[k];
    const subject = (incoming?.subject ?? '').trim().slice(0, 200);
    const body = (incoming?.body ?? '').trim().slice(0, 4000);
    result[k] = {
      subject: subject || fallback.subject,
      body: body || fallback.body,
    };
  }
  return result;
}

class AdminService {
  // --- Platform Config ---
  async fetchPlatformConfig(): Promise<PlatformConfig> {
    try {
      const snap = await getDoc(PLATFORM_CONFIG_DOC);
      if (snap.exists()) {
        const data = snap.data() as Partial<PlatformConfig>;
        return {
          ...DEFAULT_PLATFORM_CONFIG,
          ...data,
          id: 'global',
          emailTemplates: normalizeEmailTemplates(data.emailTemplates),
        };
      }
      return DEFAULT_PLATFORM_CONFIG;
    } catch {
      return DEFAULT_PLATFORM_CONFIG;
    }
  }

  async savePlatformConfig(
    config: Omit<PlatformConfig, 'id' | 'updatedAt' | 'updatedBy'>,
    adminUid: string,
    adminEmail: string
  ): Promise<PlatformConfig> {
    const existingSnap = await getDoc(PLATFORM_CONFIG_DOC).catch(() => null);
    const existingInitialized = existingSnap?.exists()
      ? Boolean((existingSnap.data() as Partial<PlatformConfig>).contactChannelsInitialized)
      : false;

    const payload: PlatformConfig = stripUndefinedDeep({
      ...config,
      platformName: (config.platformName || DEFAULT_PLATFORM_CONFIG.platformName).trim().slice(0, 80),
      supportEmail: (config.supportEmail || DEFAULT_PLATFORM_CONFIG.supportEmail).trim().slice(0, 150),
      maintenanceBannerMessage: (config.maintenanceBannerMessage || '').slice(0, 500),
      emailTemplates: normalizeEmailTemplates(config.emailTemplates),
      contactChannelsInitialized:
        config.contactChannelsInitialized ?? existingInitialized,
      id: 'global',
      updatedAt: new Date().toISOString(),
      updatedBy: (adminEmail || adminUid).slice(0, 150),
    });
    try {
      await setDoc(PLATFORM_CONFIG_DOC, payload, { merge: true });
      // Sync default email contact channel if it exists in Firestore
      const defaultEmailDocRef = doc(db, 'contactChannels', 'ch_default_email');
      const defaultEmailSnap = await getDoc(defaultEmailDocRef).catch(() => null);
      if (defaultEmailSnap?.exists()) {
        await updateDoc(defaultEmailDocRef, {
          value: payload.supportEmail.slice(0, 200),
          actionUrl: `mailto:${payload.supportEmail}`.slice(0, 500),
          updatedAt: payload.updatedAt.slice(0, 60),
          updatedBy: payload.updatedBy.slice(0, 150),
        }).catch(() => {});
      }
      await this.recordAuditLog({
        adminUid,
        adminEmail,
        action: 'update_platform_config',
        targetId: 'global',
        targetLabel: 'Configurações Globais',
        details: `Atualizou configurações da plataforma e modelos de e-mail (cadastro paciente: ${payload.allowPatientRegistration ? 'ativo' : 'pausado'}, cadastro profissional: ${payload.allowProfessionalRegistration ? 'ativo' : 'pausado'}, atendimento social: ${payload.socialCareEnabled ? 'ativo' : 'pausado'}).`,
      });
      return payload;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'platformConfig/global');
    }
  }

  // --- Admin Accounts ---
  async fetchAdmins(): Promise<AdminAccount[]> {
    const currentUser = auth.currentUser;
    const isBootstrap =
      currentUser?.emailVerified &&
      currentUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase();

    if (!isBootstrap && currentUser?.uid) {
      try {
        const ownSnap = await getDoc(doc(db, 'admins', currentUser.uid));
        if (!ownSnap.exists()) return [];
        const data = ownSnap.data() as Partial<AdminAccount>;
        return [
          {
            uid: data.uid || ownSnap.id,
            email: data.email || currentUser.email || '',
            name: data.name || currentUser.displayName || 'Administrador PsiConnect',
            role: 'admin',
            grantedAt: data.grantedAt || '',
            grantedBy: data.grantedBy,
            lastAccessAt: data.lastAccessAt,
          },
        ];
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `admins/${currentUser.uid}`);
      }
    }

    try {
      const snap = await getDocs(collection(db, 'admins'));
      return snap.docs.map(d => {
        const data = d.data() as Partial<AdminAccount>;
        return {
          uid: data.uid || d.id,
          email: data.email || '',
          name: data.name || 'Administrador PsiConnect',
          role: 'admin',
          grantedAt: data.grantedAt || '',
          grantedBy: data.grantedBy,
          lastAccessAt: data.lastAccessAt,
        };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admins');
    }
  }

  async grantAdminAccess(
    targetUid: string,
    targetEmail: string,
    targetName: string,
    actorUid: string,
    actorEmail: string
  ): Promise<AdminAccount> {
    const cleanUid = targetUid.trim();
    const cleanEmail = targetEmail.trim().toLowerCase();
    const cleanName = targetName.trim() || 'Administrador PsiConnect';
    const now = new Date().toISOString();
    const account: AdminAccount = {
      uid: cleanUid,
      email: cleanEmail,
      name: cleanName,
      role: 'admin',
      grantedAt: now,
      grantedBy: actorUid,
    };
    try {
      await setDoc(doc(db, 'admins', cleanUid), stripUndefinedDeep(account));
      await this.recordAuditLog({
        adminUid: actorUid,
        adminEmail: actorEmail,
        action: 'grant_admin',
        targetId: cleanUid,
        targetLabel: cleanEmail,
        details: `Concedeu acesso administrativo isolado para ${cleanName} (${cleanEmail}).`,
      });
      return account;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `admins/${cleanUid}`);
    }
  }

  async revokeAdminAccess(
    targetUid: string,
    targetEmail: string,
    actorUid: string,
    actorEmail: string
  ): Promise<void> {
    try {
      await deleteDoc(doc(db, 'admins', targetUid));
      await this.recordAuditLog({
        adminUid: actorUid,
        adminEmail: actorEmail,
        action: 'revoke_admin',
        targetId: targetUid,
        targetLabel: targetEmail,
        details: `Revogou acesso administrativo de ${targetEmail}.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `admins/${targetUid}`);
    }
  }

  // --- Production Users Directory (strictly excluding admin accounts) ---
  async fetchProductionUsers(): Promise<User[]> {
    try {
      const snap = await getDocs(collection(db, 'users'));
      const list: User[] = [];
      snap.docs.forEach(d => {
        const u = d.data() as User & { passwordHash?: unknown };
        delete u.passwordHash;
        if (!isExcludedAdminUser(u)) {
          list.push(u);
        }
      });
      return list;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  }

  async revokeProfessionalAccess(
    targetUser: User,
    adminUid: string,
    adminEmail: string,
    reason: string
  ): Promise<User> {
    const now = new Date().toISOString();
    const cleanReason = reason.trim() || 'Credencial profissional suspensa pela administração.';
    const updated: User = {
      ...targetUser,
      role: 'patient',
      verificationStatus: 'rejected',
      verifiedAt: now,
      verifiedBy: adminUid,
      verificationRejectionReason: cleanReason,
    };
    try {
      const payload = buildUserFirestoreWritePayload(updated, {
        isExistingDoc: true,
        omitServerManaged: false,
      });
      await setDoc(doc(db, 'users', targetUser.id), payload, { merge: true });
      await deleteDoc(doc(db, 'publicProfessionals', targetUser.id)).catch(() => {});
      await this.recordAuditLog({
        adminUid,
        adminEmail,
        action: 'revoke_professional',
        targetId: targetUser.id,
        targetLabel: `${targetUser.name} (${targetUser.email})`,
        details: `Removeu perfil profissional do catálogo público. Motivo: ${cleanReason}`,
      });
      return updated;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.id}`);
    }
  }

  async approveProfessionalAndAudit(
    targetUser: User,
    adminUid: string,
    adminEmail: string,
    chosenRole: ProfessionalType,
    approveFn: (target: User, uid: string, role?: ProfessionalType) => Promise<User>
  ): Promise<User> {
    const updated = await approveFn(targetUser, adminUid, chosenRole);
    await this.recordAuditLog({
      adminUid,
      adminEmail,
      action: 'approve_professional',
      targetId: targetUser.id,
      targetLabel: `${targetUser.name} (${targetUser.email})`,
      details: `Homologou conta como ${chosenRole} e publicou no catálogo público.`,
    });
    return updated;
  }

  async rejectProfessionalAndAudit(
    targetUser: User,
    adminUid: string,
    adminEmail: string,
    reason: string,
    rejectFn: (target: User, uid: string, reason: string) => Promise<User>
  ): Promise<User> {
    const updated = await rejectFn(targetUser, adminUid, reason);
    await this.recordAuditLog({
      adminUid,
      adminEmail,
      action: 'reject_professional',
      targetId: targetUser.id,
      targetLabel: `${targetUser.name} (${targetUser.email})`,
      details: `Recusou solicitação profissional. Motivo: ${reason}`,
    });
    return updated;
  }

  async sendUserPasswordReset(
    targetUser: User,
    adminUid: string,
    adminEmail: string
  ): Promise<void> {
    const cleanEmail = targetUser.email?.trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error('O usuário selecionado não possui um e-mail cadastrado.');
    }

    try {
      auth.languageCode = 'pt-BR';
      const continueUrl =
        typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;
      if (continueUrl) {
        try {
          await sendPasswordResetEmail(auth, cleanEmail, {
            url: continueUrl,
            handleCodeInApp: false,
          });
        } catch (innerErr) {
          const code = (innerErr as { code?: string })?.code || '';
          if (
            code === 'auth/unauthorized-continue-uri' ||
            code === 'auth/invalid-continue-uri' ||
            code === 'auth/missing-continue-uri'
          ) {
            await sendPasswordResetEmail(auth, cleanEmail);
          } else {
            throw innerErr;
          }
        }
      } else {
        await sendPasswordResetEmail(auth, cleanEmail);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      switch (code) {
        case 'auth/user-not-found':
          throw new Error('Nenhuma conta de autenticação encontrada para este e-mail.');
        case 'auth/invalid-email':
          throw new Error('O endereço de e-mail do usuário é inválido.');
        case 'auth/too-many-requests':
          throw new Error('Muitas solicitações seguidas. Aguarde alguns minutos e tente novamente.');
        case 'auth/operation-not-allowed':
          throw new Error('O provedor de E-mail/Senha não está ativado no Firebase Authentication.');
        case 'auth/network-request-failed':
          throw new Error('Falha de conexão com a rede. Verifique sua internet e tente novamente.');
        default:
          throw new Error(
            err instanceof Error && err.message
              ? err.message
              : 'Não foi possível enviar o e-mail de redefinição de senha.'
          );
      }
    }

    await this.recordAuditLog({
      adminUid,
      adminEmail,
      action: 'reset_user_password',
      targetId: targetUser.id,
      targetLabel: `${targetUser.name} (${cleanEmail})`,
      details: `Enviou link de redefinição de senha para ${cleanEmail}.`,
    });
  }

  async requestUserPasswordChange(
    targetUser: User,
    adminUid: string,
    adminEmail: string
  ): Promise<User> {
    const now = new Date().toISOString().slice(0, 60);
    const requestedBy = adminUid.slice(0, 128);
    try {
      await updateDoc(doc(db, 'users', targetUser.id), {
        mustChangePassword: true,
        passwordChangeRequestedAt: now,
        passwordChangeRequestedBy: requestedBy,
        passwordHash: deleteField(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.id}`);
    }

    await this.recordAuditLog({
      adminUid,
      adminEmail,
      action: 'request_user_password_change',
      targetId: targetUser.id,
      targetLabel: `${targetUser.name} (${targetUser.email})`,
      details: `Ativou redirecionamento obrigatório para mudança de senha de ${targetUser.email}.`,
    });

    return {
      ...targetUser,
      mustChangePassword: true,
      passwordChangeRequestedAt: now,
      passwordChangeRequestedBy: requestedBy,
    };
  }

  async setUserTemporaryPassword(
    targetUser: User,
    temporaryPassword: string,
    adminUid: string,
    adminEmail: string
  ): Promise<User> {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('Sessão administrativa expirada. Faça login novamente.');
    }

    const token = await currentUser.getIdToken();
    const res = await fetch('/api/admin/set-temporary-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        targetUserId: targetUser.id,
        temporaryPassword,
      }),
    });

    const contentType = res.headers.get('content-type') || '';
    const rawText = await res.text();
    let data: {
      ok?: boolean;
      error?: string;
      passwordChangeRequestedAt?: string;
      passwordChangeRequestedBy?: string;
    } | null = null;

    if (contentType.includes('application/json') || rawText.trim().startsWith('{')) {
      try {
        data = JSON.parse(rawText) as {
          ok?: boolean;
          error?: string;
          passwordChangeRequestedAt?: string;
          passwordChangeRequestedBy?: string;
        };
      } catch {
        data = null;
      }
    }

    if (!res.ok || !data?.ok) {
      if (data?.error) {
        throw new Error(data.error);
      }
      if (rawText.trim().startsWith('<')) {
        throw new Error(
          `A rota de servidor (/api/admin/set-temporary-password) retornou HTML (HTTP ${res.status}) em vez da API. Isso indica que o ambiente de produção atual está servindo apenas arquivos estáticos sem o servidor Node/Express ativo (ou precisa ser republicado com o backend). Utilize "Resetar Senha" ou publique com o servidor ativo.`
        );
      }
      throw new Error(
        `Não foi possível definir a senha temporária do usuário (HTTP ${res.status}).`
      );
    }

    const now =
      typeof data.passwordChangeRequestedAt === 'string'
        ? data.passwordChangeRequestedAt
        : new Date().toISOString().slice(0, 60);
    const requestedBy =
      typeof data.passwordChangeRequestedBy === 'string'
        ? data.passwordChangeRequestedBy
        : adminUid.slice(0, 128);

    await this.recordAuditLog({
      adminUid,
      adminEmail,
      action: 'set_temporary_password',
      targetId: targetUser.id,
      targetLabel: `${targetUser.name} (${targetUser.email})`,
      details: `Definiu uma senha temporária para ${targetUser.email} com troca obrigatória no próximo acesso.`,
    });

    return {
      ...targetUser,
      mustChangePassword: true,
      passwordChangeRequestedAt: now,
      passwordChangeRequestedBy: requestedBy,
    };
  }

  // --- Support / Contact Inquiries ---
  async fetchContactInquiries(maxItems = 200): Promise<ContactInquiry[]> {
    try {
      const q = query(
        collection(db, 'contactInquiries'),
        orderBy('createdAt', 'desc'),
        limit(maxItems)
      );
      const snap = await getDocs(q);
      return snap.docs.map(d => ({
        ...(d.data() as ContactInquiry),
        firestoreDocId: d.id,
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'contactInquiries');
    }
  }

  subscribeContactInquiries(
    onData: (inquiries: ContactInquiry[]) => void,
    onError?: (err: Error) => void,
    maxItems = 200
  ): Unsubscribe {
    if (!auth.currentUser) {
      return () => {};
    }
    const q = query(
      collection(db, 'contactInquiries'),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    return onSnapshot(
      q,
      snap => {
        const list = snap.docs.map(d => ({
          ...(d.data() as ContactInquiry),
          firestoreDocId: d.id,
        }));
        onData(list);
      },
      err => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'contactInquiries');
        } catch (wrappedErr) {
          if (onError) {
            onError(wrappedErr instanceof Error ? wrappedErr : new Error(String(wrappedErr)));
          }
        }
      }
    );
  }

  async updateContactInquiryStatus(
    inquiryDocId: string,
    inquiryProtocol: string,
    status: ContactInquiry['status'],
    adminUid: string,
    adminEmail: string,
    adminNotes?: string
  ): Promise<void> {
    try {
      const payload = stripUndefinedDeep({
        status,
        reviewedAt: new Date().toISOString().slice(0, 60),
        reviewedBy: (adminEmail || adminUid).slice(0, 150),
        ...(adminNotes !== undefined ? { adminNotes: adminNotes.trim().slice(0, 2000) } : {}),
      });
      await updateDoc(doc(db, 'contactInquiries', inquiryDocId), payload);
      await this.recordAuditLog({
        adminUid,
        adminEmail,
        action: 'update_contact_inquiry',
        targetId: inquiryDocId,
        targetLabel: inquiryProtocol,
        details: `Alterou status do chamado ${inquiryProtocol} para "${status}".`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `contactInquiries/${inquiryDocId}`);
    }
  }

  async deleteContactInquiry(
    inquiryDocId: string,
    inquiryProtocol: string,
    adminUid: string,
    adminEmail: string
  ): Promise<void> {
    try {
      await deleteDoc(doc(db, 'contactInquiries', inquiryDocId));
      await this.recordAuditLog({
        adminUid,
        adminEmail,
        action: 'delete_contact_inquiry',
        targetId: inquiryDocId,
        targetLabel: inquiryProtocol,
        details: `Removeu chamado de suporte ${inquiryProtocol}.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `contactInquiries/${inquiryDocId}`);
    }
  }

  // --- Public Contact Channels (/contato) ---
  private buildContactChannelDoc(
    id: string,
    input: ContactChannelInput,
    createdAt: string,
    updatedAt: string,
    adminUid: string,
    adminEmail: string
  ): ContactChannel {
    const cleanTitle = input.title.trim().slice(0, 80);
    const cleanValue = input.value.trim().slice(0, 200);
    if (!cleanTitle || !cleanValue) {
      throw new Error('Título e informação principal do canal são obrigatórios.');
    }
    const rawUrl = (input.actionUrl || '').trim().slice(0, 500);
    if (rawUrl && !isSafeActionUrl(rawUrl)) {
      throw new Error('O link de ação deve iniciar com https://, http://, mailto: ou tel:.');
    }
    const orderNum = Number.isFinite(input.displayOrder)
      ? Math.max(0, Math.min(1000, Math.round(input.displayOrder)))
      : 1;

    return stripUndefinedDeep({
      id: id.slice(0, 128),
      type: input.type,
      title: cleanTitle,
      value: cleanValue,
      ...(input.subtitle?.trim() ? { subtitle: input.subtitle.trim().slice(0, 300) } : {}),
      ...(rawUrl ? { actionUrl: rawUrl } : {}),
      ...(input.badgeText?.trim() ? { badgeText: input.badgeText.trim().slice(0, 40) } : {}),
      isActive: Boolean(input.isActive),
      displayOrder: orderNum,
      createdAt: createdAt.slice(0, 60),
      updatedAt: updatedAt.slice(0, 60),
      updatedBy: (adminEmail || adminUid).slice(0, 150),
    });
  }

  private buildInitializedPlatformConfigPayload(
    currentConfig: PlatformConfig,
    adminUid: string,
    adminEmail: string,
    nowIso: string
  ): PlatformConfig {
    return stripUndefinedDeep({
      ...DEFAULT_PLATFORM_CONFIG,
      ...currentConfig,
      id: 'global',
      platformName: (currentConfig.platformName || DEFAULT_PLATFORM_CONFIG.platformName).trim().slice(0, 80),
      supportEmail: (currentConfig.supportEmail || DEFAULT_PLATFORM_CONFIG.supportEmail).trim().slice(0, 150),
      maintenanceBannerMessage: (currentConfig.maintenanceBannerMessage || '').slice(0, 500),
      emailTemplates: normalizeEmailTemplates(currentConfig.emailTemplates),
      contactChannelsInitialized: true,
      updatedAt: nowIso.slice(0, 60),
      updatedBy: (adminEmail || adminUid).slice(0, 150),
    });
  }

  async fetchContactChannels(maxItems = 100): Promise<ContactChannel[]> {
    try {
      const q = query(
        collection(db, 'contactChannels'),
        orderBy('displayOrder', 'asc'),
        limit(maxItems)
      );
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data() as ContactChannel);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'contactChannels');
    }
  }

  subscribeContactChannels(
    onData: (channels: ContactChannel[]) => void,
    onError?: (err: Error) => void,
    maxItems = 100
  ): Unsubscribe {
    if (!auth.currentUser) {
      return () => {};
    }
    const q = query(
      collection(db, 'contactChannels'),
      orderBy('displayOrder', 'asc'),
      limit(maxItems)
    );
    return onSnapshot(
      q,
      snap => {
        onData(snap.docs.map(d => d.data() as ContactChannel));
      },
      err => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'contactChannels');
        } catch (wrappedErr) {
          if (onError) {
            onError(wrappedErr instanceof Error ? wrappedErr : new Error(String(wrappedErr)));
          }
        }
      }
    );
  }

  async createContactChannel(
    input: ContactChannelInput,
    currentConfig: PlatformConfig,
    wasInitialized: boolean,
    adminUid: string,
    adminEmail: string
  ): Promise<ContactChannel> {
    const nowIso = new Date().toISOString();
    const channelId = `ch_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    const newChannel = this.buildContactChannelDoc(
      channelId,
      input,
      nowIso,
      nowIso,
      adminUid,
      adminEmail
    );

    try {
      const batch = writeBatch(db);
      if (!wasInitialized) {
        const defaults = buildDefaultContactChannels(currentConfig.supportEmail);
        defaults.forEach(def => {
          const sanitizedDef = this.buildContactChannelDoc(
            def.id,
            def,
            nowIso,
            nowIso,
            adminUid,
            adminEmail
          );
          batch.set(doc(db, 'contactChannels', sanitizedDef.id), sanitizedDef);
        });
        batch.set(
          PLATFORM_CONFIG_DOC,
          this.buildInitializedPlatformConfigPayload(currentConfig, adminUid, adminEmail, nowIso),
          { merge: true }
        );
      }
      batch.set(doc(db, 'contactChannels', channelId), newChannel);
      await batch.commit();

      await this.recordAuditLog({
        adminUid,
        adminEmail,
        action: 'create_contact_channel',
        targetId: channelId,
        targetLabel: newChannel.title,
        details: `Adicionou dado de contato público "${newChannel.title}" (${newChannel.value}) na página /contato.`,
      });
      return newChannel;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `contactChannels/${channelId}`);
    }
  }

  async updateContactChannel(
    channelId: string,
    input: ContactChannelInput,
    existingCreatedAt: string | undefined,
    currentConfig: PlatformConfig,
    wasInitialized: boolean,
    adminUid: string,
    adminEmail: string
  ): Promise<ContactChannel> {
    const nowIso = new Date().toISOString();
    const updatedChannel = this.buildContactChannelDoc(
      channelId,
      input,
      existingCreatedAt || nowIso,
      nowIso,
      adminUid,
      adminEmail
    );

    try {
      const batch = writeBatch(db);
      if (!wasInitialized) {
        const defaults = buildDefaultContactChannels(currentConfig.supportEmail);
        defaults
          .filter(def => def.id !== channelId)
          .forEach(def => {
            const sanitizedDef = this.buildContactChannelDoc(
              def.id,
              def,
              nowIso,
              nowIso,
              adminUid,
              adminEmail
            );
            batch.set(doc(db, 'contactChannels', sanitizedDef.id), sanitizedDef);
          });
        batch.set(
          PLATFORM_CONFIG_DOC,
          this.buildInitializedPlatformConfigPayload(currentConfig, adminUid, adminEmail, nowIso),
          { merge: true }
        );
      }

      batch.set(doc(db, 'contactChannels', channelId), updatedChannel);

      if (
        channelId === 'ch_default_email' &&
        updatedChannel.type === 'email' &&
        updatedChannel.value &&
        updatedChannel.value !== currentConfig.supportEmail
      ) {
        const syncedConfig = this.buildInitializedPlatformConfigPayload(
          { ...currentConfig, supportEmail: updatedChannel.value.slice(0, 150) },
          adminUid,
          adminEmail,
          nowIso
        );
        batch.set(PLATFORM_CONFIG_DOC, syncedConfig, { merge: true });
      }

      await batch.commit();

      await this.recordAuditLog({
        adminUid,
        adminEmail,
        action: 'update_contact_channel',
        targetId: channelId,
        targetLabel: updatedChannel.title,
        details: `Atualizou dado de contato "${updatedChannel.title}" (${updatedChannel.value}, status: ${updatedChannel.isActive ? 'visível' : 'oculto'}).`,
      });
      return updatedChannel;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `contactChannels/${channelId}`);
    }
  }

  async deleteContactChannel(
    channel: ContactChannel,
    currentConfig: PlatformConfig,
    wasInitialized: boolean,
    adminUid: string,
    adminEmail: string
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    try {
      if (!wasInitialized) {
        const batch = writeBatch(db);
        const defaults = buildDefaultContactChannels(currentConfig.supportEmail);
        defaults
          .filter(def => def.id !== channel.id)
          .forEach(def => {
            const sanitizedDef = this.buildContactChannelDoc(
              def.id,
              def,
              nowIso,
              nowIso,
              adminUid,
              adminEmail
            );
            batch.set(doc(db, 'contactChannels', sanitizedDef.id), sanitizedDef);
          });
        batch.set(
          PLATFORM_CONFIG_DOC,
          this.buildInitializedPlatformConfigPayload(currentConfig, adminUid, adminEmail, nowIso),
          { merge: true }
        );
        await batch.commit();
      } else {
        await deleteDoc(doc(db, 'contactChannels', channel.id));
      }

      await this.recordAuditLog({
        adminUid,
        adminEmail,
        action: 'delete_contact_channel',
        targetId: channel.id,
        targetLabel: channel.title,
        details: `Excluiu o canal de contato "${channel.title}" (${channel.value}) da página /contato.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `contactChannels/${channel.id}`);
    }
  }

  async restoreDefaultContactChannels(
    currentConfig: PlatformConfig,
    existingChannels: ContactChannel[],
    adminUid: string,
    adminEmail: string
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    try {
      const defaults = buildDefaultContactChannels(currentConfig.supportEmail);
      const defaultIds = new Set(defaults.map(d => d.id));
      const batch = writeBatch(db);

      existingChannels.forEach(ch => {
        if (!defaultIds.has(ch.id)) {
          batch.delete(doc(db, 'contactChannels', ch.id));
        }
      });

      defaults.forEach(def => {
        const sanitizedDef = this.buildContactChannelDoc(
          def.id,
          def,
          nowIso,
          nowIso,
          adminUid,
          adminEmail
        );
        batch.set(doc(db, 'contactChannels', sanitizedDef.id), sanitizedDef);
      });

      batch.set(
        PLATFORM_CONFIG_DOC,
        this.buildInitializedPlatformConfigPayload(currentConfig, adminUid, adminEmail, nowIso),
        { merge: true }
      );

      await batch.commit();

      await this.recordAuditLog({
        adminUid,
        adminEmail,
        action: 'restore_contact_channels',
        targetId: 'contactChannels',
        targetLabel: 'Canais Padrão /contato',
        details: 'Restaurou os canais de contato padrão exibidos na página /contato.',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'contactChannels');
    }
  }

  // --- Clinic Units & Testimonials Moderation ---
  async fetchClinicUnits(): Promise<ClinicUnit[]> {
    try {
      const snap = await getDocs(collection(db, 'clinicUnits'));
      return snap.docs.map(d => d.data() as ClinicUnit);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'clinicUnits');
    }
  }

  async deleteClinicUnit(
    unit: ClinicUnit,
    adminUid: string,
    adminEmail: string
  ): Promise<void> {
    try {
      await deleteDoc(doc(db, 'clinicUnits', unit.id));
      await this.recordAuditLog({
        adminUid,
        adminEmail,
        action: 'delete_clinic_unit',
        targetId: unit.id,
        targetLabel: unit.tradeName,
        details: `Removeu unidade clínica "${unit.tradeName}" (CNPJ: ${unit.cnpj}).`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `clinicUnits/${unit.id}`);
    }
  }

  async fetchTestimonials(): Promise<PatientTestimonial[]> {
    try {
      const snap = await getDocs(collection(db, 'testimonials'));
      return snap.docs
        .map(d => d.data() as PatientTestimonial)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'testimonials');
    }
  }

  async deleteTestimonial(
    testimonial: PatientTestimonial,
    adminUid: string,
    adminEmail: string
  ): Promise<void> {
    try {
      await deleteDoc(doc(db, 'testimonials', testimonial.id));
      await this.recordAuditLog({
        adminUid,
        adminEmail,
        action: 'delete_testimonial',
        targetId: testimonial.id,
        targetLabel: testimonial.patientName,
        details: `Moderou e removeu avaliação de ${testimonial.patientName} (nota ${testimonial.rating}).`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `testimonials/${testimonial.id}`);
    }
  }

  // --- Audit Logs ---
  async recordAuditLog(input: {
    adminUid: string;
    adminEmail: string;
    action: AdminAuditAction;
    targetId?: string;
    targetLabel?: string;
    details: string;
  }): Promise<void> {
    const id = `adm_log_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;
    const entry: AdminAuditLog = stripUndefinedDeep({
      id,
      adminUid: input.adminUid,
      adminEmail: input.adminEmail,
      action: input.action,
      targetId: input.targetId,
      targetLabel: input.targetLabel,
      details: input.details.slice(0, 1000),
      createdAt: new Date().toISOString(),
    });
    try {
      await setDoc(doc(db, 'adminAuditLogs', id), entry);
    } catch {
      // Non-blocking if audit write fails
    }
  }

  async fetchAuditLogs(maxItems = 60): Promise<AdminAuditLog[]> {
    try {
      const q = query(collection(db, 'adminAuditLogs'), orderBy('createdAt', 'desc'), limit(maxItems));
      const snap = await getDocs(q);
      return snap.docs.map(d => d.data() as AdminAuditLog);
    } catch {
      return [];
    }
  }

  // Helper to clear accidental admin legacy docs from /users or /matchingProfiles
  async cleanupLegacyAdminProductionDocs(uid: string): Promise<void> {
    try {
      const userSnap = await getDoc(doc(db, 'users', uid));
      if (userSnap.exists()) {
        const data = userSnap.data() as Partial<User>;
        if (!isProfessionalRole(data.role) || data.isAdmin || data.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) {
          await deleteDoc(doc(db, 'users', uid)).catch(() => {});
        }
      }
      await deleteDoc(doc(db, 'matchingProfiles', uid)).catch(() => {});
    } catch {
      // ignore if already absent or restricted
    }
  }
}

export const adminService = new AdminService();
export { deleteField };
