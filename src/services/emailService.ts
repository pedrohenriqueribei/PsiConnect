import { auth } from './firebase';

export type TransactionalEmailType = 'forgot-password' | 'verify-account';

export interface SendEmailRequest {
  type: TransactionalEmailType;
  to: string;
  recipientName?: string;
  verificationCode?: string;
}

export interface SendEmailResponse {
  ok: boolean;
  id?: string | null;
  alreadyVerified?: boolean;
  code?: string;
  error?: string;
}

export async function sendTransactionalEmail(
  payload: SendEmailRequest
): Promise<SendEmailResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (payload.type === 'verify-account' && auth.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    } catch {
      // Server will return 401 if token could not be attached
    }
  }

  try {
    const response = await fetch('/api/send-email', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => ({}))) as SendEmailResponse;
    if (!response.ok) {
      return {
        ok: false,
        code: data.code,
        error: data.error || 'Não foi possível enviar o e-mail.',
      };
    }

    return {
      ok: true,
      id: data.id ?? null,
      alreadyVerified: Boolean(data.alreadyVerified),
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de comunicação com o servidor de e-mail.',
    };
  }
}

export async function sendForgotPasswordEmailViaResend(params: {
  to: string;
  recipientName?: string;
}): Promise<SendEmailResponse> {
  return sendTransactionalEmail({
    type: 'forgot-password',
    to: params.to,
    recipientName: params.recipientName,
  });
}

export async function sendVerifyAccountEmailViaResend(params: {
  to: string;
  recipientName?: string;
  verificationCode?: string;
}): Promise<SendEmailResponse> {
  return sendTransactionalEmail({
    type: 'verify-account',
    to: params.to,
    recipientName: params.recipientName,
    verificationCode: params.verificationCode,
  });
}
