import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { Resend } from 'resend';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import {
  buildForgotPasswordEmail,
  buildVerifyAccountEmail,
  type EmailTemplateType,
} from './server/emailTemplates.ts';

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): { projectId?: string; firestoreDatabaseId?: string } {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return {};
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    const projectId =
      parsed.projectId && parsed.projectId !== 'remixed-project-id'
        ? parsed.projectId
        : undefined;
    const firestoreDatabaseId =
      parsed.firestoreDatabaseId &&
      parsed.firestoreDatabaseId !== '(default)' &&
      parsed.firestoreDatabaseId !== 'remixed-firestore-database-id'
        ? parsed.firestoreDatabaseId
        : undefined;
    return { projectId, firestoreDatabaseId };
  } catch {
    // Ignore missing or unreadable config during early setup
  }
  return {};
}

const { projectId: firebaseProjectId, firestoreDatabaseId } = loadFirebaseAppletConfig();
if (firebaseProjectId && !process.env.GOOGLE_CLOUD_QUOTA_PROJECT) {
  process.env.GOOGLE_CLOUD_QUOTA_PROJECT = firebaseProjectId;
}
const firebaseAdminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;
const firebaseAdminDb = firebaseAdminApp
  ? firestoreDatabaseId
    ? getFirestore(firebaseAdminApp, firestoreDatabaseId)
    : getFirestore(firebaseAdminApp)
  : null;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_IP = 20;
const MAX_REQUESTS_PER_EMAIL = 5;

const ipRateMap = new Map<string, number[]>();
const emailRateMap = new Map<string, number[]>();

function isRateLimited(
  store: Map<string, number[]>,
  key: string,
  limit: number
): boolean {
  const now = Date.now();
  const recent = (store.get(key) || []).filter(ts => now - ts < RATE_WINDOW_MS);
  if (recent.length >= limit) {
    store.set(key, recent);
    return true;
  }
  recent.push(now);
  store.set(key, recent);
  return false;
}

function getRequestOrigin(req: express.Request): string {
  const configuredAppUrl = process.env.APP_URL?.trim();
  if (configuredAppUrl) {
    try {
      const parsed = new URL(configuredAppUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // Fallback to request headers
    }
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string'
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'http';
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function buildInAppActionLink(
  firebaseLink: string,
  mode: 'resetPassword' | 'verifyEmail',
  origin: string
): string {
  try {
    const parsed = new URL(firebaseLink);
    const oobCode = parsed.searchParams.get('oobCode');
    if (oobCode) {
      return `${origin}/login?mode=${mode}&oobCode=${encodeURIComponent(oobCode)}`;
    }
  } catch {
    // Fallback to raw Firebase link if URL parsing fails
  }
  return firebaseLink;
}

function getFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    return String((err as { code?: unknown }).code || '');
  }
  return '';
}

function isFirebasePermissionError(err: unknown): boolean {
  const code = getFirebaseErrorCode(err).toLowerCase();
  const message = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code.includes('insufficient-permission') ||
    code.includes('permission-denied') ||
    message.includes('permission_denied') ||
    message.includes('insufficient permission') ||
    message.includes('caller does not have permission') ||
    message.includes('iam') ||
    message.includes('serviceusage') ||
    message.includes('identitytoolkit.googleapis.com') ||
    message.includes('forbidden')
  );
}

async function generateFirebaseResetLink(
  adminAuth: ReturnType<typeof getAuth>,
  email: string,
  origin: string
): Promise<string> {
  try {
    return await adminAuth.generatePasswordResetLink(email, {
      url: `${origin}/login`,
      handleCodeInApp: false,
    });
  } catch (err) {
    const code = getFirebaseErrorCode(err);
    if (
      code === 'auth/unauthorized-continue-uri' ||
      code === 'auth/invalid-continue-uri' ||
      code === 'auth/missing-continue-uri'
    ) {
      return await adminAuth.generatePasswordResetLink(email);
    }
    throw err;
  }
}

