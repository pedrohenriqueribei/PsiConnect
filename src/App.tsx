import React, { useState, Suspense, lazy } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { Navbar } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { LandingHero } from './components/LandingHero';
import { PatientMatchingModal } from './components/PatientMatchingModal';
import {
  Appointment,
  isProfessionalRole,
  isAdminRole,
  UserRole,
  User,
  PROFESSIONAL_TYPES_CONFIG,
  ProfessionalType,
  AdminSection,
  PlatformConfig,
  DEFAULT_PLATFORM_CONFIG,
} from './types';
import { CheckCircle2, MailCheck, AlertCircle, RefreshCw, Clock, Wrench } from 'lucide-react';
import { clinicalFormStorage } from './services/clinicalFormStorage';
import { ClinicalForm, FormDispatch } from './types/clinicalForm';
import { FormFillModal } from './components/clinicalForms/FormFillModal';
import { ContactUs } from './components/ContactUs';
import { BrandLogo } from './components/BrandLogo';
import { clinicUnitStorage } from './services/clinicUnitStorage';
import { ClinicUnit } from './types/clinicUnit';
import { PublicClinicModal } from './components/clinicUnit/PublicClinicModal';
import { ArticleModal } from './components/ArticleModal';
import { KNOWLEDGE_ARTICLES, KnowledgeArticle } from './data/knowledgeArticles';
import type { AuthRedirectContext } from './components/LoginPage';
import { storage } from './services/storage';
import { adminService } from './services/adminService';
import { auth, applyActionCode } from './services/firebase';
import { ErrorBoundary } from './components/common/ErrorBoundary';

const PsychologistDashboard = lazy(() =>
  import('./components/PsychologistDashboard').then(m => ({ default: m.PsychologistDashboard }))
);
const PatientDashboard = lazy(() =>
  import('./components/PatientDashboard').then(m => ({ default: m.PatientDashboard }))
);
const VirtualRoom = lazy(() =>
  import('./components/VirtualRoom').then(m => ({ default: m.VirtualRoom }))
);
const UserProfileView = lazy(() =>
  import('./components/UserProfileView').then(m => ({ default: m.UserProfileView }))
);
const PublicProfessionalProfile = lazy(() =>
  import('./components/PublicProfessionalProfile').then(m => ({ default: m.PublicProfessionalProfile }))
);
const LoginPage = lazy(() =>
  import('./components/LoginPage').then(m => ({ default: m.LoginPage }))
);
const AdminPortal = lazy(() =>
  import('./components/admin/AdminPortal').then(m => ({ default: m.AdminPortal }))
);
const ChangePasswordPage = lazy(() =>
  import('./components/ChangePasswordPage').then(m => ({ default: m.ChangePasswordPage }))
);
const PatientDetailsPage = lazy(() =>
  import('./components/patients/PatientDetailsPage').then(m => ({ default: m.PatientDetailsPage }))
);

const isAdminPathname = (pathname: string): boolean => {
  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  return (
    clean === '/admin' ||
    clean.startsWith('/admin/') ||
    clean === '/admin-verificacao' ||
    clean.startsWith('/admin-verificacao/')
  );
};

const resolveAdminSectionFromPathname = (pathname: string): AdminSection => {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/admin/verificacoes' || clean === '/admin-verificacao') return 'verifications';
  if (clean === '/admin/usuarios') return 'users';
  if (clean === '/admin/unidades') return 'units_moderation';
  if (clean === '/admin/suporte') return 'support';
  if (clean === '/admin/configuracoes') return 'settings';
  return 'overview';
};

const getPathForAdminSection = (section: AdminSection): string => {
  switch (section) {
    case 'verifications':
      return '/admin/verificacoes';
    case 'users':
      return '/admin/usuarios';
    case 'units_moderation':
      return '/admin/unidades';
    case 'support':
      return '/admin/suporte';
    case 'settings':
      return '/admin/configuracoes';
    default:
      return '/admin';
  }
};

const PENDING_REDIRECT_STORAGE_KEY = 'psiconnect_pending_redirect';

const PROF_TABS = new Set([
  'agenda',
  'patients',
  'patient-details',
  'matching',
  'availability',
  'records',
  'forms',
  'journey',
  'profile',
  'clinic-unit',
  'public-profile',
  'contact',
  'change-password',
]);

const PATIENT_TABS = new Set([
  'catalog',
  'appointments',
  'patient_forms',
  'patient_records',
  'mood_tracker',
  'profile',
  'public-profile',
  'contact',
  'change-password',
]);

const PUBLIC_TABS = new Set(['home', 'catalog', 'contact', 'public-profile', 'login']);

