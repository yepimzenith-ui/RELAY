export interface EmailSendResult {
  deliveredExternally: boolean;
  provider: 'resend' | 'none';
  error?: string;
}

export function isEmailProviderConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim().length > 0);
}

export function getAppBaseUrl(reqOrigin?: string): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  if (reqOrigin) return reqOrigin.replace(/\/$/, '');
  return 'http://localhost:3000';
}

async function sendViaResend(to: string, subject: string, html: string, text: string): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { deliveredExternally: false, provider: 'none' };
  }
  const from = process.env.RELAY_EMAIL_FROM?.trim() || 'RELAY <onboarding@resend.dev>';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return { deliveredExternally: false, provider: 'resend', error: errBody || `HTTP ${res.status}` };
    }
    return { deliveredExternally: true, provider: 'resend' };
  } catch (err: any) {
    return { deliveredExternally: false, provider: 'resend', error: err?.message || 'Network failure' };
  }
}

export async function sendVerificationEmail(params: {
  to: string;
  username: string;
  verifyUrl: string;
  shortCode: string;
}): Promise<EmailSendResult> {
  const subject = 'Verify your email address on RELAY';
  const text = [
    `Hello ${params.username},`,
    '',
    'Verify your email address to activate your RELAY account:',
    params.verifyUrl,
    '',
    `Verification code: ${params.shortCode}`,
    'This link and code expire in 24 hours.',
  ].join('\n');

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0F121A;color:#E2E8F0;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#FFFFFF;">Verify your RELAY email</h2>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Hello <strong>@${params.username}</strong>, confirm your email address to unlock your RELAY account.</p>
      <a href="${params.verifyUrl}" style="display:inline-block;padding:12px 20px;background:#2563EB;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">Verify Email Address</a>
      <p style="margin:18px 0 6px;font-size:12px;color:#94A3B8;">Or enter this verification code:</p>
      <div style="font-family:monospace;font-size:16px;font-weight:700;color:#60A5FA;">${params.shortCode}</div>
      <p style="margin:16px 0 0;font-size:12px;color:#64748B;">This verification link expires in 24 hours.</p>
    </div>
  `;

  return sendViaResend(params.to, subject, html, text);
}

export async function sendPasswordResetEmail(params: {
  to: string;
  username: string;
  resetUrl: string;
}): Promise<EmailSendResult> {
  const subject = 'Reset your RELAY password';
  const text = [
    `Hello @${params.username},`,
    '',
    'We received a request to reset your RELAY password. Use this single-use link (expires in 30 minutes):',
    params.resetUrl,
    '',
    'If you did not request this, you can safely ignore this message.',
  ].join('\n');

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0F121A;color:#E2E8F0;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#FFFFFF;">Reset your RELAY password</h2>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Hello <strong>@${params.username}</strong>, click below to choose a new password. This link can only be used once and expires in 30 minutes.</p>
      <a href="${params.resetUrl}" style="display:inline-block;padding:12px 20px;background:#2563EB;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">Reset Password</a>
      <p style="margin:16px 0 0;font-size:12px;color:#64748B;">If you did not request a password reset, no action is needed.</p>
    </div>
  `;

  return sendViaResend(params.to, subject, html, text);
}
