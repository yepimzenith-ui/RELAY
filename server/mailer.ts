import nodemailer from 'nodemailer';

export interface EmailSendResult {
  deliveredExternally: boolean;
  provider: 'smtp' | 'resend' | 'none';
  error?: string;
}

export interface EmailProviderStatus {
  configured: boolean;
  provider: 'smtp' | 'resend' | 'none';
  fromAddress: string;
}

export function getEmailProviderStatus(): EmailProviderStatus {
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const customFrom = process.env.RELAY_EMAIL_FROM?.trim();

  if (smtpHost && smtpUser && smtpPass) {
    return {
      configured: true,
      provider: 'smtp',
      fromAddress: customFrom || `RELAY <${smtpUser}>`,
    };
  }
  if (smtpHost && !smtpUser && !smtpPass) {
    return {
      configured: true,
      provider: 'smtp',
      fromAddress: customFrom || 'RELAY <no-reply@relay.local>',
    };
  }
  if (resendKey) {
    return {
      configured: true,
      provider: 'resend',
      fromAddress: customFrom || 'RELAY <onboarding@resend.dev>',
    };
  }
  return {
    configured: false,
    provider: 'none',
    fromAddress: customFrom || 'Not configured',
  };
}

export function isEmailProviderConfigured(): boolean {
  return getEmailProviderStatus().configured;
}

export function getAppBaseUrl(reqOrigin?: string): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  if (reqOrigin) return reqOrigin.replace(/\/$/, '');
  return 'http://localhost:3000';
}

async function sendViaSmtp(to: string, subject: string, html: string, text: string): Promise<EmailSendResult> {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) {
    return { deliveredExternally: false, provider: 'none' };
  }
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.RELAY_EMAIL_FROM?.trim() || (user ? `RELAY <${user}>` : 'RELAY <no-reply@relay.local>');

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user && pass ? { user, pass } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    await transporter.sendMail({ from, to, subject, text, html });
    return { deliveredExternally: true, provider: 'smtp' };
  } catch (err: any) {
    return {
      deliveredExternally: false,
      provider: 'smtp',
      error: err?.message || 'SMTP delivery failed',
    };
  }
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
      let parsedMsg = errBody;
      try {
        const j = JSON.parse(errBody);
        if (j?.message) parsedMsg = j.message;
      } catch {}
      return { deliveredExternally: false, provider: 'resend', error: parsedMsg || `HTTP ${res.status}` };
    }
    return { deliveredExternally: true, provider: 'resend' };
  } catch (err: any) {
    return { deliveredExternally: false, provider: 'resend', error: err?.message || 'Network failure' };
  }
}

export async function deliverEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailSendResult> {
  const status = getEmailProviderStatus();
  if (status.provider === 'smtp') {
    const res = await sendViaSmtp(params.to, params.subject, params.html, params.text);
    if (!res.deliveredExternally && res.error) {
      console.error(`[RELAY Mailer][SMTP] Failed sending to ${params.to}: ${res.error}`);
    }
    return res;
  }
  if (status.provider === 'resend') {
    const res = await sendViaResend(params.to, params.subject, params.html, params.text);
    if (!res.deliveredExternally && res.error) {
      console.error(`[RELAY Mailer][Resend] Failed sending to ${params.to}: ${res.error}`);
    }
    return res;
  }
  return { deliveredExternally: false, provider: 'none' };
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

  return deliverEmail({ to: params.to, subject, html, text });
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

  return deliverEmail({ to: params.to, subject, html, text });
}

export async function sendTestEmail(to: string): Promise<EmailSendResult> {
  const status = getEmailProviderStatus();
  return deliverEmail({
    to,
    subject: 'RELAY Email Delivery Test',
    text: `Your RELAY email configuration (${status.provider.toUpperCase()}) is working properly.`,
    html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0F121A;color:#E2E8F0;border-radius:12px;"><h2 style="margin:0 0 10px;color:#FFFFFF;">RELAY Email Delivery Test</h2><p style="margin:0;font-size:14px;line-height:1.6;">Your RELAY email provider (<strong>${status.provider.toUpperCase()}</strong>) is configured and delivering messages cleanly.</p></div>`,
  });
}

