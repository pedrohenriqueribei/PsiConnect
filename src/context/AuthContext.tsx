import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  User,
  UserRole,
  ProfessionalType,
  AdminAccount,
  ADMIN_BOOTSTRAP_EMAIL,
  isProfessionalRole,
} from '../types';
import { storage } from '../services/storage';
import { adminService } from '../services/adminService';
import { clinicalFormStorage } from '../services/clinicalFormStorage';
import { psychologicalRecordStorage } from '../services/psychologicalRecordStorage';
import { recordTemplateStorage } from '../services/recordTemplateStorage';
import { moodTrackerStorage } from '../services/moodTrackerStorage';
import { professionalPatientStorage } from '../services/professionalPatientStorage';
import {
  auth,
  db,
  googleProvider,
  signInWithPopup,
  fbSignOut,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updatePassword,
  reload,
  FirebaseUser,
} from '../services/firebase';
import {
  sendForgotPasswordEmailViaResend,
  sendVerifyAccountEmailViaResend,
} from '../services/emailService';
import { deleteField, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

export type RegisterInput = Omit<User, 'id' | 'joinedAt'> & {
  password: string;
};

interface AuthContextType {
  user: User | null;
  role: UserRole | null;
  isAdmin: boolean;
  authReady: boolean;
  emailVerified: boolean;
  firebaseUser: FirebaseUser | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string; user?: User }>;
  register: (data: RegisterInput) => Promise<{ success: boolean; error?: string; user?: User }>;
  sendPasswordReset: (email: string) => Promise<{ success: boolean; error?: string }>;
  completeRequiredPasswordChange: (
    newPassword: string,
    confirmPassword: string
  ) => Promise<{ success: boolean; error?: string }>;
  resendVerificationEmail: () => Promise<{ success: boolean; error?: string }>;
  refreshEmailVerification: () => Promise<boolean>;
  signInWithGoogle: (preferredRole?: UserRole) => Promise<{ success: boolean; error?: string; user?: User }>;
  logout: () => Promise<void>;
  updateProfile: (updatedData: Partial<User>) => Promise<void>;
  requestProfessionalVerification: (payload: {
    professionalType: ProfessionalType;
    registrationNumber?: string;
    ministryOrChurch?: string;
  }) => Promise<{ success: boolean; error?: string }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function translateFirebaseAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'O login por E-mail e Senha não está ativado no Firebase Authentication deste projeto. Ative o provedor "E-mail/senha" no Firebase Console (Authentication > Sign-in method) ou utilize o botão "Continuar com o Google".';
    case 'auth/email-already-in-use':
      return 'Este e-mail já está cadastrado. Tente fazer login ou recuperar sua senha.';
    case 'auth/invalid-email':
      return 'Formato de e-mail inválido.';
    case 'auth/weak-password':
      return 'A senha deve conter no mínimo 6 caracteres.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'E-mail ou senha incorretos. Verifique seus dados ou recupere sua senha.';
    case 'auth/user-disabled':
      return 'Esta conta foi desativada. Entre em contato com o suporte.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.';
    case 'auth/popup-closed-by-user':
      return 'A janela de login com Google foi fechada antes da conclusão.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou o pop-up de login com Google. Permita pop-ups para este site e tente novamente.';
    case 'auth/unauthorized-domain':
      return 'Este domínio não está autorizado no Firebase Authentication. Adicione-o em Authentication > Settings > Authorized domains.';
    case 'auth/account-exists-with-different-credential':
      return 'Já existe uma conta com este e-mail vinculada a outro método de login (ex.: Google).';
    case 'auth/network-request-failed':
      return 'Falha de conexão com a rede. Verifique sua internet.';
    default:
      return error instanceof Error ? error.message : 'Erro ao autenticar. Tente novamente.';
  }
}

