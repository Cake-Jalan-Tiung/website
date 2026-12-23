// Every email the admin sends, in one plain shape: a title, a few lines, and one button.
import {APP_NAME} from '../app';

export type EmailEnv = {EMAIL: SendEmail; SITE_URL: string};
export type Email = {
  subject: string;
  title: string;
  /** Plain text; a blank line starts a new paragraph. */
  body: string;
  action?: {label: string; href: string};
  /** Set large, on its own line: a sign-in code. */
  code?: string;
};

const FROM = {email: 'team@hello.cakejalantiung.app', name: `${APP_NAME} · Cake Jalan Tiung`};

/** The page and React Email load only here, so no page request pays for them. */
export async function renderEmail(email: Email, siteUrl: string): Promise<{text: string; html: string}> {
  const {title, body, action} = email;
  const {emailHtml} = await import('./EmailPage');
  return {
    text: [title, body, action && `${action.label}: ${action.href}`, `${APP_NAME}, Cake Jalan Tiung`].filter(Boolean).join('\n\n'),
    html: await emailHtml(email, new URL(siteUrl).origin),
  };
}

export async function sendEmail(env: EmailEnv, to: string, email: Email): Promise<void> {
  await env.EMAIL.send({to, from: FROM, subject: email.subject, ...(await renderEmail(email, env.SITE_URL))});
}
