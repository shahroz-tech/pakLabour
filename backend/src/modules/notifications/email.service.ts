import nodemailer, { Transporter } from 'nodemailer';
import { getSmtpConfig, SmtpRuntimeConfig } from '../../config/runtimeConfig';
import { logger } from '../../config/logger';

let cachedTransport: Transporter | null = null;
let cachedSignature = '';

function configSignature(cfg: SmtpRuntimeConfig): string {
  return `${cfg.host}|${cfg.port}|${cfg.secure}|${cfg.user}|${cfg.pass}|${cfg.from}|${cfg.enabled}`;
}

export async function isEmailConfigured(): Promise<boolean> {
  const cfg = await getSmtpConfig();
  return Boolean(cfg.enabled && cfg.host && cfg.user && cfg.pass && cfg.from);
}

async function getTransporter(): Promise<{ transporter: Transporter; from: string } | null> {
  const cfg = await getSmtpConfig();
  if (!cfg.enabled || !cfg.host || !cfg.user || !cfg.pass || !cfg.from) {
    return null;
  }
  const sig = configSignature(cfg);
  if (!cachedTransport || cachedSignature !== sig) {
    cachedTransport = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: {
        user: cfg.user,
        pass: cfg.pass
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000
    });
    cachedSignature = sig;
  }
  return { transporter: cachedTransport, from: cfg.from };
}

export function resetEmailTransportCache(): void {
  cachedTransport = null;
  cachedSignature = '';
}

export async function sendEmail(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<{ sent: boolean; messageId?: string; reason?: string }> {
  const ready = await getTransporter();
  if (!ready) {
    logger.debug({ to: params.to, subject: params.subject }, 'SMTP not configured; skipping email');
    return { sent: false, reason: 'SMTP is not configured or disabled.' };
  }

  try {
    const info = await ready.transporter.sendMail({
      from: ready.from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html ?? `<p>${params.text.replace(/\n/g, '<br/>')}</p>`
    });
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SMTP delivery failed';
    logger.warn({ err, to: params.to, subject: params.subject }, 'Failed to send email');
    return { sent: false, reason: message };
  }
}

export async function verifySmtpConnection(): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const started = Date.now();
  const ready = await getTransporter();
  if (!ready) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: 'SMTP is not configured or disabled. Set host, port, username, and password.'
    };
  }
  try {
    await ready.transporter.verify();
    return { ok: true, latencyMs: Date.now() - started, message: 'SMTP connection verified successfully.' };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: err instanceof Error ? err.message : 'SMTP verification failed.'
    };
  }
}
