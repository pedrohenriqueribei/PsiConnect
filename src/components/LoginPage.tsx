import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  User,
  UserRole,
  ProfessionalType,
  PROFESSIONAL_TYPES_CONFIG,
  MAIN_APPROACH_OPTIONS,
  SUGGESTED_FORMATIONS_BY_TYPE,
  SUGGESTED_SPECIALIZATIONS_BY_TYPE,
  PlatformConfig,
  DEFAULT_PLATFORM_CONFIG,
} from '../types';
import { maskPhone } from '../utils/maskUtils';
import { formatDateBR } from '../utils/dateUtils';
import { BrandLogo } from './BrandLogo';
import { MediaImage } from './MediaImage';
import { auth, verifyPasswordResetCode, confirmPasswordReset, applyActionCode } from '../services/firebase';
import {
  ArrowLeft,
  Lock,
  Mail,
  User as UserIcon,
  Phone,
  AlertCircle,
  Calendar,
  Clock,
  ShieldCheck,
  Brain,
  Leaf,
  Compass,
  BookOpen,
  FileCheck,
  Building2,
  DollarSign,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
} from 'lucide-react';

export interface AuthRedirectContext {
  returnTo: string;
  action?: 'book' | 'testimonial';
  professionalId?: string;
  professionalName?: string;
  professionalAvatar?: string;
  date?: string;
  time?: string;
}

