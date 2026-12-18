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
  apiKey?: string;
}

function loadFirebaseAppletConfig(): {
  projectId?: string;
  firestoreDatabaseId?: string;
  apiKey?: string;
} {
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
    const apiKey = parsed.apiKey ? String(parsed.apiKey).trim() : undefined;
    return { projectId, firestoreDatabaseId, apiKey };
  } catch {
    // Ignore missing or unreadable config during early setup
  }
  return {};
}

const {
  projectId: firebaseProjectId,
  firestoreDatabaseId,
  apiKey: firebaseWebApiKey,
} = loadFirebaseAppletConfig();
if (firebaseProjectId) {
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
  if (!err || typeof err !== 'object') return '';
  const record = err as {
    code?: unknown;
    status?: unknown;
    errorInfo?: { code?: unknown };
    cause?: { code?: unknown };
  };
  if (record.code !== undefined && record.code !== null && String(record.code) !== '') {
    return String(record.code);
  }
  if (record.errorInfo?.code !== undefined && record.errorInfo.code !== null) {
    return String(record.errorInfo.code);
  }
  if (record.cause?.code !== undefined && record.cause.code !== null) {
    return String(record.cause.code);
  }
  if (record.status !== undefined && record.status !== null) {
    return String(record.status);
  }
  return '';
}

function getFirebaseErrorMessage(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err;
  if (typeof err !== 'object') return String(err);
  const record = err as {
    message?: unknown;
    errorInfo?: { message?: unknown };
    cause?: { message?: unknown };
  };
  return [
    typeof record.message === 'string' ? record.message : '',
    typeof record.errorInfo?.message === 'string' ? record.errorInfo.message : '',
    typeof record.cause?.message === 'string' ? record.cause.message : '',
  ]
    .filter(Boolean)
    .join(' | ');
}

