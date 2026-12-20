import nodemailer from 'nodemailer';
import { and, eq } from 'drizzle-orm';
import { env } from '../config/env.js';
import { buildSmtpTransportOptions } from '../config/smtp.js';
import { db } from '../db/client.js';
import { notifications, users } from '../db/schema/index.js';

const transporter = nodemailer.createTransport(buildSmtpTransportOptions(env));

export interface NotificationEmailTransport {
  sendMail(message: { from: string; to: string; subject: string; text: string }): Promise<unknown>;
}

const defaultMailTransport: NotificationEmailTransport = {
  sendMail: (message) => transporter.sendMail(message),
};

/** Send an in-app notification through the local-only Mailpit SMTP service. */
export async function sendNotificationEmail(
  tenantId: string,
  notificationId: string,
  mailTransport: NotificationEmailTransport = defaultMailTransport,
): Promise<void> {
  // In-app notifications are persisted independently; production email stays off until P5-11.
  if (!env.MAIL_SMTP_ENABLED) return;

  const [record] = await db.select({
    email: users.email,
    isActive: users.isActive,
    title: notifications.title,
    body: notifications.body,
  }).from(notifications)
    .innerJoin(users, and(
      eq(users.id, notifications.userId),
      eq(users.tenantId, notifications.tenantId),
    ))
    .where(and(
      eq(notifications.tenantId, tenantId),
      eq(notifications.id, notificationId),
    )).limit(1);

  if (!record || !record.isActive) return;

  await mailTransport.sendMail({
    from: env.MAIL_FROM,
    to: record.email,
    subject: record.title,
    text: record.body,
  });
}
