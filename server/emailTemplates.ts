export type EmailTemplateType = 'forgot-password' | 'verify-account';

export interface RenderedEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

export interface ForgotPasswordTemplateInput {
  recipientName?: string;
  accountEmail?: string;
  actionUrl: string;
  expiresInText?: string;
  supportEmail?: string;
}

export interface VerifyAccountTemplateInput {
  recipientName?: string;
  accountEmail?: string;
  actionUrl: string;
  verificationCode?: string;
  supportEmail?: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface LayoutDetailRow {
  label: string;
  value: string;
}

interface EmailLayoutParams {
  preheader: string;
  categoryLabel: string;
  accentColor: string;
  accentSoftBg: string;
  accentSoftBorder: string;
  accentTextColor: string;
  title: string;
  subtitle: string;
  greeting: string;
  bodyParagraphs: string[];
  ctaLabel: string;
  actionUrl: string;
  highlightBox?: { label: string; value: string; caption?: string };
  infoRows?: LayoutDetailRow[];
  checklistTitle?: string;
  checklistItems?: string[];
  securityNotice: string;
  supportEmail: string;
}

function buildEmailLayout(params: EmailLayoutParams): string {
  const safePreheader = escapeHtml(params.preheader);
  const safeCategoryLabel = escapeHtml(params.categoryLabel);
  const safeTitle = escapeHtml(params.title);
  const safeSubtitle = escapeHtml(params.subtitle);
  const safeGreeting = escapeHtml(params.greeting);
  const safeCtaLabel = escapeHtml(params.ctaLabel);
  const safeActionUrl = escapeHtml(params.actionUrl);
  const safeSecurityNotice = escapeHtml(params.securityNotice);
  const safeSupportEmail = escapeHtml(params.supportEmail);
  const currentYear = new Date().getUTCFullYear();

  const paragraphsHtml = params.bodyParagraphs
    .map(
      paragraph =>
        `<p style="margin:0 0 16px;font-size:15px;line-height:1.68;color:#334155;">${escapeHtml(paragraph)}</p>`
    )
    .join('\n              ');

  const infoRowsHtml =
    params.infoRows && params.infoRows.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
                <tr>
                  <td style="padding:14px 18px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      ${params.infoRows
                        .map(
                          (row, index) => `<tr>
                        <td style="padding:${index === 0 ? '0' : '8px'} 0 0;font-size:12px;font-weight:600;color:#64748b;width:130px;vertical-align:top;">
                          ${escapeHtml(row.label)}
                        </td>
                        <td style="padding:${index === 0 ? '0' : '8px'} 0 0;font-size:13px;font-weight:600;color:#0f172a;text-align:right;word-break:break-word;">
                          ${escapeHtml(row.value)}
                        </td>
                      </tr>`
                        )
                        .join('')}
                    </table>
                  </td>
                </tr>
              </table>`
      : '';

  const highlightHtml = params.highlightBox
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:24px 0;background-color:${params.accentSoftBg};border:1px solid ${params.accentSoftBorder};border-radius:14px;">
                <tr>
                  <td align="center" style="padding:20px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:${params.accentTextColor};margin-bottom:8px;">
                      ${escapeHtml(params.highlightBox.label)}
                    </div>
                    <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:28px;font-weight:800;letter-spacing:0.22em;color:#0f172a;line-height:1.2;">
                      ${escapeHtml(params.highlightBox.value)}
                    </div>
                    ${
                      params.highlightBox.caption
                        ? `<div style="margin-top:8px;font-size:12px;color:#475569;">${escapeHtml(params.highlightBox.caption)}</div>`
                        : ''
                    }
                  </td>
                </tr>
              </table>`
    : '';