async function resolveAdminStatus(
  fbUser: FirebaseUser
): Promise<{ isAdmin: boolean; adminAccount?: AdminAccount }> {
  try {
    const adminRef = doc(db, 'admins', fbUser.uid);
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      const data = adminSnap.data() as Partial<AdminAccount>;
      const account: AdminAccount = {
        uid: data.uid || fbUser.uid,
        email: data.email || fbUser.email?.toLowerCase() || '',
        name: data.name || fbUser.displayName || 'Administrador PsiConnect',
        role: 'admin',
        grantedAt: data.grantedAt || new Date().toISOString(),
        grantedBy: data.grantedBy,
        lastAccessAt: new Date().toISOString(),
      };
      return { isAdmin: true, adminAccount: account };
    }

    if (
      fbUser.emailVerified &&
      fbUser.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()
    ) {
      const now = new Date().toISOString();
      const account: AdminAccount = {
        uid: fbUser.uid,
        email: fbUser.email.toLowerCase(),
        name: fbUser.displayName || 'Administrador PsiConnect',
        role: 'admin',
        grantedAt: now,
      };
      await setDoc(adminRef, {
        uid: account.uid,
        email: account.email,
        name: account.name,
        role: 'admin',
        grantedAt: account.grantedAt,
      });
      return { isAdmin: true, adminAccount: account };
    }
  } catch {
    // non-admin user
  }
  return { isAdmin: false };
}

