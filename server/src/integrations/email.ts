import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.ts';
import { logger } from '../config/logger.ts';

export interface EmailSendResult {
  delivered: boolean;
  configured: boolean;
  messageId?: string;
  error?: string;
  setupRequired?: string;
}

let transporter: Transporter | null = null;

export function isEmailConfigured(): boolean {
  return Boolean(env.smtpHost && env.smtpFrom);
}

function getTransporter(): Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      connectionTimeout: 4000,
      greetingTimeout: 4000,
      socketTimeout: 4000,
      ...(env.smtpUser && env.smtpPass
        ? { auth: { user: env.smtpUser, pass: env.smtpPass } }
        : {}),
    });
  }
  return transporter;
}

export async function sendEmail(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<EmailSendResult> {
  if (!isEmailConfigured()) {
    return {
      delivered: false,
      configured: false,
      error: 'Email delivery is not configured on this server.',
      setupRequired:
        'Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in server environment variables to enable email delivery.',
    };
  }

  try {
    const info = await getTransporter().sendMail({
      from: env.smtpFrom,
      to: params.to,
      subject: params.subject,
      text: params.text,
      ...(params.html ? { html: params.html } : {}),
    });
    return {
      delivered: true,
      configured: true,
      messageId: info.messageId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SMTP delivery failed';
    logger.error('Failed to send email via SMTP', { error: message });
    return {
      delivered: false,
      configured: true,
      error: message,
    };
  }
}

export async function checkEmailHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  error?: string;
}> {
  if (!isEmailConfigured()) {
    return { configured: false, connected: false, error: 'SMTP_HOST / SMTP_FROM not configured' };
  }
  try {
    await Promise.race([
      getTransporter().verify(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('SMTP verify timed out')), 4000)
      ),
    ]);
    return { configured: true, connected: true };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      error: err instanceof Error ? err.message : 'SMTP verify failed',
    };
  }
}