  const checklistHtml =
    params.checklistItems && params.checklistItems.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:22px 0 8px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;">
                <tr>
                  <td style="padding:18px 20px;">
                    ${
                      params.checklistTitle
                        ? `<div style="margin:0 0 12px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#0f172a;">
                            ${escapeHtml(params.checklistTitle)}
                          </div>`
                        : ''
                    }
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      ${params.checklistItems
                        .map(
                          (item, idx) => `<tr>
                        <td width="22" valign="top" style="padding:${idx === 0 ? '0' : '8px'} 0 0;font-size:13px;font-weight:700;color:${params.accentColor};">
                          &#10003;
                        </td>
                        <td style="padding:${idx === 0 ? '0' : '8px'} 0 0;font-size:13px;line-height:1.55;color:#334155;">
                          ${escapeHtml(item)}
                        </td>
                      </tr>`
                        )
                        .join('')}
                    </table>
                  </td>
                </tr>
              </table>`
      : '';

  return `<!DOCTYPE html>
<html lang="pt-BR" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light only" />
  <title>${safeTitle} — PsiConnect</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:AllowPNG/>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style type="text/css">
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }
    body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: #eef2f6; }
    @media only screen and (max-width: 620px) {
      .email-container { width: 100% !important; border-radius: 14px !important; }
      .email-pad { padding: 24px 20px !important; }
      .email-header-pad { padding: 22px 20px !important; }
      .email-title { font-size: 21px !important; }
      .cta-button { width: 100% !important; display: block !important; box-sizing: border-box !important; text-align: center !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#eef2f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#eef2f6;opacity:0;">
    ${safePreheader}
    &#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#eef2f6;">
    <tr>
      <td align="center" style="padding:36px 16px;">
        <table role="presentation" class="email-container" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#ffffff;border-radius:20px;border:1px solid #dbe3ec;overflow:hidden;box-shadow:0 8px 24px rgba(15,23,42,0.06);">
          <!-- Top Accent Bar -->
          <tr>
            <td style="height:4px;background-color:${params.accentColor};font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Brand Header -->
          <tr>
            <td class="email-header-pad" style="padding:26px 36px;background-color:#0f172a;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td valign="middle">
                    <div style="font-size:22px;font-weight:800;letter-spacing:-0.02em;line-height:1.1;color:#ffffff;">
                      Psi<span style="color:#38bdf8;">Connect</span>
                    </div>
                    <div style="margin-top:4px;font-size:11px;font-weight:500;color:#94a3b8;letter-spacing:0.01em;">
                      Terapias &amp; Aconselhamento B&iacute;blico
                    </div>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:6px 12px;border-radius:999px;background-color:#1e293b;border:1px solid #334155;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#7dd3fc;">
                      ${safeCategoryLabel}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td class="email-pad" style="padding:36px 36px 30px;">
              <h1 class="email-title" style="margin:0 0 8px;font-size:24px;line-height:1.28;font-weight:800;letter-spacing:-0.015em;color:#0f172a;">
                ${safeTitle}
              </h1>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.5;color:#64748b;">
                ${safeSubtitle}
              </p>

              <p style="margin:0 0 16px;font-size:15px;line-height:1.68;font-weight:600;color:#0f172a;">
                ${safeGreeting}
              </p>

              ${paragraphsHtml}
              ${infoRowsHtml}
              ${highlightHtml}

              <!-- Primary CTA -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:26px 0 22px;">
                <tr>
                  <td align="left">
                    <!--[if mso]>
                    <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${safeActionUrl}" style="height:48px;v-text-anchor:middle;width:260px;" arcsize="25%" stroke="f" fillcolor="${params.accentColor}">
                      <w:anchorlock/>
                      <center style="color:#ffffff;font-family:'Segoe UI',Arial,sans-serif;font-size:15px;font-weight:bold;">
                        ${safeCtaLabel}
                      </center>
                    </v:roundrect>
                    <![endif]-->
                    <!--[if !mso]><!-- -->
                    <a class="cta-button" href="${safeActionUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;background-color:${params.accentColor};border-radius:12px;font-size:15px;font-weight:700;line-height:1.2;color:#ffffff;text-decoration:none;letter-spacing:0.01em;">
                      ${safeCtaLabel}
                    </a>
                    <!--<![endif]-->
                  </td>
                </tr>
              </table>

              ${checklistHtml}

              <!-- Fallback Link Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:22px 0 0;background-color:#f8fafc;border:1px dashed #cbd5e1;border-radius:12px;">
                <tr>
                  <td style="padding:14px 16px;">
                    <div style="margin:0 0 6px;font-size:12px;font-weight:600;color:#475569;">
                      Caso o bot&atilde;o acima n&atilde;o funcione, copie e cole este link no seu navegador:
                    </div>
                    <div style="font-size:12px;line-height:1.5;word-break:break-all;">
                      <a href="${safeActionUrl}" target="_blank" rel="noopener noreferrer" style="color:${params.accentColor};text-decoration:underline;">
                        ${safeActionUrl}
                      </a>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Security Notice -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 0;border-top:1px solid #e2e8f0;">
                <tr>
                  <td style="padding-top:20px;">
                    <p style="margin:0;font-size:12px;line-height:1.65;color:#64748b;">
                      <strong style="color:#334155;">Aviso de seguran&ccedil;a:</strong> ${safeSecurityNotice}
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:20px 36px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="font-size:12px;line-height:1.6;color:#64748b;">
                    <div style="font-weight:700;color:#334155;">PsiConnect &bull; Plataforma de Cuidado Emocional e Espiritual</div>
                    <div style="margin-top:2px;">
                      D&uacute;vidas? Fale com nossa equipe em
                      <a href="mailto:${safeSupportEmail}" style="color:${params.accentColor};text-decoration:underline;">${safeSupportEmail}</a>.
                    </div>
                    <div style="margin-top:6px;font-size:11px;color:#94a3b8;">
                      &copy; ${currentYear} PsiConnect. Mensagem autom&aacute;tica &mdash; por favor, n&atilde;o compartilhe links ou c&oacute;digos de acesso com terceiros.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildForgotPasswordEmail(
  input: ForgotPasswordTemplateInput
): RenderedEmailTemplate {
  const greeting = input.recipientName
    ? `Olá, ${input.recipientName},`
    : 'Olá,';
  const expiresText = input.expiresInText || '1 hora';
  const supportEmail = input.supportEmail || 'psiconnect.plataforma@gmail.com';

  const bodyParagraphs = [
    'Recebemos uma solicitação para redefinir a senha de acesso à sua conta na PsiConnect.',
    `Para definir uma nova senha com segurança, clique no botão abaixo. Por proteção aos seus dados clínicos e pessoais, este link é de uso único e expira em ${expiresText}.`,
  ];

  const infoRows: LayoutDetailRow[] = [
    ...(input.accountEmail
      ? [{ label: 'Conta associada', value: input.accountEmail }]
      : []),
    { label: 'Validade do link', value: `${expiresText} (uso único)` },
  ];

  const securityNotice =
    'Se você não solicitou esta alteração, nenhuma ação é necessária e sua senha atual continua protegida. Nunca encaminhe este e-mail para outras pessoas.';

  return {
    subject: 'Redefinição de senha — PsiConnect',
    html: buildEmailLayout({
      preheader:
        'Use este link exclusivo para redefinir a senha da sua conta PsiConnect.',
      categoryLabel: 'Recuperação de Senha',
      accentColor: '#0369a1',
      accentSoftBg: '#f0f9ff',
      accentSoftBorder: '#bae6fd',
      accentTextColor: '#0369a1',
      title: 'Redefinir sua senha',
      subtitle: 'Solicitação de recuperação de acesso à plataforma',
      greeting,
      bodyParagraphs,
      ctaLabel: 'Criar nova senha',
      actionUrl: input.actionUrl,
      infoRows,
      checklistTitle: 'Recomendações para sua nova senha',
      checklistItems: [
        'Utilize ao menos 6 caracteres combinando letras, números e símbolos.',
        'Evite reutilizar senhas antigas ou usadas em outros serviços.',
        'Após concluir, acesse normalmente sua conta pela tela de login.',
      ],
      securityNotice,
      supportEmail,
    }),
    text: [
      'PsiConnect — Recuperação de Senha',
      '',
      greeting,
      '',
      ...bodyParagraphs,
      ...(input.accountEmail ? ['', `Conta: ${input.accountEmail}`] : []),
      `Validade: ${expiresText} (uso único)`,
      '',
      `Acesse o link para redefinir sua senha: ${input.actionUrl}`,
      '',
      `Aviso de segurança: ${securityNotice}`,
      `Suporte: ${supportEmail}`,
    ].join('\n'),
  };
}

export function buildVerifyAccountEmail(
  input: VerifyAccountTemplateInput
): RenderedEmailTemplate {
  const greeting = input.recipientName
    ? `Olá, ${input.recipientName},`
    : 'Olá,';
  const supportEmail = input.supportEmail || 'psiconnect.plataforma@gmail.com';

  const bodyParagraphs = [
    'Boas-vindas à PsiConnect! Falta apenas confirmar o seu endereço de e-mail para concluir a validação da sua conta.',
    'Clique no botão abaixo para verificar seu cadastro e ativar todos os recursos da plataforma com segurança.',
  ];

  const infoRows: LayoutDetailRow[] = input.accountEmail
    ? [{ label: 'E-mail cadastrado', value: input.accountEmail }]
    : [];

  const securityNotice =
    'Se você não realizou este cadastro recentemente na PsiConnect, basta desconsiderar esta mensagem com segurança.';

  return {
    subject: 'Valide sua conta — PsiConnect',
    html: buildEmailLayout({
      preheader:
        'Confirme seu endereço de e-mail para liberar sua conta na PsiConnect.',
      categoryLabel: 'Validação de Conta',
      accentColor: '#0f766e',
      accentSoftBg: '#f0fdfa',
      accentSoftBorder: '#99f6e4',
      accentTextColor: '#0f766e',
      title: 'Confirme seu endereço de e-mail',
      subtitle: 'Ativação e verificação de segurança da sua conta',
      greeting,
      bodyParagraphs,
      ctaLabel: 'Validar minha conta',
      actionUrl: input.actionUrl,
      infoRows: infoRows.length > 0 ? infoRows : undefined,
      highlightBox: input.verificationCode
        ? {
            label: 'Código de verificação',
            value: input.verificationCode,
            caption: 'Informe este código caso seja solicitado na tela de confirmação.',
          }
        : undefined,
      checklistTitle: 'O que é liberado após a confirmação',
      checklistItems: [
        'Agendamento e acompanhamento de sessões online ou presenciais.',
        'Acesso protegido a prontuários, registros de humor e formulários clínicos.',
        'Proteção reforçada da conta e notificações de acesso.',
      ],
      securityNotice,
      supportEmail,
    }),
    text: [
      'PsiConnect — Validação de Conta',
      '',
      greeting,
      '',
      ...bodyParagraphs,
      ...(input.accountEmail ? ['', `E-mail cadastrado: ${input.accountEmail}`] : []),
      ...(input.verificationCode
        ? ['', `Código de verificação: ${input.verificationCode}`]
        : []),
      '',
      `Confirme sua conta acessando: ${input.actionUrl}`,
      '',
      `Aviso de segurança: ${securityNotice}`,
      `Suporte: ${supportEmail}`,
    ].join('\n'),
  };
}