function buildIsolatedAdminUser(fbUser: FirebaseUser, adminAccount?: AdminAccount): User {
  return {
    id: fbUser.uid,
    name: adminAccount?.name || fbUser.displayName || 'Administrador PsiConnect',
    email: fbUser.email || adminAccount?.email || '',
    role: 'admin',
    isAdmin: true,
    emailVerified: fbUser.emailVerified,
    verificationStatus: 'none',
    avatar: fbUser.photoURL || undefined,
    joinedAt: adminAccount?.grantedAt || new Date().toISOString(),
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => storage.getCurrentUser());
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(() => {
    const cached = storage.getCurrentUser();
    return Boolean(cached?.isAdmin || cached?.role === 'admin');
  });
  const [authReady, setAuthReady] = useState<boolean>(false);
  const pendingGoogleRoleRef = React.useRef<UserRole | null>(null);
  const authActionInFlightRef = React.useRef<boolean>(false);

  const syncAllServicesForUser = (resolvedUser: User, adminFlag: boolean) => {
    if (adminFlag || resolvedUser.role === 'admin') {
      // Admin operates in an isolated administrative environment:
      // NEVER sync patient mood check-ins, matching profiles, or clinical care records.
      moodTrackerStorage.stopAuthSync();
      clinicalFormStorage.stopAuthSync();
      psychologicalRecordStorage.stopAuthSync();
      recordTemplateStorage.stopAuthSync();
      professionalPatientStorage.stopAuthSync();
      storage.startAuthSync(resolvedUser.id, 'admin', true);
      return;
    }

    storage.startAuthSync(resolvedUser.id, resolvedUser.role, false);
    clinicalFormStorage.startAuthSync(resolvedUser.id, resolvedUser.role, false);
    psychologicalRecordStorage.startAuthSync(resolvedUser.id, resolvedUser.role, false);
    recordTemplateStorage.startAuthSync(resolvedUser.id, resolvedUser.role, false);
    professionalPatientStorage.startAuthSync(resolvedUser.id, resolvedUser.role, false);
    if (!isProfessionalRole(resolvedUser.role)) {
      moodTrackerStorage.startAuthSync(resolvedUser.id);
    } else {
      moodTrackerStorage.stopAuthSync();
    }
  };

  const stopAllServices = () => {
    storage.stopAuthSync();
    clinicalFormStorage.stopAuthSync();
    psychologicalRecordStorage.stopAuthSync();
    recordTemplateStorage.stopAuthSync();
    professionalPatientStorage.stopAuthSync();
    moodTrackerStorage.stopAuthSync();
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async fbUser => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setIsAdmin(false);
        stopAllServices();
        storage.setCurrentUser(null);
        setUser(null);
        setAuthReady(true);
        return;
      }

      if (authActionInFlightRef.current) {
        setAuthReady(true);
        return;
      }

      const { isAdmin: adminFlag, adminAccount } = await resolveAdminStatus(fbUser);
      setIsAdmin(adminFlag);

      if (adminFlag) {
        const adminUser = buildIsolatedAdminUser(fbUser, adminAccount);
        // Ensure admin never lingers in /users or /matchingProfiles as patient/professional
        void adminService.cleanupLegacyAdminProductionDocs(fbUser.uid);
        storage.setCurrentUser(adminUser);
        setUser(adminUser);
        syncAllServicesForUser(adminUser, true);
        setAuthReady(true);
        return;
      }

      let resolvedUser = await storage.fetchUserByIdFromFirestore(fbUser.uid);

      if (!resolvedUser) {
        const requested = pendingGoogleRoleRef.current || 'patient';
        const isProfReq = requested !== 'patient' && requested !== 'admin';
        const mappedProfType: ProfessionalType =
          requested === 'pastor' || requested === 'therapist' || requested === 'psychoanalyst'
            ? requested
            : 'psychologist';

        // Least privilege on client self-registration: always starts as 'patient'
        // until verified by admin when requesting a professional role.
        resolvedUser = {
          id: fbUser.uid,
          name: fbUser.displayName || 'Usuário PsiConnect',
          email: fbUser.email || '',
          role: 'patient',
          isAdmin: false,
          emailVerified: fbUser.emailVerified,
          verificationStatus: isProfReq ? 'pending' : 'none',
          ...(isProfReq
            ? {
                requestedRole: mappedProfType,
                professionalType: mappedProfType,
                careCategory: mappedProfType === 'pastor' ? 'biblical' : 'therapy',
              }
            : {}),
          avatar: fbUser.photoURL || undefined,
          joinedAt: new Date().toISOString(),
        };
        await storage.saveUserToFirestore(resolvedUser);
      } else {
        resolvedUser = {
          ...resolvedUser,
          emailVerified: fbUser.emailVerified,
          isAdmin: false,
        };
      }

      storage.setCurrentUser(resolvedUser);
      setUser(resolvedUser);
      syncAllServicesForUser(resolvedUser, false);
      setAuthReady(true);
    });

    const unsubscribeStorage = storage.subscribe(() => {
      const currentFb = auth.currentUser;
      if (!currentFb) return;
      const latest = storage.getUsers().find(u => u.id === currentFb.uid);
      if (latest) {
        let roleChanged = false;
        let nextMerged: User | null = null;
        setUser(prev => {
          if (!prev || prev.id !== latest.id || prev.role === 'admin' || prev.isAdmin) return prev;
          const merged = { ...latest, emailVerified: currentFb.emailVerified };
          if (JSON.stringify(prev) === JSON.stringify(merged)) {
            return prev;
          }
          if (prev.role !== merged.role) {
            roleChanged = true;
            nextMerged = merged;
          }
          storage.setCurrentUser(merged);
          return merged;
        });
        if (roleChanged && nextMerged) {
          syncAllServicesForUser(nextMerged, false);
        }
      }
    });

    return () => {
      unsubscribe();
      unsubscribeStorage();
    };
  }, []);

  const signInWithGoogle = async (
    preferredRole: UserRole = 'patient'
  ): Promise<{ success: boolean; error?: string; user?: User }> => {
    pendingGoogleRoleRef.current = preferredRole;
    authActionInFlightRef.current = true;
    try {
      const res = await signInWithPopup(auth, googleProvider);
      const fbUser = res.user;
      const { isAdmin: adminFlag, adminAccount } = await resolveAdminStatus(fbUser);
      setIsAdmin(adminFlag);

      if (adminFlag) {
        const adminUser = buildIsolatedAdminUser(fbUser, adminAccount);
        void adminService.cleanupLegacyAdminProductionDocs(fbUser.uid);
        storage.setCurrentUser(adminUser);
        setUser(adminUser);
        syncAllServicesForUser(adminUser, true);
        setAuthReady(true);
        return { success: true, user: adminUser };
      }

      let resolvedUser = await storage.fetchUserByIdFromFirestore(fbUser.uid);
      if (!resolvedUser) {
        const isProfReq = preferredRole !== 'patient' && preferredRole !== 'admin';
        const mappedProfType: ProfessionalType =
          preferredRole === 'pastor' || preferredRole === 'therapist' || preferredRole === 'psychoanalyst'
            ? preferredRole
            : 'psychologist';

        resolvedUser = {
          id: fbUser.uid,
          name: fbUser.displayName || 'Usuário PsiConnect',
          email: fbUser.email || '',
          role: 'patient',
          isAdmin: false,
          emailVerified: fbUser.emailVerified,
          verificationStatus: isProfReq ? 'pending' : 'none',
          ...(isProfReq
            ? {
                requestedRole: mappedProfType,
                professionalType: mappedProfType,
                careCategory: mappedProfType === 'pastor' ? 'biblical' : 'therapy',
              }
            : {}),
          avatar: fbUser.photoURL || undefined,
          joinedAt: new Date().toISOString(),
        };
        await storage.saveUserToFirestore(resolvedUser);
      } else {
        const isProfReq = preferredRole !== 'patient' && preferredRole !== 'admin';
        const mappedProfType: ProfessionalType =
          preferredRole === 'pastor' || preferredRole === 'therapist' || preferredRole === 'psychoanalyst'
            ? preferredRole
            : 'psychologist';

        const shouldQueueProfReq =
          isProfReq &&
          resolvedUser.role === 'patient' &&
          (!resolvedUser.verificationStatus ||
            resolvedUser.verificationStatus === 'none' ||
            resolvedUser.verificationStatus === 'rejected');

        resolvedUser = {
          ...resolvedUser,
          emailVerified: fbUser.emailVerified,
          isAdmin: false,
          ...(shouldQueueProfReq
            ? {
                verificationStatus: 'pending' as const,
                requestedRole: mappedProfType,
                professionalType: mappedProfType,
                careCategory: mappedProfType === 'pastor' ? ('biblical' as const) : ('therapy' as const),
              }
            : {}),
        };
        if (shouldQueueProfReq || resolvedUser.emailVerified !== fbUser.emailVerified) {
          await storage.saveUserToFirestore(resolvedUser);
        }
      }

      storage.setCurrentUser(resolvedUser);
      setUser(resolvedUser);
      syncAllServicesForUser(resolvedUser, false);
      setAuthReady(true);
      return { success: true, user: resolvedUser };
    } catch (err) {
      return { success: false, error: translateFirebaseAuthError(err) };
    } finally {
      pendingGoogleRoleRef.current = null;
      authActionInFlightRef.current = false;
    }
  };

  const login = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; error?: string; user?: User }> => {
    authActionInFlightRef.current = true;
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const fbUser = cred.user;
      const { isAdmin: adminFlag, adminAccount } = await resolveAdminStatus(fbUser);
      setIsAdmin(adminFlag);

      if (adminFlag) {
        const adminUser = buildIsolatedAdminUser(fbUser, adminAccount);
        void adminService.cleanupLegacyAdminProductionDocs(fbUser.uid);
        storage.setCurrentUser(adminUser);
        setUser(adminUser);
        syncAllServicesForUser(adminUser, true);
        setAuthReady(true);
        return { success: true, user: adminUser };
      }

      let resolvedUser = await storage.fetchUserByIdFromFirestore(fbUser.uid);
      if (!resolvedUser) {
        resolvedUser = {
          id: fbUser.uid,
          name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Usuário PsiConnect',
          email: fbUser.email || email.trim(),
          role: 'patient',
          isAdmin: false,
          emailVerified: fbUser.emailVerified,
          verificationStatus: 'none',
          joinedAt: new Date().toISOString(),
        };
        await storage.saveUserToFirestore(resolvedUser);
      } else {
        resolvedUser = {
          ...resolvedUser,
          emailVerified: fbUser.emailVerified,
          isAdmin: false,
        };
      }

      storage.setCurrentUser(resolvedUser);
      setUser(resolvedUser);
      syncAllServicesForUser(resolvedUser, false);
      setAuthReady(true);
      return { success: true, user: resolvedUser };
    } catch (err) {
      return { success: false, error: translateFirebaseAuthError(err) };
    } finally {
      authActionInFlightRef.current = false;
    }
  };

  const register = async (
    data: RegisterInput
  ): Promise<{ success: boolean; error?: string; user?: User }> => {
    const normalizedEmail = data.email.trim().toLowerCase();
    if (normalizedEmail === ADMIN_BOOTSTRAP_EMAIL.toLowerCase()) {
      return {
        success: false,
        error: 'Este endereço é reservado exclusivamente para a administração da plataforma.',
      };
    }

    authActionInFlightRef.current = true;
    try {
      const { password, role: desiredRole, ...rest } = data;
      const cred = await createUserWithEmailAndPassword(auth, data.email.trim(), password);
      const fbUser = cred.user;

      try {
        await sendVerifyAccountEmailViaResend({
          to: fbUser.email || normalizedEmail,
          recipientName: data.name.trim(),
        });
      } catch {
        // Non-fatal if verification email dispatch throttles or server is not yet configured
      }

      const requestedProf = isProfessionalRole(desiredRole);
      const mappedProfType: ProfessionalType | undefined = requestedProf
        ? ((data.professionalType ||
            (desiredRole === 'pastor' || desiredRole === 'therapist' || desiredRole === 'psychoanalyst'
              ? desiredRole
              : 'psychologist')) as ProfessionalType)
        : undefined;

      // Enforce least-privilege role ('patient') on self-registration;
      // professional credential requests enter 'pending' verification queue.
      const createdUser: User = {
        ...rest,
        id: fbUser.uid,
        email: fbUser.email || normalizedEmail,
        role: 'patient',
        emailVerified: fbUser.emailVerified,
        verificationStatus: requestedProf ? 'pending' : 'none',
        ...(requestedProf && mappedProfType
          ? {
              requestedRole: mappedProfType,
              professionalType: mappedProfType,
              careCategory: mappedProfType === 'pastor' ? 'biblical' : 'therapy',
            }
          : {}),
        joinedAt: new Date().toISOString(),
      };

      await storage.saveUserToFirestore(createdUser);
      storage.setCurrentUser(createdUser);
      setUser(createdUser);
      syncAllServicesForUser(createdUser, false);
      setAuthReady(true);
      return { success: true, user: createdUser };
    } catch (err) {
      return { success: false, error: translateFirebaseAuthError(err) };
    } finally {
      authActionInFlightRef.current = false;
    }
  };

  const sendPasswordReset = async (email: string): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, error: 'Informe seu e-mail cadastrado para recuperar a senha.' };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, error: 'Informe um endereço de e-mail válido.' };
    }
    try {
      const res = await sendForgotPasswordEmailViaResend({ to: cleanEmail });
      if (!res.ok) {
        return {
          success: false,
          error: res.error || 'Não foi possível enviar o e-mail de redefinição.',
        };
      }
      return { success: true };
    } catch {
      return { success: false, error: 'Falha ao solicitar redefinição de senha.' };
    }
  };

  const completeRequiredPasswordChange = async (
    newPassword: string,
    confirmPassword: string
  ): Promise<{ success: boolean; error?: string }> => {
    const currentFb = auth.currentUser;
    if (!currentFb) {
      return { success: false, error: 'Faça login para alterar sua senha.' };
    }

    const finalizeLocalState = () => {
      if (user) {
        const updated: User = {
          ...user,
          mustChangePassword: false,
          passwordChangeRequestedAt: undefined,
          passwordChangeRequestedBy: undefined,
        };
        storage.setCurrentUser(updated);
        setUser(updated);
      }
    };

    const completeViaClientSdk = async (): Promise<{ success: boolean; error?: string }> => {
      try {
        await updatePassword(currentFb, newPassword);
        await updateDoc(doc(db, 'users', currentFb.uid), {
          mustChangePassword: false,
          passwordChangeRequestedAt: deleteField(),
          passwordChangeRequestedBy: deleteField(),
          passwordHash: deleteField(),
        });
        finalizeLocalState();
        return { success: true };
      } catch (clientErr) {
        const code = (clientErr as { code?: string })?.code || '';
        if (code === 'auth/requires-recent-login') {
          return {
            success: false,
            error:
              'Por segurança, saia da sua conta clicando em "Sair" e entre novamente com a senha atual para concluir a troca.',
          };
        }
        if (code === 'auth/weak-password') {
          return {
            success: false,
            error: 'A senha escolhida é muito fraca. Utilize uma senha mais segura.',
          };
        }
        return {
          success: false,
          error:
            clientErr instanceof Error && clientErr.message
              ? clientErr.message
              : 'Não foi possível concluir a alteração de senha.',
        };
      }
    };

    try {
      const idToken = await currentFb.getIdToken();
      const response = await fetch('/api/auth/complete-password-change', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ newPassword, confirmPassword }),
      });

      const contentType = response.headers.get('content-type') || '';
      const rawText = await response.text();
      let data: { ok?: boolean; error?: string; code?: string } = {};
      if (contentType.includes('application/json') || rawText.trim().startsWith('{')) {
        try {
          data = JSON.parse(rawText) as { ok?: boolean; error?: string; code?: string };
        } catch {
          data = {};
        }
      }

      if (response.ok && data.ok) {
        const accountEmail = (currentFb.email || user?.email || '').trim();
        if (accountEmail) {
          authActionInFlightRef.current = true;
          try {
            await signInWithEmailAndPassword(auth, accountEmail, newPassword);
          } catch {
            // Non-fatal: password and mustChangePassword flag are already updated on server
          } finally {
            authActionInFlightRef.current = false;
          }
        }
        finalizeLocalState();
        return { success: true };
      }

      const isServerUnavailableOrStaticHost =
        !contentType.includes('application/json') ||
        response.status === 404 ||
        response.status === 405 ||
        response.status === 502 ||
        response.status === 503 ||
        data.code === 'FIREBASE_ADMIN_PERMISSION_REQUIRED';

      if (isServerUnavailableOrStaticHost) {
        return await completeViaClientSdk();
      }

      return {
        success: false,
        error:
          data.error ||
          `Não foi possível concluir a alteração de senha (HTTP ${response.status}).`,
      };
    } catch {
      return await completeViaClientSdk();
    }
  };

  const resendVerificationEmail = async (): Promise<{ success: boolean; error?: string }> => {
    if (!auth.currentUser) {
      return { success: false, error: 'Faça login para reenviar o e-mail de verificação.' };
    }
    const targetEmail = (auth.currentUser.email || user?.email || '').trim().toLowerCase();
    if (!targetEmail) {
      return { success: false, error: 'E-mail da conta não encontrado.' };
    }
    try {
      const res = await sendVerifyAccountEmailViaResend({
        to: targetEmail,
        recipientName: user?.name || auth.currentUser.displayName || undefined,
      });
      if (!res.ok) {
        return {
          success: false,
          error: res.error || 'Não foi possível enviar o e-mail de verificação.',
        };
      }
      if (res.alreadyVerified) {
        await refreshEmailVerification();
      }
      return { success: true };
    } catch {
      return { success: false, error: 'Falha ao enviar o e-mail de verificação.' };
    }
  };

  const refreshEmailVerification = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    try {
      await reload(auth.currentUser);
      const verified = auth.currentUser.emailVerified;
      setFirebaseUser({ ...auth.currentUser } as FirebaseUser);
      if (user) {
        if (verified) {
          const { isAdmin: adminFlag, adminAccount } = await resolveAdminStatus(auth.currentUser);
          setIsAdmin(adminFlag);
          if (adminFlag) {
            const adminUser = buildIsolatedAdminUser(auth.currentUser, adminAccount);
            void adminService.cleanupLegacyAdminProductionDocs(auth.currentUser.uid);
            storage.setCurrentUser(adminUser);
            setUser(adminUser);
            syncAllServicesForUser(adminUser, true);
            return verified;
          }
        }
        const updated: User = { ...user, emailVerified: verified };
        setUser(updated);
        storage.setCurrentUser(updated);
        if (verified && !user.emailVerified && user.role !== 'admin') {
          storage.updateUser(updated);
        }
      }
      return verified;
    } catch {
      return false;
    }
  };

  const logout = async () => {
    try {
      await fbSignOut(auth);
    } catch {
      // ignore
    }
    stopAllServices();
    storage.setCurrentUser(null);
    setUser(null);
    setFirebaseUser(null);
    setIsAdmin(false);
  };

  const updateProfile = async (updatedData: Partial<User>): Promise<void> => {
    if (!user || user.role === 'admin' || isAdmin) return;
    // Strip privilege escalation fields from self-service profile updates
    const safeUpdate = { ...updatedData };
    delete safeUpdate.role;
    delete safeUpdate.isAdmin;
    delete safeUpdate.verificationStatus;
    delete safeUpdate.verifiedAt;
    delete safeUpdate.verifiedBy;
    delete safeUpdate.mustChangePassword;
    delete safeUpdate.passwordChangeRequestedAt;
    delete safeUpdate.passwordChangeRequestedBy;

    const updated: User = { ...user, ...safeUpdate };
    setUser(updated);
    await storage.updateUser(updated, safeUpdate);
  };

  const requestProfessionalVerification = async (payload: {
    professionalType: ProfessionalType;
    registrationNumber?: string;
    ministryOrChurch?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    if (!user) {
      return { success: false, error: 'Faça login para enviar uma solicitação profissional.' };
    }
    if (user.role === 'admin' || isAdmin) {
      return {
        success: false,
        error: 'Contas administrativas são exclusivas de gestão e não podem atuar como profissional.',
      };
    }
    if (isProfessionalRole(user.role)) {
      return { success: true };
    }
    const { professionalType, registrationNumber, ministryOrChurch } = payload;
    if (professionalType === 'psychologist' && !registrationNumber?.trim()) {
      return { success: false, error: 'Informe seu registro CRP para atuação como psicólogo(a).' };
    }
    try {
      const updated: User = {
        ...user,
        requestedRole: professionalType,
        professionalType,
        careCategory: professionalType === 'pastor' ? 'biblical' : 'therapy',
        verificationStatus: 'pending',
        crp: professionalType === 'psychologist' ? registrationNumber?.trim() : user.crp,
        registrationNumber: registrationNumber?.trim() || user.registrationNumber,
        ministryOrChurch:
          professionalType === 'pastor'
            ? ministryOrChurch?.trim() || user.ministryOrChurch
            : user.ministryOrChurch,
      };
      await storage.saveUserToFirestore(updated);
      storage.setCurrentUser(updated);
      setUser(updated);
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Não foi possível enviar a solicitação.',
      };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role: user ? user.role : null,
        isAdmin,
        authReady,
        emailVerified: Boolean(firebaseUser?.emailVerified ?? user?.emailVerified),
        firebaseUser,
        isAuthenticated: !!user,
        login,
        register,
        sendPasswordReset,
        completeRequiredPasswordChange,
        resendVerificationEmail,
        refreshEmailVerification,
        signInWithGoogle,
        logout,
        updateProfile,
        requestProfessionalVerification,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser utilizado dentro de um AuthProvider');
  }
  return context;
};