interface LoginPageProps {
  redirectContext?: AuthRedirectContext | null;
  initialMode?: 'login' | 'register';
  initialRole?: UserRole;
  platformConfig?: PlatformConfig;
  onLoginSuccess: (loggedUser: User) => void;
  onCancel: () => void;
  onPatientRegistered?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  redirectContext,
  initialMode = 'login',
  initialRole = 'patient',
  platformConfig = DEFAULT_PLATFORM_CONFIG,
  onLoginSuccess,
  onCancel,
  onPatientRegistered,
}) => {
  const initialActionParams = React.useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const actionMode = params.get('mode');
      const code = params.get('oobCode');
      if ((actionMode === 'resetPassword' || actionMode === 'verifyEmail') && code) {
        return { mode: actionMode, oobCode: code };
      }
    } catch {
      // ignore URL parsing errors
    }
    return null;
  }, []);

  const { login, register, signInWithGoogle, sendPasswordReset } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'reset' | 'confirm_reset'>(
    initialActionParams?.mode === 'resetPassword' ? 'confirm_reset' : initialMode
  );
  const [resetSuccessMsg, setResetSuccessMsg] = useState('');
  const [resetCooldownSec, setResetCooldownSec] = useState(0);

  // In-app Firebase oobCode password reset states
  const [activeOobCode, setActiveOobCode] = useState<string | null>(
    initialActionParams?.mode === 'resetPassword' ? initialActionParams.oobCode : null
  );
  const [oobChecking, setOobChecking] = useState(
    initialActionParams?.mode === 'resetPassword'
  );
  const [oobEmail, setOobEmail] = useState('');
  const [oobError, setOobError] = useState('');
  const [verifyEmailStatus, setVerifyEmailStatus] = useState<
    'idle' | 'checking' | 'success' | 'error'
  >(initialActionParams?.mode === 'verifyEmail' ? 'checking' : 'idle');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  const [accountCategory, setAccountCategory] = useState<'patient' | 'professional'>(
    initialRole === 'patient' ? 'patient' : 'professional'
  );
  const [selectedProfessionalType, setSelectedProfessionalType] = useState<ProfessionalType>(
    initialRole === 'pastor'
      ? 'pastor'
      : initialRole === 'therapist'
      ? 'therapist'
      : initialRole === 'psychoanalyst'
      ? 'psychoanalyst'
      : 'psychologist'
  );

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [ministryOrChurch, setMinistryOrChurch] = useState('');
  const [approach, setApproach] = useState('Terapia Cognitivo-Comportamental (TCC)');
  const [hourlyRate, setHourlyRate] = useState<string>('180,00');
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const clearActionQueryParams = React.useCallback(() => {
    try {
      const url = new URL(window.location.href);
      ['mode', 'oobCode', 'apiKey', 'lang', 'continueUrl'].forEach(param =>
        url.searchParams.delete(param)
      );
      const nextSearch = url.searchParams.toString();
      window.history.replaceState(
        window.history.state,
        '',
        `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`
      );
    } catch {
      // ignore URL cleanup errors
    }
  }, []);

  React.useEffect(() => {
    if (initialActionParams?.mode !== 'verifyEmail' || !initialActionParams.oobCode) return;
    let cancelled = false;
    setVerifyEmailStatus('checking');
    applyActionCode(auth, initialActionParams.oobCode)
      .then(() => {
        if (cancelled) return;
        clearActionQueryParams();
        setVerifyEmailStatus('success');
      })
      .catch(() => {
        if (cancelled) return;
        clearActionQueryParams();
        setVerifyEmailStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [initialActionParams, clearActionQueryParams]);

  React.useEffect(() => {
    if (!activeOobCode) return;
    let cancelled = false;
    setOobChecking(true);
    setOobError('');
    verifyPasswordResetCode(auth, activeOobCode)
      .then(verifiedEmail => {
        if (cancelled) return;
        setOobEmail(verifiedEmail);
        setEmail(verifiedEmail);
        setOobChecking(false);
      })
      .catch(() => {
        if (cancelled) return;
        setOobError(
          'Este link de redefinição expirou, já foi utilizado ou é inválido. Solicite um novo link abaixo.'
        );
        setOobChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeOobCode]);

  React.useEffect(() => {
    if (resetCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResetCooldownSec(prev => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resetCooldownSec]);

  const currentProfConfig = PROFESSIONAL_TYPES_CONFIG[selectedProfessionalType];

  const availableApproaches = React.useMemo(() => {
    if (selectedProfessionalType === 'pastor') {
      return currentProfConfig.defaultApproaches;
    }
    if (selectedProfessionalType === 'therapist') {
      return Array.from(new Set([...MAIN_APPROACH_OPTIONS, ...currentProfConfig.defaultApproaches]));
    }
    return MAIN_APPROACH_OPTIONS;
  }, [selectedProfessionalType, currentProfConfig]);

  React.useEffect(() => {
    setApproach(
      selectedProfessionalType === 'psychoanalyst'
        ? 'Psicanálise (Freudiana, Lacaniana, Winnicottiana, Kleiniana)'
        : selectedProfessionalType === 'psychologist'
        ? 'Terapia Cognitivo-Comportamental (TCC)'
        : currentProfConfig.defaultApproaches[0]
    );
    setHourlyRate(currentProfConfig.defaultRate.toFixed(2).replace('.', ','));
  }, [selectedProfessionalType, currentProfConfig]);

  const handleGoogleAuth = async () => {
    setErrorMessage('');
    setLoading(true);
    const resolvedRole: UserRole =
      accountCategory === 'patient' ? 'patient' : selectedProfessionalType;
    const res = await signInWithGoogle(resolvedRole);
    setLoading(false);
    if (res.success && res.user) {
      onLoginSuccess(res.user);
    } else {
      setErrorMessage(res.error || 'Não foi possível concluir a autenticação com Google.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setResetSuccessMsg('');
    setLoading(true);

    if (mode === 'confirm_reset') {
      if (!activeOobCode) {
        setErrorMessage('Código de redefinição ausente. Solicite um novo link.');
        setLoading(false);
        return;
      }
      if (newPassword.length < 6) {
        setErrorMessage('A nova senha deve ter no mínimo 6 caracteres.');
        setLoading(false);
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setErrorMessage('As senhas digitadas não coincidem.');
        setLoading(false);
        return;
      }
      try {
        await confirmPasswordReset(auth, activeOobCode, newPassword);
        clearActionQueryParams();
        setActiveOobCode(null);
        setNewPassword('');
        setConfirmNewPassword('');
        setPassword('');
        setMode('login');
        setResetSuccessMsg('Senha redefinida com sucesso! Agora você já pode entrar com sua nova senha.');
      } catch {
        setErrorMessage(
          'Não foi possível concluir a redefinição. O link pode ter expirado — solicite um novo e-mail de recuperação.'
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'reset') {
      if (resetCooldownSec > 0) {
        setLoading(false);
        return;
      }
      const res = await sendPasswordReset(email);
      setLoading(false);
      if (res.success) {
        setResetCooldownSec(30);
        setResetSuccessMsg(
          'Solicitação processada! Se houver uma conta com login por e-mail e senha para este endereço, enviamos o link de redefinição.'
        );
      } else {
        setErrorMessage(res.error || 'Não foi possível enviar o e-mail de redefinição.');
      }
      return;
    }

    if (mode === 'login') {
      const res = await login(email, password);
      setLoading(false);
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        setErrorMessage(res.error || 'E-mail ou senha inválidos.');
      }
      return;
    }

    if (mode === 'register') {
      if (accountCategory === 'patient' && !platformConfig.allowPatientRegistration) {
        setErrorMessage('Novos cadastros de pacientes estão temporariamente pausados pela administração.');
        setLoading(false);
        return;
      }
      if (accountCategory === 'professional' && !platformConfig.allowProfessionalRegistration) {
        setErrorMessage('Novos cadastros de profissionais estão temporariamente pausados pela administração.');
        setLoading(false);
        return;
      }
    }

    if (!name.trim()) {
      setErrorMessage('Por favor, informe seu nome completo.');
      setLoading(false);
      return;
    }

    if (password.length < 6) {
      setErrorMessage('A senha deve ter no mínimo 6 caracteres.');
      setLoading(false);
      return;
    }

    if (accountCategory === 'patient') {
      const res = await register({
        name: name.trim(),
        email: email.trim(),
        password,
        role: 'patient',
        phone: phone.trim(),
      });
      setLoading(false);
      if (res.success && res.user) {
        onPatientRegistered?.();
        onLoginSuccess(res.user);
      } else {
        setErrorMessage(res.error || 'Erro ao concluir cadastro.');
      }
      return;
    }

    if (selectedProfessionalType === 'psychologist' && !registrationNumber.trim()) {
      setErrorMessage('Informe seu registro CRP para atuação como psicólogo(a).');
      setLoading(false);
      return;
    }

    const parsedRate = Number(hourlyRate.replace(',', '.'));
    const finalHourlyRate = Number.isFinite(parsedRate) && parsedRate >= 0
      ? Math.round(parsedRate * 100) / 100
      : currentProfConfig.defaultRate;

    const careCategory = selectedProfessionalType === 'pastor' ? 'biblical' : 'therapy';
    const finalCrp =
      selectedProfessionalType === 'psychologist' ? registrationNumber.trim() : undefined;

    const res = await register({
      name: name.trim(),
      email: email.trim(),
      password,
      role: selectedProfessionalType,
      professionalType: selectedProfessionalType,
      careCategory,
      phone: phone.trim(),
      crp: finalCrp,
      registrationNumber: registrationNumber.trim() || undefined,
      ministryOrChurch: selectedProfessionalType === 'pastor' ? ministryOrChurch.trim() : undefined,
      approaches: [approach],
      clinicalTags: ['Ansiedade', 'Relacionamentos'],
      formations: [SUGGESTED_FORMATIONS_BY_TYPE[selectedProfessionalType]?.[0] || 'Graduação'],
      specializations: [
        SUGGESTED_SPECIALIZATIONS_BY_TYPE[selectedProfessionalType]?.[0] || 'Atendimento Clínico',
      ],
      isAcceptingNewPatients: true,
      hourlyRate: finalHourlyRate,
      sessionDuration: 50,
      defaultMeetingType: 'native',
    });

    setLoading(false);
    if (res.success && res.user) {
      onLoginSuccess(res.user);
    } else {
      setErrorMessage(res.error || 'Erro ao realizar cadastro.');
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="mb-5">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-400 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>
            {redirectContext?.professionalName
              ? `Voltar para o perfil de ${redirectContext.professionalName}`
              : 'Voltar para a página anterior'}
          </span>
        </button>
      </div>

      {/* Contextual Return Banner */}
      {redirectContext && (
        <div className="mb-5 p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/80 flex items-start gap-3.5">
          {redirectContext.professionalAvatar ? (
            <MediaImage
              src={redirectContext.professionalAvatar}
              alt={redirectContext.professionalName || 'Profissional'}
              referrerPolicy="no-referrer"
              className="w-14 h-16 rounded-xl object-cover object-top border border-sky-200 dark:border-sky-800 shrink-0 shadow-2xs"
            />
          ) : (
            <div className="w-14 h-16 rounded-xl bg-sky-700 text-white font-['Lora',Georgia,serif] font-bold text-lg flex items-center justify-center shrink-0">
              {redirectContext.professionalName?.charAt(0) || 'P'}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-bold text-sky-950 dark:text-sky-100">
              {redirectContext.action === 'testimonial'
                ? `Acesse sua conta para enviar um depoimento para ${redirectContext.professionalName || 'este especialista'}`
                : `Acesse sua conta para concluir seu agendamento com ${redirectContext.professionalName || 'este especialista'}`}
            </p>
            <p className="text-[11px] text-sky-800 dark:text-sky-300 leading-relaxed">
              Após fazer login ou criar sua conta, você será redirecionado automaticamente de volta para o perfil anterior.
            </p>
            {redirectContext.date && (
              <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-semibold text-sky-900 dark:text-sky-200 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                  {formatDateBR(redirectContext.date)}
                </span>
                {redirectContext.time && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                    {redirectContext.time}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" showText={false} animated={false} />
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                {mode === 'confirm_reset'
                  ? 'Definir Nova Senha'
                  : mode === 'reset'
                  ? 'Recuperar Senha'
                  : mode === 'login'
                  ? 'Entrar na sua Conta'
                  : 'Criar Nova Conta'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {mode === 'confirm_reset'
                  ? 'Escolha uma nova senha segura para acessar sua conta'
                  : mode === 'reset'
                  ? 'Receba um link de redefinição no e-mail cadastrado'
                  : mode === 'login'
                  ? 'Autenticação segura para agendar sessões e acompanhar seu cuidado'
                  : 'Preencha seus dados para acessar imediatamente'}
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {mode !== 'confirm_reset' && (
            <div className="grid grid-cols-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMessage('');
                  setResetSuccessMsg('');
                }}
                className={`py-2 rounded-lg transition-all cursor-pointer ${
                  mode === 'login' || mode === 'reset'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Já tenho conta
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMessage('');
                  setResetSuccessMsg('');
                }}
                className={`py-2 rounded-lg transition-all cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Criar conta rápida
              </button>
            </div>
          )}

          {mode !== 'reset' && mode !== 'confirm_reset' && (
            <>
              {/* Google Auth */}
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleAuth}
                className="w-full flex items-center justify-center gap-3 py-2.5 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-xl shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span>
                  {mode === 'login' ? 'Continuar com o Google' : 'Cadastrar com o Google'}
                </span>
              </button>

              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase tracking-wider text-slate-400">
                  <span className="bg-white dark:bg-slate-900 px-2.5">
                    {mode === 'login' ? 'ou entre com e-mail e senha' : 'ou preencha seus dados'}
                  </span>
                </div>
              </div>
            </>
          )}

          {mode === 'confirm_reset' ? (
            <div className="space-y-4">
              {oobChecking ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 text-center">
                  Validando link de redefinição de senha...
                </div>
              ) : oobError ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-2 p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{oobError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearActionQueryParams();
                      setActiveOobCode(null);
                      setOobError('');
                      setMode('reset');
                    }}
                    className="w-full py-2.5 text-xs font-bold text-white bg-sky-700 hover:bg-sky-800 rounded-xl transition-colors cursor-pointer"
                  >
                    Solicitar novo link de redefinição
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {errorMessage && (
                    <div className="flex items-start gap-2 p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  {oobEmail && (
                    <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs text-sky-900 dark:text-sky-100 flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                      <span>
                        Redefinindo senha da conta <span className="font-semibold">{oobEmail}</span>
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Nova senha
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={e => setNewPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className="w-full pl-9 pr-10 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(v => !v)}
                        className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                        aria-label={showNewPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Confirmar nova senha
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmNewPassword}
                        onChange={e => setConfirmNewPassword(e.target.value)}
                        placeholder="Repita a nova senha"
                        className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 text-sm font-bold text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-50 rounded-xl shadow-sm transition-colors cursor-pointer"
                  >
                    {loading ? 'Salvando nova senha...' : 'Salvar Nova Senha'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      clearActionQueryParams();
                      setActiveOobCode(null);
                      setErrorMessage('');
                      setMode('login');
                    }}
                    className="w-full py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-700 cursor-pointer"
                  >
                    Voltar para o login
                  </button>
                </form>
              )}
            </div>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {verifyEmailStatus === 'checking' && (
              <div className="p-3.5 text-xs text-sky-900 dark:text-sky-100 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-xl">
                Validando seu endereço de e-mail...
              </div>
            )}

            {verifyEmailStatus === 'success' && (
              <div className="flex items-start gap-2 p-3.5 text-xs text-emerald-900 dark:text-emerald-100 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <span className="font-medium">
                  Conta validada com sucesso! Agora você já pode entrar com seu e-mail e senha.
                </span>
              </div>
            )}

            {verifyEmailStatus === 'error' && (
              <div className="flex items-start gap-2 p-3.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <span>
                  Este link de validação expirou ou já foi utilizado. Entre na sua conta para solicitar um novo e-mail de verificação.
                </span>
              </div>
            )}

            {errorMessage && (
              <div className="flex items-start gap-2 p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {resetSuccessMsg && (
              <div className="p-3.5 text-xs text-emerald-900 dark:text-emerald-100 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl space-y-2">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="font-medium">{resetSuccessMsg}</span>
                </div>
                {mode === 'reset' && (
                  <ul className="pl-6 list-disc space-y-1 text-[11px] text-emerald-800/90 dark:text-emerald-200/90 leading-relaxed">
                    <li>
                      Verifique as pastas <strong>Spam</strong>, <strong>Lixo Eletrônico</strong> ou <strong>Promoções</strong> (procure por mensagens da{' '}
                      <strong>PsiConnect</strong>).
                    </li>
                    <li>
                      Se você criou sua conta clicando em <strong>Continuar com o Google</strong>, não há senha cadastrada para redefinir — basta entrar com o Google abaixo.
                    </li>
                  </ul>
                )}
              </div>
            )}

            {mode === 'reset' && !resetSuccessMsg && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
                <p>
                  Informe o e-mail cadastrado com <strong>e-mail e senha</strong> para receber o link de redefinição.
                </p>
                <p className="text-slate-500 dark:text-slate-400">
                  Contas criadas via <strong>Google</strong> não usam senha separada e devem acessar diretamente pelo botão do Google.
                </p>
              </div>
            )}

            {mode === 'register' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAccountCategory('patient')}
                    className={`py-2.5 px-3 text-xs rounded-xl border text-left transition-all cursor-pointer ${
                      accountCategory === 'patient'
                        ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-950 dark:text-sky-100 ring-1 ring-sky-600 font-semibold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span className="block font-bold">Sou Paciente</span>
                    <span className="text-[10px] opacity-80">Agendar consultas e sessões</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccountCategory('professional')}
                    className={`py-2.5 px-3 text-xs rounded-xl border text-left transition-all cursor-pointer ${
                      accountCategory === 'professional'
                        ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-950 dark:text-sky-100 ring-1 ring-sky-600 font-semibold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span className="block font-bold">Sou Profissional</span>
                    <span className="text-[10px] opacity-80">Psicólogo, Terapeuta ou Pastor</span>
                  </button>
                </div>

                {accountCategory === 'professional' && (
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'psychologist' as const, label: 'Psicólogo(a)', icon: Brain },
                      { id: 'therapist' as const, label: 'Terapeuta', icon: Leaf },
                      { id: 'psychoanalyst' as const, label: 'Psicanalista', icon: Compass },
                      { id: 'pastor' as const, label: 'Pastor(a)', icon: BookOpen },
                    ].map(item => {
                      const IconComp = item.icon;
                      const active = selectedProfessionalType === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedProfessionalType(item.id)}
                          className={`p-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
                            active
                              ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <IconComp className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nome Completo
                  </label>
                  <div className="relative">
                    <UserIcon className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="Seu nome completo"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                E-mail
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="seu.email@exemplo.com"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Senha
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setErrorMessage('');
                        setResetSuccessMsg('');
                      }}
                      className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      Esqueci minha senha
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={mode === 'register' ? 6 : undefined}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                  />
                </div>
              </div>
            )}

            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Telefone / WhatsApp
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={phone}
                      onChange={e => setPhone(maskPhone(e.target.value))}
                      placeholder="(11) 98765-4321"
                      maxLength={15}
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600 font-mono"
                    />
                  </div>
                </div>

                {accountCategory === 'professional' && (
                  <div className="space-y-3 pt-1">
                    {selectedProfessionalType === 'psychologist' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          CRP <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <FileCheck className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                          <input
                            type="text"
                            required
                            value={registrationNumber}
                            onChange={e => setRegistrationNumber(e.target.value)}
                            placeholder="Ex: CRP 06/138420"
                            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    )}

                    {selectedProfessionalType === 'pastor' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Igreja ou Ministério
                        </label>
                        <div className="relative">
                          <Building2 className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                          <input
                            type="text"
                            value={ministryOrChurch}
                            onChange={e => setMinistryOrChurch(e.target.value)}
                            placeholder="Ex: Igreja Batista Esperança"
                            className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Abordagem Principal
                        </label>
                        <select
                          value={approach}
                          onChange={e => setApproach(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        >
                          {availableApproaches.map(ap => (
                            <option key={ap} value={ap}>
                              {ap}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          Honorário (R$)
                        </label>
                        <div className="relative">
                          <DollarSign className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-slate-400" />
                          <input
                            type="text"
                            inputMode="decimal"
                            value={hourlyRate}
                            onChange={e => setHourlyRate(e.target.value)}
                            className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={loading || (mode === 'reset' && resetCooldownSec > 0)}
              className="w-full py-3 text-sm font-bold text-white bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-50 rounded-xl shadow-sm transition-colors cursor-pointer"
            >
              {loading
                ? 'Processando...'
                : mode === 'reset'
                ? resetCooldownSec > 0
                  ? `Aguarde ${resetCooldownSec}s para reenviar`
                  : resetSuccessMsg
                  ? 'Reenviar Link de Redefinição'
                  : 'Enviar Link de Redefinição'
                : mode === 'login'
                ? redirectContext
                  ? 'Entrar e Continuar'
                  : 'Entrar no PsiConnect'
                : redirectContext
                ? 'Criar Conta e Continuar'
                : 'Concluir Cadastro'}
            </button>

            {mode === 'reset' && (
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleAuth}
                  className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-xl transition-colors cursor-pointer"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>Minha conta é Google — Entrar com o Google</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMessage('');
                    setResetSuccessMsg('');
                  }}
                  className="w-full py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-sky-700 cursor-pointer"
                >
                  Voltar para o login
                </button>
              </div>
            )}
          </form>
          )}

          <div className="pt-2 flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Acesso protegido sob sigilo ético e conformidade com a LGPD</span>
          </div>
        </div>
      </div>
    </div>
  );
};
