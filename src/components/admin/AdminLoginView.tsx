import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Mail,
  AlertCircle,
  ArrowLeft,
  LogOut,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BrandLogo } from '../BrandLogo';
import { ThemeToggle } from '../ThemeToggle';

interface AdminLoginViewProps {
  onExitToProduction: () => void;
}

export const AdminLoginView: React.FC<AdminLoginViewProps> = ({ onExitToProduction }) => {
  const { user, isAdmin, login, signInWithGoogle, sendPasswordReset, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resetMsg, setResetMsg] = useState('');
  const [resetCooldownSec, setResetCooldownSec] = useState(0);

  React.useEffect(() => {
    if (resetCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResetCooldownSec(prev => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resetCooldownSec]);

  // Logged into a non-admin production account (patient or professional) while accessing /admin
  if (user && !isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" showText={true} subtitle={false} animated={false} />
            <span className="text-xs font-medium text-slate-400 dark:text-slate-500">·</span>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              Administração
            </span>
          </div>
          <ThemeToggle />
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-6">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h1 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                  Acesso Restrito ao Ambiente Administrativo
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  A conta autenticada no momento (<span className="font-semibold text-slate-900 dark:text-slate-200">{user.email}</span>) pertence ao ambiente de produção e não possui credenciais de administrador.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              O ambiente <span className="font-mono font-semibold">/admin</span> é totalmente isolado dos painéis de pacientes e profissionais. Para acessar, encerre a sessão atual e autentique-se com uma conta administrativa autorizada.
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={onExitToProduction}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Voltar ao meu painel</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  setErrorMsg('');
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold text-white dark:text-slate-900 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Trocar de conta</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setResetMsg('');
    setLoading(true);

    if (mode === 'reset') {
      if (resetCooldownSec > 0) {
        setLoading(false);
        return;
      }
      const res = await sendPasswordReset(email);
      setLoading(false);
      if (res.success) {
        setResetCooldownSec(30);
        setResetMsg(
          'Solicitação processada! Se existir uma conta administrativa com login por e-mail e senha para este endereço, o link foi enviado. Verifique Spam / Lixo Eletrônico ou utilize o login via Google caso sua conta admin seja vinculada ao Google.'
        );
      } else {
        setErrorMsg(res.error || 'Não foi possível enviar o e-mail de redefinição.');
      }
      return;
    }

    const res = await login(email, password);
    setLoading(false);
    if (!res.success) {
      setErrorMsg(res.error || 'Credenciais inválidas.');
      return;
    }

    if (!res.user || (!res.user.isAdmin && res.user.role !== 'admin')) {
      await logout();
      setErrorMsg('Esta conta não possui autorização administrativa para acessar o ambiente /admin.');
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setResetMsg('');
    setLoading(true);
    const res = await signInWithGoogle('admin');
    setLoading(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Falha ao autenticar com o Google.');
      return;
    }

    if (!res.user || (!res.user.isAdmin && res.user.role !== 'admin')) {
      await logout();
      setErrorMsg('A conta Google selecionada não está autorizada no registro administrativo.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" showText={true} subtitle={false} animated={false} />
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Console Administrativo
          </span>
        </div>

        <div className="flex items-center gap-3">
          <ThemeToggle />
          <button
            type="button"
            onClick={onExitToProduction}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar ao site público</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-sky-700 dark:text-sky-400">
                <ShieldCheck className="w-4 h-4" />
                <span>AMBIENTE ISOLADO · ADMINISTRAÇÃO</span>
              </div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {mode === 'login' ? 'Acesso Administrativo PsiConnect' : 'Recuperar Senha Administrativa'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Área exclusiva para gestão da plataforma, homologação profissional, auditoria e configurações globais.
              </p>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {resetMsg && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 space-y-2">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{resetMsg}</span>
                </div>
                <p className="text-[11px] text-emerald-900/80 dark:text-emerald-300/90 pl-6 leading-relaxed">
                  Dica: procure por mensagens de <span className="font-mono">noreply@gen-lang-client-0089165944.firebaseapp.com</span> caso não apareça na caixa principal.
                </p>
              </div>
            )}

            {mode === 'login' && (
              <>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleLogin}
                  className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors disabled:opacity-50 cursor-pointer"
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
                  <span>Entrar com Conta Google Autorizada</span>
                </button>

                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                  </div>
                  <div className="relative flex justify-center text-[11px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    <span className="bg-white dark:bg-slate-900 px-2.5">ou credenciais diretas</span>
                  </div>
                </div>
              </>
            )}

            <form onSubmit={handleEmailLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  E-mail Administrativo
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="admin@psiconnect..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                  />
                </div>
              </div>

              {mode === 'login' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Senha
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setErrorMsg('');
                        setResetMsg('');
                      }}
                      className="text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      Redefinir senha
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || (mode === 'reset' && resetCooldownSec > 0)}
                className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-xs font-semibold text-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loading
                  ? 'Validando acesso...'
                  : mode === 'login'
                  ? 'Acessar Console Administrativo'
                  : resetCooldownSec > 0
                  ? `Aguarde ${resetCooldownSec}s para reenviar`
                  : resetMsg
                  ? 'Reenviar Link de Redefinição'
                  : 'Enviar Link de Redefinição'}
              </button>

              {mode === 'reset' && (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGoogleLogin}
                    className="w-full py-2 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    Entrar com Conta Google Autorizada
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorMsg('');
                      setResetMsg('');
                    }}
                    className="w-full py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Voltar para autenticação
                  </button>
                </div>
              )}
            </form>
          </div>

          <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
            Contas de administrador operam exclusivamente neste portal e não são vinculadas a perfis clínicos ou de pacientes.
          </p>
        </div>
      </main>
    </div>
  );
};