async function generateFirebaseVerifyLink(
  adminAuth: ReturnType<typeof getAuth>,
  email: string,
  origin: string
): Promise<string> {
  try {
    return await adminAuth.generateEmailVerificationLink(email, {
      url: `${origin}/login`,
      handleCodeInApp: false,
    });
  } catch (err) {
    const code = getFirebaseErrorCode(err);
    if (
      code === 'auth/unauthorized-continue-uri' ||
      code === 'auth/invalid-continue-uri' ||
      code === 'auth/missing-continue-uri'
    ) {
      return await adminAuth.generateEmailVerificationLink(email);
    }
    throw err;
  }
}

interface SendEmailPayload {
  type?: EmailTemplateType;
  to?: string;
  recipientName?: string;
  verificationCode?: string;
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
      firebaseAdminConfigured: Boolean(firebaseAdminApp),
    });
  });

  app.post('/api/send-email', async (req, res) => {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'RESEND_NOT_CONFIGURED',
        error:
          'Serviço de e-mail ainda não configurado no servidor (RESEND_API_KEY ausente).',
      });
      return;
    }

    if (!firebaseAdminApp) {
      res.status(503).json({
        ok: false,
        error: 'Configuração do projeto Firebase ausente no servidor.',
      });
      return;
    }

    const body = (req.body || {}) as SendEmailPayload;
    const type = body.type;
    if (type !== 'forgot-password' && type !== 'verify-account') {
      res.status(400).json({
        ok: false,
        error: 'Tipo de e-mail inválido. Use "forgot-password" ou "verify-account".',
      });
      return;
    }

    const rawTo = typeof body.to === 'string' ? body.to.trim().toLowerCase() : '';
    if (!rawTo || rawTo.length > 150 || !EMAIL_REGEX.test(rawTo)) {
      res.status(400).json({
        ok: false,
        error: 'Informe um endereço de e-mail válido.',
      });
      return;
    }

    const adminAuth = getAuth(firebaseAdminApp);
    let verifiedTokenName: string | undefined;

    // For account verification emails, require a valid Firebase ID token belonging to the recipient
    if (type === 'verify-account') {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({
          ok: false,
          error: 'Autenticação necessária para enviar e-mail de validação de conta.',
        });
        return;
      }
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        const tokenEmail = decoded.email?.trim().toLowerCase();
        if (!tokenEmail || tokenEmail !== rawTo) {
          res.status(403).json({
            ok: false,
            error: 'Você só pode enviar validação para o e-mail da sua própria conta.',
          });
          return;
        }
        if (decoded.email_verified === true) {
          res.json({
            ok: true,
            alreadyVerified: true,
            id: null,
          });
          return;
        }
        verifiedTokenName =
          typeof decoded.name === 'string' ? decoded.name.trim() : undefined;
      } catch {
        res.status(401).json({
          ok: false,
          error: 'Sessão inválida ou expirada. Faça login novamente.',
        });
        return;
      }
    }

    const clientIp = req.ip || 'unknown';
    if (
      isRateLimited(ipRateMap, clientIp, MAX_REQUESTS_PER_IP) ||
      isRateLimited(emailRateMap, `${type}:${rawTo}`, MAX_REQUESTS_PER_EMAIL)
    ) {
      res.status(429).json({
        ok: false,
        error: 'Muitas solicitações de e-mail em sequência. Aguarde alguns minutos.',
      });
      return;
    }

    let recipientName =
      typeof body.recipientName === 'string' && body.recipientName.trim()
        ? body.recipientName.trim().slice(0, 120)
        : verifiedTokenName?.slice(0, 120);

    const origin = getRequestOrigin(req);
    let actionUrl: string;

    try {
      if (type === 'forgot-password') {
        try {
          const userRecord = await adminAuth.getUserByEmail(rawTo);
          if (!recipientName && userRecord.displayName) {
            recipientName = userRecord.displayName.trim().slice(0, 120);
          }
          const firebaseResetLink = await generateFirebaseResetLink(
            adminAuth,
            rawTo,
            origin
          );
          actionUrl = buildInAppActionLink(firebaseResetLink, 'resetPassword', origin);
        } catch (authErr) {
          const code = getFirebaseErrorCode(authErr);
          if (code === 'auth/user-not-found') {
            // Return neutral success to avoid account enumeration
            res.json({ ok: true, id: null });
            return;
          }
          throw authErr;
        }
      } else {
        const firebaseVerifyLink = await generateFirebaseVerifyLink(
          adminAuth,
          rawTo,
          origin
        );
        actionUrl = buildInAppActionLink(firebaseVerifyLink, 'verifyEmail', origin);
      }
    } catch (authErr) {
      if (isFirebasePermissionError(authErr)) {
        res.status(503).json({
          ok: false,
          code: 'FIREBASE_ADMIN_PERMISSION_REQUIRED',
          error: `Permissão IAM (Firebase Authentication Admin e Service Usage Consumer) pendente na conta de serviço do projeto ${firebaseProjectId}.`,
        });
        return;
      }
      console.error(
        'Firebase Admin Auth link generation error:',
        authErr instanceof Error ? authErr.message : authErr
      );
      res.status(500).json({
        ok: false,
        error: 'Não foi possível gerar o link de autenticação no Firebase.',
      });
      return;
    }

    const verificationCode =
      typeof body.verificationCode === 'string'
        ? body.verificationCode.trim().slice(0, 16)
        : undefined;

    const rendered =
      type === 'forgot-password'
        ? buildForgotPasswordEmail({
            recipientName,
            accountEmail: rawTo,
            actionUrl,
          })
        : buildVerifyAccountEmail({
            recipientName,
            accountEmail: rawTo,
            actionUrl,
            verificationCode,
          });

    const fromEmail =
      process.env.RESEND_FROM_EMAIL?.trim() || 'PsiConnect <onboarding@resend.dev>';

    try {
      const resend = new Resend(apiKey);
      const { data, error } = await resend.emails.send({
        from: fromEmail,
        to: [rawTo],
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });

      if (error) {
        const msg = (error.message || '').toLowerCase();
        let friendlyError = error.message || 'Falha ao despachar e-mail pelo Resend.';
        if (msg.includes('domain is not verified')) {
          friendlyError =
            'O domínio configurado em RESEND_FROM_EMAIL não está verificado no Resend. Use um domínio próprio verificado em resend.com/domains ou deixe RESEND_FROM_EMAIL vazio para testar com onboarding@resend.dev.';
        } else if (msg.includes('only send testing emails to your own email')) {
          friendlyError =
            'No modo de teste do Resend (onboarding@resend.dev), só é possível enviar para o e-mail da própria conta Resend. Para enviar para outros destinatários, verifique um domínio próprio em resend.com/domains.';
        }
        res.status(502).json({
          ok: false,
          error: friendlyError,
        });
        return;
      }

      res.json({
        ok: true,
        id: data?.id || null,
      });
    } catch (err) {
      console.error('Resend send error:', err instanceof Error ? err.message : err);
      res.status(500).json({
        ok: false,
        error: 'Erro interno ao processar o envio do e-mail.',
      });
    }
  });

  app.post('/api/auth/complete-password-change', async (req, res) => {
    if (!firebaseAdminApp || !firebaseAdminDb) {
      res.status(503).json({
        ok: false,
        error: 'Configuração do projeto Firebase ausente no servidor.',
      });
      return;
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({
        ok: false,
        error: 'Autenticação necessária para alterar a senha.',
      });
      return;
    }

    const body = (req.body || {}) as { newPassword?: unknown; confirmPassword?: unknown };
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'A nova senha deve ter entre 6 e 128 caracteres.',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      res.status(400).json({
        ok: false,
        error: 'As senhas digitadas não coincidem.',
      });
      return;
    }

    const adminAuth = getAuth(firebaseAdminApp);
    let uid: string;
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      uid = decoded.uid;
    } catch {
      res.status(401).json({
        ok: false,
        error: 'Sessão inválida ou expirada. Faça login novamente.',
      });
      return;
    }

    try {
      const userRef = firebaseAdminDb.collection('users').doc(uid);
      let userSnap;
      try {
        userSnap = await userRef.get();
      } catch (dbErr) {
        if (isFirebasePermissionError(dbErr)) {
          res.status(503).json({
            ok: false,
            code: 'FIREBASE_ADMIN_PERMISSION_REQUIRED',
            error: `Permissão IAM "Usuário do Cloud Datastore" (roles/datastore.user) pendente na conta de serviço de execução no projeto ${firebaseProjectId}.`,
          });
          return;
        }
        throw dbErr;
      }

      if (!userSnap.exists) {
        res.status(404).json({
          ok: false,
          error: 'Cadastro do usuário não encontrado.',
        });
        return;
      }

      const userData = userSnap.data() as { mustChangePassword?: unknown } | undefined;
      if (userData?.mustChangePassword !== true) {
        res.status(403).json({
          ok: false,
          error: 'Não há solicitação ativa de alteração obrigatória de senha para esta conta.',
        });
        return;
      }

      try {
        await adminAuth.updateUser(uid, { password: newPassword });
      } catch (authErr) {
        if (isFirebasePermissionError(authErr)) {
          res.status(503).json({
            ok: false,
            code: 'FIREBASE_ADMIN_PERMISSION_REQUIRED',
            error: `Permissão IAM "Administrador do Firebase Authentication" (roles/firebaseauth.admin) pendente na conta de serviço de execução no projeto ${firebaseProjectId}.`,
          });
          return;
        }
        throw authErr;
      }

      try {
        await userRef.update({
          mustChangePassword: false,
          passwordChangeRequestedAt: FieldValue.delete(),
          passwordChangeRequestedBy: FieldValue.delete(),
        });
      } catch (dbUpdateErr) {
        if (isFirebasePermissionError(dbUpdateErr)) {
          res.status(503).json({
            ok: false,
            code: 'FIREBASE_ADMIN_PERMISSION_REQUIRED',
            error: `Permissão IAM "Usuário do Cloud Datastore" (roles/datastore.user) pendente na conta de serviço de execução no projeto ${firebaseProjectId}.`,
          });
          return;
        }
        throw dbUpdateErr;
      }

      res.json({ ok: true });
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/weak-password') {
        res.status(400).json({
          ok: false,
          error: 'A senha escolhida é muito fraca. Utilize uma senha mais segura.',
        });
        return;
      }
      if (code === 'auth/user-not-found') {
        res.status(404).json({
          ok: false,
          error: 'Conta de autenticação não encontrada.',
        });
        return;
      }
      console.error(
        'Complete password change error:',
        err instanceof Error ? err.message : err
      );
      res.status(500).json({
        ok: false,
        error: 'Não foi possível concluir a alteração de senha.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    app.get('/api/email-preview', (req, res) => {
      const templateType =
        req.query.type === 'verify-account' ? 'verify-account' : 'forgot-password';
      const origin = getRequestOrigin(req);
      const sample =
        templateType === 'verify-account'
          ? buildVerifyAccountEmail({
              recipientName: 'Ana Clara',
              accountEmail: 'exemplo@psiconnect.com.br',
              actionUrl: `${origin}/login?mode=verifyEmail`,
              verificationCode: '482910',
            })
          : buildForgotPasswordEmail({
              recipientName: 'Ana Clara',
              accountEmail: 'exemplo@psiconnect.com.br',
              actionUrl: `${origin}/login?mode=resetPassword`,
            });

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(sample.html);
    });
  }

  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'Endpoint de API não encontrado.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