const extractProfessionalIdFromPath = (pathname: string): string | null => {
  const match = pathname.match(/^\/profissional\/([^/?#]+)/i);
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
};

const extractPatientIdFromPath = (pathname: string): string | null => {
  const match = pathname.match(/^\/(?:meus-pacientes|pacientes)\/([^/?#]+)\/?$/i);
  if (!match || !match[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
};

const readAuthRedirectFromLocationOrStorage = (): AuthRedirectContext | null => {
  try {
    const params = new URLSearchParams(window.location.search);
    const redirectParam = params.get('redirect');
    if (redirectParam && redirectParam.startsWith('/')) {
      const profId = extractProfessionalIdFromPath(redirectParam) || undefined;
      const profUser = profId ? storage.getUserById(profId) : undefined;
      const actionParam = params.get('action');
      return {
        returnTo: redirectParam,
        action:
          actionParam === 'testimonial'
            ? 'testimonial'
            : actionParam === 'book'
            ? 'book'
            : undefined,
        professionalId: profId,
        professionalName: profUser?.name,
        professionalAvatar: profUser?.avatar,
        date: params.get('date') || undefined,
        time: params.get('time') || undefined,
      };
    }

    const raw = window.sessionStorage.getItem(PENDING_REDIRECT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AuthRedirectContext;
      if (parsed && typeof parsed.returnTo === 'string' && parsed.returnTo.startsWith('/')) {
        return parsed;
      }
    }
  } catch {
    // ignore storage/URL errors
  }
  return null;
};

const getDefaultDashboardTab = (isProf: boolean): string => (isProf ? 'agenda' : 'catalog');

const resolveTabForAuthState = (
  tab: string,
  currentUser: User | null
): string => {
  if (currentUser) {
    if (
      currentUser.mustChangePassword &&
      !isAdminRole(currentUser.role) &&
      !currentUser.isAdmin
    ) {
      return 'change-password';
    }
    const prof = isProfessionalRole(currentUser.role);
    if (tab === 'home' || tab === 'login' || tab === 'change-password') {
      return getDefaultDashboardTab(prof);
    }
    if (prof && !PROF_TABS.has(tab)) {
      return 'agenda';
    }
    if (!prof && !PATIENT_TABS.has(tab)) {
      return 'catalog';
    }
    return tab;
  }

  return PUBLIC_TABS.has(tab) ? tab : 'home';
};

const hasAuthActionParams = (search: string = window.location.search): boolean => {
  try {
    const params = new URLSearchParams(search);
    const mode = params.get('mode');
    return (mode === 'resetPassword' || mode === 'verifyEmail') && Boolean(params.get('oobCode'));
  } catch {
    return false;
  }
};

const resolveTabFromPathname = (
  pathname: string,
  currentUser: User | null
): string => {
  if (!currentUser && hasAuthActionParams()) {
    return 'login';
  }

  if (extractProfessionalIdFromPath(pathname)) {
    return resolveTabForAuthState('public-profile', currentUser);
  }

  if (extractPatientIdFromPath(pathname)) {
    return resolveTabForAuthState('patient-details', currentUser);
  }

  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  let mapped = 'home';

  switch (clean) {
    case '/':
    case '/home':
    case '/inicio':
      mapped = 'home';
      break;
    case '/login':
    case '/cadastro':
    case '/register':
      mapped = 'login';
      break;
    case '/painel':
    case '/dashboard':
      mapped = currentUser ? getDefaultDashboardTab(isProfessionalRole(currentUser.role)) : 'home';
      break;
    case '/especialistas':
    case '/catalog':
    case '/catalogo':
      mapped = 'catalog';
      break;
    case '/agenda':
      mapped = 'agenda';
      break;
    case '/meus-pacientes':
    case '/pacientes':
      mapped = 'patients';
      break;
    case '/pacientes-sugeridos':
    case '/matching':
      mapped = 'matching';
      break;
    case '/disponibilidade':
    case '/availability':
      mapped = 'availability';
      break;
    case '/prontuarios':
    case '/records':
      mapped = 'records';
      break;
    case '/formularios':
    case '/forms':
      mapped = 'forms';
      break;
    case '/jornada':
    case '/journey':
      mapped = 'journey';
      break;
    case '/consultas':
    case '/appointments':
      mapped = 'appointments';
      break;
    case '/questionarios':
    case '/patient_forms':
      mapped = 'patient_forms';
      break;
    case '/orientacoes':
    case '/patient_records':
      mapped = 'patient_records';
      break;
    case '/diario-de-humor':
    case '/mood_tracker':
      mapped = 'mood_tracker';
      break;
    case '/perfil':
    case '/profile':
      mapped = 'profile';
      break;
    case '/unidade-clinica':
    case '/clinic-unit':
      mapped = 'clinic-unit';
      break;
    case '/contato':
    case '/contact':
    case '/fale-conosco':
      mapped = 'contact';
      break;
    case '/mudar-senha':
      mapped = 'change-password';
      break;
    default:
      mapped = 'home';
      break;
  }

  return resolveTabForAuthState(mapped, currentUser);
};

const getPathForTab = (
  tab: string,
  currentUser: User | null,
  publicProfileId?: string | null,
  detailPatientId?: string | null
): string => {
  if (tab === 'public-profile') {
    return publicProfileId
      ? `/profissional/${encodeURIComponent(publicProfileId)}`
      : '/especialistas';
  }
  if (tab === 'patient-details') {
    return detailPatientId
      ? `/meus-pacientes/${encodeURIComponent(detailPatientId)}`
      : '/meus-pacientes';
  }
  if (tab === 'login') {
    return '/login';
  }

  if (currentUser) {
    const prof = isProfessionalRole(currentUser.role);
    if (!prof && tab === 'catalog') {
      return '/painel';
    }
  }

  switch (tab) {
    case 'home':
      return '/';
    case 'catalog':
      return '/especialistas';
    case 'agenda':
      return '/agenda';
    case 'patients':
      return '/meus-pacientes';
    case 'matching':
      return '/pacientes-sugeridos';
    case 'availability':
      return '/disponibilidade';
    case 'records':
      return '/prontuarios';
    case 'forms':
      return '/formularios';
    case 'journey':
      return '/jornada';
    case 'appointments':
      return '/consultas';
    case 'patient_forms':
      return '/questionarios';
    case 'patient_records':
      return '/orientacoes';
    case 'mood_tracker':
      return '/diario-de-humor';
    case 'profile':
      return '/perfil';
    case 'clinic-unit':
      return '/unidade-clinica';
    case 'contact':
      return '/contato';
    case 'change-password':
      return '/mudar-senha';
    default:
      return currentUser ? '/painel' : '/';
  }
};

const MainApp: React.FC<{ platformConfig: PlatformConfig }> = ({ platformConfig }) => {
  const { user, role, emailVerified, resendVerificationEmail, refreshEmailVerification } = useAuth();
  const isProf = isProfessionalRole(role);
  const mustChangePassword = Boolean(
    user && !isAdminRole(user.role) && !user.isAdmin && user.mustChangePassword
  );
  const [verifyBannerMsg, setVerifyBannerMsg] = useState<string | null>(null);
  const [verifyBannerLoading, setVerifyBannerLoading] = useState(false);
  const [emailVerifiedToast, setEmailVerifiedToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const processedVerifyCodeRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!user) return;
    try {
      const url = new URL(window.location.href);
      const modeParam = url.searchParams.get('mode');
      const oobCodeParam = url.searchParams.get('oobCode');
      if (modeParam !== 'verifyEmail' || !oobCodeParam) return;
      if (processedVerifyCodeRef.current === oobCodeParam) return;
      processedVerifyCodeRef.current = oobCodeParam;

      let cancelled = false;
      (async () => {
        try {
          await applyActionCode(auth, oobCodeParam);
          await refreshEmailVerification();
          if (!cancelled) {
            setEmailVerifiedToast({
              type: 'success',
              message: 'E-mail verificado com sucesso! Sua conta foi validada.',
            });
          }
        } catch {
          if (!cancelled) {
            setEmailVerifiedToast({
              type: 'error',
              message:
                'Este link de validação expirou ou já foi utilizado. Caso ainda esteja pendente, clique em "Reenviar Verificação".',
            });
          }
        } finally {
          try {
            const cleanUrl = new URL(window.location.href);
            ['mode', 'oobCode', 'apiKey', 'lang', 'continueUrl'].forEach(p =>
              cleanUrl.searchParams.delete(p)
            );
            const nextSearch = cleanUrl.searchParams.toString();
            window.history.replaceState(
              window.history.state,
              '',
              `${cleanUrl.pathname}${nextSearch ? `?${nextSearch}` : ''}${cleanUrl.hash}`
            );
          } catch {
            // ignore URL cleanup errors
          }
        }
      })();
      return () => {
        cancelled = true;
      };
    } catch {
      // ignore URL parsing errors
    }
  }, [user, refreshEmailVerification]);

  // Tab state: redirects to dashboard panel when logged in, or 'home' when logged out
  const [publicProfileId, setPublicProfileId] = useState<string | null>(() =>
    extractProfessionalIdFromPath(window.location.pathname)
  );
  const [selectedPatientDetailId, setSelectedPatientDetailId] = useState<string | null>(() =>
    extractPatientIdFromPath(window.location.pathname)
  );
  const [dashboardTargetPatientId, setDashboardTargetPatientId] = useState<string | undefined>(
    undefined
  );
  const [pendingAuthRedirect, setPendingAuthRedirect] = useState<AuthRedirectContext | null>(() =>
    readAuthRedirectFromLocationOrStorage()
  );
  const [autoOpenProfileBooking, setAutoOpenProfileBooking] = useState<boolean>(false);
  const [preselectedProfileSlot, setPreselectedProfileSlot] = useState<{
    date?: string;
    time?: string;
  } | null>(null);
  const [loginPageMode, setLoginPageMode] = useState<'login' | 'register'>(() => {
    const lower = window.location.pathname.toLowerCase();
    return lower.startsWith('/cadastro') || lower.startsWith('/register') ? 'register' : 'login';
  });
  const [loginPageRole, setLoginPageRole] = useState<UserRole>('patient');

  const [activeTab, setActiveTab] = useState<string>(() =>
    resolveTabFromPathname(window.location.pathname, user)
  );
  const [navNonce, setNavNonce] = useState<number>(0);
  const [selectedArticle, setSelectedArticle] = useState<KnowledgeArticle | null>(null);

  // Direct share link form modal
  const [sharedFormToFill, setSharedFormToFill] = useState<{
    form: ClinicalForm;
    dispatch?: FormDispatch;
  } | null>(null);

  // Direct QR code / check-in modal
  const [publicClinicModal, setPublicClinicModal] = useState<{
    unit: ClinicUnit;
    mode: 'checkin' | 'profile';
  } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const handleHash = async () => {
      const hash = window.location.hash;
      if (hash.startsWith('#form-')) {
        const token = hash.replace('#form-', '');
        const resolved = await clinicalFormStorage.fetchDispatchByTokenAsync(token);
        if (!cancelled && resolved?.form) {
          setSharedFormToFill({ form: resolved.form, dispatch: resolved.dispatch });
        }
      } else if (hash.startsWith('#checkin-')) {
        const unitId = hash.replace('#checkin-', '');
        const unit = await clinicUnitStorage.fetchClinicUnitByIdFromFirestore(unitId);
        if (!cancelled && unit) {
          setPublicClinicModal({ unit, mode: 'checkin' });
        }
      } else if (hash.startsWith('#clinica-')) {
        const unitId = hash.replace('#clinica-', '');
        const unit = await clinicUnitStorage.fetchClinicUnitByIdFromFirestore(unitId);
        if (!cancelled && unit) {
          setPublicClinicModal({ unit, mode: 'profile' });
        }
      }
    };
    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', handleHash);
    };
  }, []);

  // Modal Auth state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [initialAuthRole, setInitialAuthRole] = useState<UserRole>('patient');
  const [initialAuthMode, setInitialAuthMode] = useState<'login' | 'register'>('login');
  const [patientMatchingModalOpen, setPatientMatchingModalOpen] = useState(false);

  // Active Virtual Room
  const [activeRoomAppointment, setActiveRoomAppointment] = useState<Appointment | null>(null);

  const savePendingRedirect = (ctx: AuthRedirectContext | null) => {
    setPendingAuthRedirect(ctx);
    try {
      if (ctx) {
        window.sessionStorage.setItem(PENDING_REDIRECT_STORAGE_KEY, JSON.stringify(ctx));
      } else {
        window.sessionStorage.removeItem(PENDING_REDIRECT_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const navigateToPatientDetails = (patientId: string) => {
    const targetPath = `/meus-pacientes/${encodeURIComponent(patientId)}`;
    setSelectedPatientDetailId(patientId);
    if (window.location.pathname !== targetPath || window.location.search) {
      window.history.pushState(
        { tab: 'patient-details', patientId },
        '',
        targetPath
      );
    }
    setActiveTab('patient-details');
    setNavNonce(n => n + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToProfessionalProfile = (
    profId: string,
    options?: { autoOpenBooking?: boolean; date?: string; time?: string }
  ) => {
    const targetPath = `/profissional/${encodeURIComponent(profId)}`;
    setPublicProfileId(profId);
    setAutoOpenProfileBooking(Boolean(options?.autoOpenBooking));
    setPreselectedProfileSlot(
      options?.date || options?.time ? { date: options.date, time: options.time } : null
    );
    if (window.location.pathname !== targetPath || window.location.search) {
      window.history.pushState(
        { tab: 'public-profile', professionalId: profId },
        '',
        targetPath
      );
    }
    setActiveTab('public-profile');
    setNavNonce(n => n + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToLogin = (
    redirectCtx?: AuthRedirectContext | null,
    mode: 'login' | 'register' = 'login',
    defaultRole: UserRole = 'patient'
  ) => {
    savePendingRedirect(redirectCtx || null);
    setLoginPageMode(mode);
    setLoginPageRole(defaultRole);
    const params = new URLSearchParams();
    if (redirectCtx?.returnTo) params.set('redirect', redirectCtx.returnTo);
    if (redirectCtx?.action) params.set('action', redirectCtx.action);
    if (redirectCtx?.date) params.set('date', redirectCtx.date);
    if (redirectCtx?.time) params.set('time', redirectCtx.time);
    const qs = params.toString();
    const targetUrl = qs ? `/login?${qs}` : '/login';
    window.history.pushState({ tab: 'login' }, '', targetUrl);
    setActiveTab('login');
    setNavNonce(n => n + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthSuccessReturn = (loggedUser: User) => {
    if (
      loggedUser.mustChangePassword &&
      !isAdminRole(loggedUser.role) &&
      !loggedUser.isAdmin
    ) {
      savePendingRedirect(null);
      handleNavigateTab('change-password', loggedUser);
      return;
    }

    const activeRedirect = pendingAuthRedirect || readAuthRedirectFromLocationOrStorage();
    savePendingRedirect(null);

    if (activeRedirect?.returnTo) {
      const profId =
        activeRedirect.professionalId ||
        extractProfessionalIdFromPath(activeRedirect.returnTo);
      if (profId) {
        navigateToProfessionalProfile(profId, {
          autoOpenBooking: activeRedirect.action === 'book',
          date: activeRedirect.date,
          time: activeRedirect.time,
        });
        return;
      }

      const fallbackTab = resolveTabFromPathname(activeRedirect.returnTo, loggedUser);
      handleNavigateTab(fallbackTab, loggedUser);
      return;
    }

    if (loggedUser.isAdmin || isAdminRole(loggedUser.role)) {
      return;
    }

    const targetIsProf = isProfessionalRole(loggedUser.role);
    handleNavigateTab(getDefaultDashboardTab(targetIsProf), loggedUser);
  };

  const handleOpenLogin = () => {
    setInitialAuthMode('login');
    setInitialAuthRole('patient');
    setAuthModalOpen(true);
  };

  const handleOpenRegister = (defaultRole: UserRole = 'patient') => {
    setInitialAuthMode('register');
    setInitialAuthRole(defaultRole);
    setAuthModalOpen(true);
  };

  // Enforce route guards & redirect logged-in users from '/' or '/login' cleanly
  React.useEffect(() => {
    if (user && activeTab === 'login') {
      const pending = pendingAuthRedirect || readAuthRedirectFromLocationOrStorage();
      if (pending?.returnTo) {
        handleAuthSuccessReturn(user);
        return;
      }
    }

    const resolvedTab = resolveTabForAuthState(activeTab, user);
    if (resolvedTab !== activeTab) {
      setActiveTab(resolvedTab);
    }
    const targetPath = getPathForTab(
      resolvedTab,
      user,
      publicProfileId,
      selectedPatientDetailId
    );
    if (window.location.pathname !== targetPath) {
      const keepSearch =
        resolvedTab === 'login' || hasAuthActionParams() ? window.location.search : '';
      window.history.replaceState(
        {
          tab: resolvedTab,
          professionalId: publicProfileId,
          patientId: selectedPatientDetailId,
        },
        '',
        `${targetPath}${keepSearch}${window.location.hash}`
      );
    }
  }, [user, activeTab, publicProfileId, selectedPatientDetailId]);

  React.useEffect(() => {
    if (mustChangePassword) {
      setActiveRoomAppointment(null);
      setAuthModalOpen(false);
      setPatientMatchingModalOpen(false);
      setSelectedArticle(null);
      setSharedFormToFill(null);
      setPublicClinicModal(null);
    }
  }, [mustChangePassword]);

  // Sync browser Back/Forward navigation
  React.useEffect(() => {
    const handlePopState = () => {
      if (isAdminPathname(window.location.pathname)) return;
      const nextProfId = extractProfessionalIdFromPath(window.location.pathname);
      const nextPatientId = extractPatientIdFromPath(window.location.pathname);
      setPublicProfileId(nextProfId);
      setSelectedPatientDetailId(nextPatientId);
      if (window.location.pathname.toLowerCase().startsWith('/login')) {
        setPendingAuthRedirect(readAuthRedirectFromLocationOrStorage());
      }
      const nextTab = resolveTabFromPathname(window.location.pathname, user);
      setActiveTab(nextTab);
      setNavNonce(n => n + 1);
      const targetPath = getPathForTab(nextTab, user, nextProfId, nextPatientId);
      if (window.location.pathname !== targetPath) {
        const keepSearch =
          nextTab === 'login' || hasAuthActionParams() ? window.location.search : '';
        window.history.replaceState(
          { tab: nextTab, professionalId: nextProfId, patientId: nextPatientId },
          '',
          `${targetPath}${keepSearch}${window.location.hash}`
        );
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [user]);

  const handleNavigateTab = (tab: string, overrideUser?: User | null) => {
    if (tab === 'ethics') {
      const ethicsArticle =
        KNOWLEDGE_ARTICLES.find(a => a.id === 'art-etica-cfp-lgpd') || KNOWLEDGE_ARTICLES[1];
      setSelectedArticle(ethicsArticle);
      return;
    }
    const effectiveUser = overrideUser !== undefined ? overrideUser : user;
    const resolvedTab = resolveTabForAuthState(tab, effectiveUser);
    if (resolvedTab !== 'records' && resolvedTab !== 'forms') {
      setDashboardTargetPatientId(undefined);
    }
    const targetPath = getPathForTab(
      resolvedTab,
      effectiveUser,
      publicProfileId,
      selectedPatientDetailId
    );
    if (window.location.pathname !== targetPath || window.location.search) {
      window.history.pushState(
        {
          tab: resolvedTab,
          professionalId: publicProfileId,
          patientId: selectedPatientDetailId,
        },
        '',
        `${targetPath}${window.location.hash}`
      );
    }
    setActiveTab(resolvedTab);
    setNavNonce(n => n + 1);
  };

  const handleSelectProfessionalFromSearch = (professional: User) => {
    navigateToProfessionalProfile(professional.id);
  };

  const handleArticleAction = (targetTab: string) => {
    if (targetTab === 'records') {
      if (user && isProf) {
        handleNavigateTab('records');
      } else if (user) {
        handleNavigateTab('patient_records');
      } else {
        handleNavigateTab('catalog');
      }
      return;
    }
    if (targetTab === 'mood_tracker' || targetTab === 'patient_records') {
      if (user && !isProf) {
        handleNavigateTab(targetTab);
      } else if (!user) {
        handleOpenLogin();
      } else {
        handleNavigateTab('agenda');
      }
      return;
    }
    if (targetTab === 'catalog' && user && isProf) {
      handleNavigateTab('matching');
      return;
    }
    handleNavigateTab(targetTab);
  };

  // If in an active video consultation
  if (activeRoomAppointment && !mustChangePassword) {
    return (
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-xs text-slate-500">Conectando à sala segura...</div>}>
        <VirtualRoom
          appointment={activeRoomAppointment}
          onLeave={() => setActiveRoomAppointment(null)}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200 overflow-x-clip">
      {/* Top Navigation */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={handleNavigateTab}
        onOpenLogin={handleOpenLogin}
        onOpenRegister={handleOpenRegister}
        onSelectArticle={article => setSelectedArticle(article)}
        onSelectProfessional={handleSelectProfessionalFromSearch}
        onViewPublicProfile={
          user && isProf ? () => navigateToProfessionalProfile(user.id) : undefined
        }
      />

      {/* Main View Router */}
      <main className="flex-1">
        {platformConfig.maintenanceBannerEnabled && platformConfig.maintenanceBannerMessage && (
          <div className="bg-slate-900 dark:bg-slate-800 border-b border-slate-800 dark:border-slate-700 px-4 py-2 text-xs text-white">
            <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 text-center">
              <Wrench className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{platformConfig.maintenanceBannerMessage}</span>
            </div>
          </div>
        )}

        {emailVerifiedToast && (
          <div
            className={`border-b px-4 py-2.5 text-xs ${
              emailVerifiedToast.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
            }`}
          >
            <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {emailVerifiedToast.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                )}
                <span className="font-semibold">{emailVerifiedToast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setEmailVerifiedToast(null)}
                className="text-[11px] font-semibold underline opacity-80 hover:opacity-100 cursor-pointer shrink-0"
              >
                Fechar
              </button>
            </div>
          </div>
        )}

        {user && !emailVerified && (
          <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Verifique seu endereço de e-mail (<strong>{user.email}</strong>) para liberar agendamentos, prontuários e formulários clínicos.
                  {verifyBannerMsg && <span className="ml-2 font-semibold text-emerald-700 dark:text-emerald-300">{verifyBannerMsg}</span>}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={verifyBannerLoading}
                  onClick={async () => {
                    setVerifyBannerLoading(true);
                    const res = await resendVerificationEmail();
                    setVerifyBannerMsg(res.success ? 'E-mail reenviado!' : res.error || 'Erro ao reenviar.');
                    setVerifyBannerLoading(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold disabled:opacity-50"
                >
                  <MailCheck className="w-3.5 h-3.5" />
                  <span>Reenviar Verificação</span>
                </button>
                <button
                  type="button"
                  disabled={verifyBannerLoading}
                  onClick={async () => {
                    setVerifyBannerLoading(true);
                    const ok = await refreshEmailVerification();
                    setVerifyBannerMsg(ok ? 'E-mail verificado com sucesso!' : 'Ainda pendente. Clique no link enviado.');
                    setVerifyBannerLoading(false);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Já Verifiquei</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {user && !isProf && user.verificationStatus === 'pending' && (
          <div className="bg-sky-50 dark:bg-sky-950/60 border-b border-sky-200 dark:border-sky-800 px-4 py-2.5 text-xs text-sky-950 dark:text-sky-100">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start sm:items-center gap-2">
                <Clock className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5 sm:mt-0" />
                <span>
                  <strong>Cadastro Profissional em Análise:</strong>{' '}
                  {emailVerified
                    ? 'Seu e-mail já foi confirmado. '
                    : 'Após confirmar seu e-mail, '}
                  sua atuação como{' '}
                  <strong>
                    {PROFESSIONAL_TYPES_CONFIG[
                      ((user.requestedRole || user.professionalType || 'psychologist') as ProfessionalType)
                    ]?.label || 'Profissional'}
                  </strong>{' '}
                  aguarda homologação do administrador (validação de CRP/credenciais). Até lá, seu acesso permanece como paciente.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleNavigateTab('profile')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-200 font-semibold cursor-pointer"
                >
                  <span>Ver Solicitação</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {user && !isProf && user.verificationStatus === 'rejected' && (
          <div className="bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-800 px-4 py-2.5 text-xs text-rose-900 dark:text-rose-200">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  <strong>Solicitação profissional não aprovada:</strong>{' '}
                  {user.verificationRejectionReason || 'Verifique seus dados e registro profissional.'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleNavigateTab('profile')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold shrink-0 cursor-pointer"
              >
                <span>Revisar no Perfil</span>
              </button>
            </div>
          </div>
        )}

        <Suspense fallback={<div className="min-h-[45vh] flex items-center justify-center text-xs text-slate-500">Carregando módulo...</div>}>
          {mustChangePassword && user ? (
            <ChangePasswordPage
              onCompleted={() => handleNavigateTab(getDefaultDashboardTab(isProf))}
            />
          ) : activeTab === 'login' && !user ? (
            <LoginPage
              redirectContext={pendingAuthRedirect}
              initialMode={loginPageMode}
              initialRole={loginPageRole}
              platformConfig={platformConfig}
              onLoginSuccess={loggedUser => handleAuthSuccessReturn(loggedUser)}
              onPatientRegistered={() => setPatientMatchingModalOpen(true)}
              onCancel={() => {
                const returnTo = pendingAuthRedirect?.returnTo;
                savePendingRedirect(null);
                if (returnTo) {
                  const backProfId = extractProfessionalIdFromPath(returnTo);
                  if (backProfId) {
                    navigateToProfessionalProfile(backProfId);
                    return;
                  }
                }
                handleNavigateTab('home');
              }}
            />
          ) : activeTab === 'public-profile' && publicProfileId ? (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-12">
              <PublicProfessionalProfile
                professionalId={publicProfileId}
                currentUser={user}
                autoOpenBooking={autoOpenProfileBooking}
                preselectedSlot={preselectedProfileSlot}
                onConsumeAutoOpenBooking={() => setAutoOpenProfileBooking(false)}
                onBackToCatalog={() => handleNavigateTab('catalog')}
                onRequireLogin={(action, slot) => {
                  const profObj = storage.getUserById(publicProfileId);
                  navigateToLogin(
                    {
                      returnTo: `/profissional/${encodeURIComponent(publicProfileId)}`,
                      action,
                      professionalId: publicProfileId,
                      professionalName: profObj?.name,
                      professionalAvatar: profObj?.avatar,
                      date: slot?.date,
                      time: slot?.time,
                    },
                    'login',
                    'patient'
                  );
                }}
                onEditOwnProfile={
                  user && user.id === publicProfileId
                    ? () => handleNavigateTab('profile')
                    : undefined
                }
                onBookingCompleted={() => {
                  if (user && !isProf) {
                    handleNavigateTab('appointments');
                  }
                }}
              />
            </div>
          ) : activeTab === 'contact' ? (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-12">
              <ContactUs
                isStandalonePage={true}
                supportEmail={platformConfig.supportEmail || undefined}
                onNavigateHome={() => handleNavigateTab(user ? getDefaultDashboardTab(isProf) : 'home')}
              />
            </div>
          ) : (activeTab === 'profile' || activeTab === 'clinic-unit') && user ? (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-12">
              <UserProfileView
                initialTab={activeTab === 'clinic-unit' ? 'clinicUnit' : undefined}
                onBack={() => handleNavigateTab(getDefaultDashboardTab(isProf))}
                onViewPublicProfile={profId => navigateToProfessionalProfile(profId)}
              />
            </div>
          ) : activeTab === 'patient-details' && user && isProf && selectedPatientDetailId ? (
            <PatientDetailsPage
              patientId={selectedPatientDetailId}
              onBackToList={() => handleNavigateTab('patients')}
              onOpenRecord={pid => {
                setDashboardTargetPatientId(pid);
                handleNavigateTab('records');
              }}
              onNewAppointment={() => handleNavigateTab('agenda')}
              onOpenForms={pid => {
                setDashboardTargetPatientId(pid);
                handleNavigateTab('forms');
              }}
            />
          ) : user ? (
            isProf ? (
              <PsychologistDashboard
                onJoinRoom={apt => setActiveRoomAppointment(apt)}
                onViewPublicProfile={() => navigateToProfessionalProfile(user.id)}
                onViewPatientDetails={pid => navigateToPatientDetails(pid)}
                initialTargetPatientId={dashboardTargetPatientId}
                activeSubTab={activeTab === 'home' ? 'agenda' : activeTab}
                navNonce={navNonce}
                onNavigateSubTab={tab => handleNavigateTab(tab)}
              />
            ) : (
              <PatientDashboard
                onJoinRoom={apt => setActiveRoomAppointment(apt)}
                onOpenAuth={handleOpenLogin}
                onViewProfessionalProfile={prof => navigateToProfessionalProfile(prof.id)}
                activeSubTab={activeTab === 'home' ? 'catalog' : activeTab}
                navNonce={navNonce}
              />
            )
          ) : (
            <>
              {activeTab === 'catalog' ? (
                <PatientDashboard
                  onJoinRoom={apt => setActiveRoomAppointment(apt)}
                  onOpenAuth={handleOpenLogin}
                  onViewProfessionalProfile={prof => navigateToProfessionalProfile(prof.id)}
                  onRequireAuthForBooking={prof =>
                    navigateToLogin(
                      {
                        returnTo: `/profissional/${encodeURIComponent(prof.id)}`,
                        action: 'book',
                        professionalId: prof.id,
                        professionalName: prof.name,
                        professionalAvatar: prof.avatar,
                      },
                      'login',
                      'patient'
                    )
                  }
                  activeSubTab="catalog"
                  navNonce={navNonce}
                />
              ) : (
                <LandingHero
                  onFindPsychologist={() => handleNavigateTab('catalog')}
                  onRegisterPsychologist={() => handleOpenRegister('psychologist')}
                  onRegisterPatient={() => handleOpenRegister('patient')}
                  onOpenLogin={handleOpenLogin}
                />
              )}
            </>
          )}
        </Suspense>
      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 mt-16 py-10 text-xs text-slate-500 dark:text-slate-400 transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
          <div className="space-y-3 md:col-span-2">
            <BrandLogo size="md" subtitle="Tecnologia & Conexão em Saúde Mental e Aconselhamento" animated={true} />
            <p className="max-w-md text-slate-500 dark:text-slate-400 leading-relaxed">
              Plataforma de intermediação e telepsicologia que aproxima especialistas e pacientes com segurança técnica e conformidade rigorosa com as resoluções do Conselho Federal de Psicologia (CFP nº 011/2018).
            </p>
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold pt-1">
              <CheckCircle2 className="w-4 h-4" />
              <span>Ambiente seguro com criptografia e prontuário sigiloso</span>
            </div>
          </div>

          <div>
            <span className="font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider block mb-2">
              Atendimento & Ética
            </span>
            <ul className="space-y-1.5 text-slate-500 dark:text-slate-400">
              <li>
                <button 
                  onClick={() => handleNavigateTab('contact')}
                  className="hover:text-sky-700 dark:hover:text-sky-400 font-semibold text-slate-700 dark:text-slate-300 transition-colors text-left"
                >
                  Fale Conosco (Suporte & Contato)
                </button>
              </li>
              <li>Resolução CFP nº 011/2018</li>
              <li>Código de Ética do Psicólogo</li>
              <li>Prontuário (Res. CFP nº 001/2009)</li>
              <li>Proteção de Dados & Sigilo (LGPD)</li>
            </ul>
          </div>

          <div>
            <span className="font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider block mb-2">
              Apoio Emergencial
            </span>
            <p className="text-slate-500 dark:text-slate-400 mb-2">
              Em caso de crise grave ou pensamentos suicidas, procure apoio imediato:
            </p>
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-medium flex items-center justify-between">
              <span>CVV - Apoio à Vida</span>
              <span className="font-bold">Ligue 188 (Gratuito)</span>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-6 pt-6 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} PsiConnect. Todos os direitos reservados.</p>
          <div className="flex items-center gap-4 text-slate-400 dark:text-slate-500">
            <button 
              onClick={() => handleNavigateTab('contact')}
              className="hover:text-sky-700 dark:hover:text-sky-400 text-slate-600 dark:text-slate-300 transition-colors"
            >
              Fale Conosco
            </button>
            <span>·</span>
            <span>Privacidade</span>
            <span>·</span>
            <span>Termos de Uso</span>
            <span>·</span>
            <span>Código de Ética CFP</span>
          </div>
        </div>
      </footer>

      {/* Auth Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialRole={initialAuthRole}
        initialMode={initialAuthMode}
        platformConfig={platformConfig}
        onPatientRegistered={() => {
          setPatientMatchingModalOpen(true);
        }}
        onAuthSuccess={(loggedUser) => {
          const effectiveUser = loggedUser ?? user;
          if (effectiveUser && (effectiveUser.isAdmin || isAdminRole(effectiveUser.role))) {
            return;
          }
          if (pendingAuthRedirect?.returnTo && effectiveUser) {
            handleAuthSuccessReturn(effectiveUser);
            return;
          }
          if (activeTab === 'public-profile' && publicProfileId) {
            return;
          }
          const targetIsProf = effectiveUser
            ? isProfessionalRole(effectiveUser.role)
            : initialAuthRole !== 'patient';
          handleNavigateTab(getDefaultDashboardTab(targetIsProf), effectiveUser);
        }}
      />

      {/* Patient Intake Onboarding Modal after registration */}
      <PatientMatchingModal
        isOpen={patientMatchingModalOpen}
        isInitialOnboarding={true}
        onClose={() => setPatientMatchingModalOpen(false)}
      />

      {/* Direct Link Form Fill Modal */}
      {sharedFormToFill && (
        <FormFillModal
          isOpen={!!sharedFormToFill}
          onClose={() => {
            setSharedFormToFill(null);
            window.location.hash = '';
          }}
          form={sharedFormToFill.form}
          dispatch={sharedFormToFill.dispatch}
          patientId={user?.id || sharedFormToFill.dispatch?.patientId || 'anonimo'}
          patientName={user?.name || sharedFormToFill.dispatch?.patientName || 'Paciente'}
          patientEmail={user?.email || sharedFormToFill.dispatch?.patientEmail}
        />
      )}

      {/* Public Clinic QR Code Check-in / Profile Modal */}
      {publicClinicModal && (
        <PublicClinicModal
          isOpen={!!publicClinicModal}
          onClose={() => {
            setPublicClinicModal(null);
            window.location.hash = '';
          }}
          unit={publicClinicModal.unit}
          initialMode={publicClinicModal.mode}
        />
      )}

      {/* Article Reader Modal (from Global Search / Ethics) */}
      <ArticleModal
        article={selectedArticle}
        onClose={() => setSelectedArticle(null)}
        onNavigateAction={handleArticleAction}
      />
    </div>
  );
};


const AppRouter: React.FC = () => {
  const { user, isAdmin, authReady } = useAuth();
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [adminRouteActive, setAdminRouteActive] = useState<boolean>(() =>
    isAdminPathname(window.location.pathname)
  );
  const [adminSection, setAdminSection] = useState<AdminSection>(() =>
    resolveAdminSectionFromPathname(window.location.pathname)
  );

  React.useEffect(() => {
    void adminService.fetchPlatformConfig().then(setPlatformConfig);
  }, []);

  React.useEffect(() => {
    const onPopState = () => {
      const nextIsAdminPath = isAdminPathname(window.location.pathname);
      setAdminRouteActive(nextIsAdminPath);
      if (nextIsAdminPath) {
        setAdminSection(resolveAdminSectionFromPathname(window.location.pathname));
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const isAuthenticatedAdmin = Boolean(user && (isAdmin || isAdminRole(user.role)));

  // Any authenticated admin is ALWAYS isolated into /admin and never accesses production panels
  React.useEffect(() => {
    if (!authReady) return;
    if (isAuthenticatedAdmin) {
      const targetAdminPath = getPathForAdminSection(adminSection);
      if (!isAdminPathname(window.location.pathname)) {
        window.history.replaceState({ adminSection }, '', targetAdminPath);
      }
      if (!adminRouteActive) {
        setAdminRouteActive(true);
      }
    }
  }, [authReady, isAuthenticatedAdmin, adminSection, adminRouteActive]);

  const handleNavigateAdminSection = (section: AdminSection) => {
    setAdminSection(section);
    const nextPath = getPathForAdminSection(section);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ adminSection: section }, '', nextPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExitToProduction = () => {
    setAdminRouteActive(false);
    window.history.pushState({}, '', '/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (adminRouteActive || isAuthenticatedAdmin) {
    return (
      <ErrorBoundary onReset={() => window.location.reload()}>
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 flex items-center justify-center text-xs">
              Carregando ambiente administrativo...
            </div>
          }
        >
          <AdminPortal
            activeSection={adminSection}
            onNavigateSection={handleNavigateAdminSection}
            onExitToProduction={handleExitToProduction}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return <MainApp platformConfig={platformConfig} />;
};

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ThemeProvider>
  );
}