function isFirebasePermissionError(err: unknown): boolean {
  const code = getFirebaseErrorCode(err).toLowerCase();
  const message = getFirebaseErrorMessage(err).toLowerCase();
  return (
    code === '7' ||
    code === '16' ||
    code === '401' ||
    code === '403' ||
    code.includes('insufficient-permission') ||
    code.includes('permission-denied') ||
    code.includes('permission_denied') ||
    code.includes('invalid-credential') ||
    code.includes('unauthenticated') ||
    message.includes('permission_denied') ||
    message.includes('permission-denied') ||
    message.includes('insufficient permission') ||
    message.includes('insufficient-permission') ||
    message.includes('caller does not have') ||
    message.includes('does not have required permission') ||
    message.includes('iam') ||
    message.includes('serviceusage') ||
    message.includes('identitytoolkit.googleapis.com') ||
    message.includes('firestore.googleapis.com') ||
    message.includes('has not been used in project') ||
    message.includes('failed to fetch a valid google oauth2 access token') ||
    message.includes('could not refresh access token') ||
    message.includes('could not load the default credentials') ||
    message.includes('unauthenticated') ||
    message.includes('unauthorized') ||
    message.includes('forbidden') ||
    message.includes('403')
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

  app.get('/api/media/:mediaId', async (req, res) => {
    const mediaId = String(req.params.mediaId || '').trim();
    if (!mediaId || mediaId.length > 128 || !/^[a-zA-Z0-9_.-]+$/.test(mediaId)) {
      res.status(400).json({ ok: false, error: 'Identificador de mídia inválido.' });
      return;
    }

    if (!firebaseProjectId) {
      res.status(503).json({ ok: false, error: 'Projeto Firebase não configurado.' });
      return;
    }

    const dbPath = firestoreDatabaseId || '(default)';
    const keyQuery = firebaseWebApiKey
      ? `?key=${encodeURIComponent(firebaseWebApiKey)}`
      : '';
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseProjectId
    )}/databases/${encodeURIComponent(dbPath)}/documents/media/${encodeURIComponent(
      mediaId
    )}${keyQuery}`;

    try {
      const upstream = await fetch(firestoreUrl);
      if (upstream.status === 404) {
        res.status(404).json({ ok: false, error: 'Imagem não encontrada.' });
        return;
      }
      if (!upstream.ok) {
        res.status(502).json({ ok: false, error: 'Falha ao carregar imagem.' });
        return;
      }

      const docJson = (await upstream.json()) as {
        fields?: {
          contentType?: { stringValue?: string };
          data?: { stringValue?: string };
        };
      };

      const contentType = docJson.fields?.contentType?.stringValue || '';
      const base64Data = docJson.fields?.data?.stringValue || '';

      if (
        !['image/jpeg', 'image/png', 'image/webp'].includes(contentType) ||
        !base64Data
      ) {
        res.status(404).json({ ok: false, error: 'Conteúdo de imagem inválido.' });
        return;
      }

      const buffer = Buffer.from(base64Data, 'base64');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch {
      res.status(502).json({ ok: false, error: 'Erro ao recuperar mídia.' });
    }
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
    let stage = 'verify-token';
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
      stage = 'db-read-user';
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

      stage = 'auth-update-password';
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

      stage = 'db-clear-flag';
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
      if (isFirebasePermissionError(err)) {
        res.status(503).json({
          ok: false,
          code: 'FIREBASE_ADMIN_PERMISSION_REQUIRED',
          error: `Permissão IAM pendente na conta de serviço de execução no projeto ${firebaseProjectId}. Verifique os papéis "Usuário do Cloud Datastore", "Administrador do Firebase Authentication" e "Consumidor do Service Usage".`,
        });
        return;
      }
      console.error(
        'Complete password change error:',
        stage,
        code,
        getFirebaseErrorMessage(err)
      );
      const safeHint =
        code && /^[a-zA-Z0-9/_.-]{1,64}$/.test(code) ? `${code} @ ${stage}` : stage;
      res.status(500).json({
        ok: false,
        error: `Não foi possível concluir a alteração de senha (${safeHint}).`,
      });
    }
  });

  app.post('/api/admin/set-temporary-password', async (req, res) => {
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
        error: 'Autenticação administrativa necessária.',
      });
      return;
    }

    const body = (req.body || {}) as {
      targetUserId?: unknown;
      temporaryPassword?: unknown;
    };
    const targetUserId =
      typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
    const temporaryPassword =
      typeof body.temporaryPassword === 'string' ? body.temporaryPassword : '';

    if (
      !targetUserId ||
      targetUserId.length > 200 ||
      !/^[a-zA-Z0-9_.-]+$/.test(targetUserId)
    ) {
      res.status(400).json({
        ok: false,
        error: 'Identificador de usuário inválido.',
      });
      return;
    }

    if (temporaryPassword.length < 6 || temporaryPassword.length > 128) {
      res.status(400).json({
        ok: false,
        error: 'A senha temporária deve ter entre 6 e 128 caracteres.',
      });
      return;
    }

    const adminAuth = getAuth(firebaseAdminApp);
    let callerUid = '';
    let callerEmail = '';
    let callerEmailVerified = false;
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      callerUid = decoded.uid;
      callerEmail = typeof decoded.email === 'string' ? decoded.email.toLowerCase() : '';
      callerEmailVerified = decoded.email_verified === true;
    } catch {
      res.status(401).json({
        ok: false,
        error: 'Sessão inválida ou expirada. Faça login novamente.',
      });
      return;
    }

    const isBootstrapAdmin =
      callerEmailVerified && callerEmail === 'psiconnect.plataforma@gmail.com';
    if (!isBootstrapAdmin) {
      try {
        const callerAdminSnap = await firebaseAdminDb
          .collection('admins')
          .doc(callerUid)
          .get();
        if (!callerAdminSnap.exists) {
          res.status(403).json({
            ok: false,
            error: 'Acesso restrito a administradores autenticados.',
          });
          return;
        }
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
    }

    if (targetUserId === callerUid) {
      res.status(403).json({
        ok: false,
        error: 'Não é permitido definir senha temporária para sua própria conta administrativa.',
      });
      return;
    }

    let stage = 'db-read-target';
    try {
      let targetUserSnap;
      try {
        const targetAdminSnap = await firebaseAdminDb
          .collection('admins')
          .doc(targetUserId)
          .get();
        if (targetAdminSnap.exists) {
          res.status(403).json({
            ok: false,
            error: 'Contas administrativas não podem ser alteradas por esta ação.',
          });
          return;
        }
        targetUserSnap = await firebaseAdminDb.collection('users').doc(targetUserId).get();
      } catch (dbErr) {
        if (isFirebasePermissionError(dbErr)) {
          res.status(503).json({
            ok: false,
            code: 'FIREBASE_ADMIN_PERMISSION_REQUIRED',
            error: `Permissão IAM "Usuário do Cloud Datastore" (roles/datastore.user) pendente na conta de serviço de execução (em produção, o app publicado pode usar uma conta de serviço diferente da pré-visualização) no projeto ${firebaseProjectId}.`,
          });
          return;
        }
        throw dbErr;
      }

      if (!targetUserSnap.exists) {
        res.status(404).json({
          ok: false,
          error: 'Cadastro do usuário não encontrado no banco de dados.',
        });
        return;
      }

      const rawUserData = targetUserSnap.data() as Record<string, unknown> | undefined;
      const targetEmail =
        typeof rawUserData?.email === 'string' ? rawUserData.email.trim().toLowerCase() : '';
      const targetName =
        typeof rawUserData?.name === 'string' ? rawUserData.name.trim().slice(0, 120) : '';

      if (rawUserData?.isAdmin === true || rawUserData?.role === 'admin') {
        res.status(403).json({
          ok: false,
          error: 'Contas administrativas não podem ser alteradas por esta ação.',
        });
        return;
      }

      stage = 'auth-resolve-and-update';
      let resolvedAuthUid = targetUserId;
      try {
        let authUser = null;
        try {
          authUser = await adminAuth.getUser(targetUserId);
        } catch (getByIdErr) {
          if (getFirebaseErrorCode(getByIdErr) !== 'auth/user-not-found') {
            throw getByIdErr;
          }
          if (targetEmail && EMAIL_REGEX.test(targetEmail)) {
            try {
              authUser = await adminAuth.getUserByEmail(targetEmail);
            } catch (getByEmailErr) {
              if (getFirebaseErrorCode(getByEmailErr) !== 'auth/user-not-found') {
                throw getByEmailErr;
              }
            }
          }
        }

        if (authUser) {
          if (authUser.uid === callerUid) {
            res.status(403).json({
              ok: false,
              error: 'Não é permitido definir senha temporária para sua própria conta administrativa.',
            });
            return;
          }
          resolvedAuthUid = authUser.uid;
          await adminAuth.updateUser(authUser.uid, { password: temporaryPassword });
        } else if (targetEmail && EMAIL_REGEX.test(targetEmail)) {
          try {
            await adminAuth.createUser({
              uid: targetUserId,
              email: targetEmail,
              password: temporaryPassword,
              ...(targetName ? { displayName: targetName } : {}),
              emailVerified: rawUserData?.emailVerified === true,
            });
            resolvedAuthUid = targetUserId;
          } catch (createErr) {
            const createCode = getFirebaseErrorCode(createErr);
            if (createCode === 'auth/email-already-exists') {
              const existingByEmail = await adminAuth.getUserByEmail(targetEmail);
              if (existingByEmail.uid === callerUid) {
                res.status(403).json({
                  ok: false,
                  error: 'Não é permitido definir senha temporária para sua própria conta administrativa.',
                });
                return;
              }
              resolvedAuthUid = existingByEmail.uid;
              await adminAuth.updateUser(existingByEmail.uid, { password: temporaryPassword });
            } else if (createCode === 'auth/uid-already-exists') {
              const existingById = await adminAuth.getUser(targetUserId);
              resolvedAuthUid = existingById.uid;
              await adminAuth.updateUser(existingById.uid, { password: temporaryPassword });
            } else {
              throw createErr;
            }
          }
        } else {
          res.status(400).json({
            ok: false,
            error: 'O usuário não possui um e-mail válido cadastrado para criação de senha.',
          });
          return;
        }
      } catch (authErr) {
        if (isFirebasePermissionError(authErr)) {
          res.status(503).json({
            ok: false,
            code: 'FIREBASE_ADMIN_PERMISSION_REQUIRED',
            error: `Permissão IAM "Administrador do Firebase Authentication" (roles/firebaseauth.admin) pendente na conta de serviço de execução (em produção, o app publicado pode usar uma conta de serviço diferente da pré-visualização) no projeto ${firebaseProjectId}.`,
          });
          return;
        }
        throw authErr;
      }

      stage = 'db-set-flag';
      const now = new Date().toISOString().slice(0, 60);
      const requestedBy = callerUid.slice(0, 128);

      try {
        await firebaseAdminDb.collection('users').doc(targetUserId).update({
          mustChangePassword: true,
          passwordChangeRequestedAt: now,
          passwordChangeRequestedBy: requestedBy,
          passwordHash: FieldValue.delete(),
        });

        if (resolvedAuthUid !== targetUserId) {
          const authDocRef = firebaseAdminDb.collection('users').doc(resolvedAuthUid);
          const authDocSnap = await authDocRef.get();
          if (authDocSnap.exists) {
            await authDocRef.update({
              mustChangePassword: true,
              passwordChangeRequestedAt: now,
              passwordChangeRequestedBy: requestedBy,
              passwordHash: FieldValue.delete(),
            });
          } else if (rawUserData) {
            const migratedData = { ...rawUserData };
            delete migratedData.passwordHash;
            await authDocRef.set({
              ...migratedData,
              id: resolvedAuthUid,
              mustChangePassword: true,
              passwordChangeRequestedAt: now,
              passwordChangeRequestedBy: requestedBy,
            });
          }
        }
      } catch (dbUpdateErr) {
        if (isFirebasePermissionError(dbUpdateErr)) {
          res.status(503).json({
            ok: false,
            code: 'FIREBASE_ADMIN_PERMISSION_REQUIRED',
            error: `Permissão IAM "Usuário do Cloud Datastore" (roles/datastore.user) pendente na conta de serviço de execução (em produção, o app publicado pode usar uma conta de serviço diferente da pré-visualização) no projeto ${firebaseProjectId}.`,
          });
          return;
        }
        throw dbUpdateErr;
      }

      res.json({
        ok: true,
        mustChangePassword: true,
        passwordChangeRequestedAt: now,
        passwordChangeRequestedBy: requestedBy,
      });
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/weak-password' || code === 'auth/invalid-password') {
        res.status(400).json({
          ok: false,
          error: 'A senha temporária é muito fraca ou inválida. Utilize pelo menos 6 caracteres.',
        });
        return;
      }
      if (code === 'auth/invalid-email') {
        res.status(400).json({
          ok: false,
          error: 'O e-mail cadastrado para este usuário é inválido.',
        });
        return;
      }
      if (code === 'auth/operation-not-allowed') {
        res.status(400).json({
          ok: false,
          error: 'O provedor de login por E-mail e Senha não está ativado no Firebase Authentication deste projeto.',
        });
        return;
      }
      if (code === 'auth/too-many-requests') {
        res.status(429).json({
          ok: false,
          error: 'Muitas solicitações seguidas no Firebase Authentication. Aguarde alguns minutos e tente novamente.',
        });
        return;
      }
      if (code === 'auth/invalid-uid') {
        res.status(400).json({
          ok: false,
          error: 'O identificador deste usuário é incompatível com o Firebase Authentication.',
        });
        return;
      }
      if (isFirebasePermissionError(err)) {
        res.status(503).json({
          ok: false,
          code: 'FIREBASE_ADMIN_PERMISSION_REQUIRED',
          error: `Permissão IAM pendente na conta de serviço de execução em produção no projeto ${firebaseProjectId}. Verifique os papéis "Usuário do Cloud Datastore", "Administrador do Firebase Authentication" e "Consumidor do Service Usage".`,
        });
        return;
      }
      console.error(
        'Admin set temporary password error:',
        stage,
        code,
        getFirebaseErrorMessage(err)
      );
      const safeHint =
        code && /^[a-zA-Z0-9/_.-]{1,64}$/.test(code) ? `${code} @ ${stage}` : stage;
      res.status(500).json({
        ok: false,
        error: `Não foi possível definir a senha temporária do usuário (${safeHint}).`,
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
