import 'server-only';
import nodemailer from 'nodemailer';
import { campusEmail, OTP_SECONDS } from '@/features/auth/policy';

export async function sendCampusCode(email: string, otp: string) {
  const to = campusEmail.parse(email);
  if (!/^\d{6}$/.test(otp)) throw new Error('Invalid OTP format');
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT);
  const from = process.env.SMTP_FROM;
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !from) {
    throw new Error('Missing SMTP configuration');
  }
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS || process.env.SMTP_PASSWORD;
  if (Boolean(user) !== Boolean(pass)) throw new Error('Incomplete SMTP credentials');
  const transport = nodemailer.createTransport({
    host, port, secure: process.env.SMTP_SECURE === 'true',
    requireTLS: !!user && process.env.SMTP_SECURE !== 'true',
    auth: user && pass ? { user, pass } : undefined,
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
  });
  await transport.sendMail({ from, to, subject: 'Kampüs360 doğrulama kodun',
    text: 'Kampüs360 doğrulama kodun: ' + otp + '\nKod ' + OTP_SECONDS / 60 + ' dakika geçerlidir.\n\n' +
      'Bu işlemi sen başlatmadıysan bu e-postayı yok sayabilirsin.' });
}
