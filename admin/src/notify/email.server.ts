// Every email the admin sends, in one plain shape: a title, a few lines, and one button.
import {APP_NAME} from '../app';

export type EmailEnv = {EMAIL: SendEmail};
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

const ESCAPES: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
const escape = (text: string): string => text.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character);

export function renderEmail({title, body, action, code}: Email): {text: string; html: string} {
  const font = 'font-family:Jost,Futura,Avenir,Helvetica,Arial,sans-serif;color:#111111';
  const paragraphs = body.split(/\n{2,}/).map((text) => `<p style="${font};font-size:16px;line-height:24px;margin:0 0 16px">${escape(text).replace(/\n/g, '<br>')}</p>`);
  return {
    text: [title, body, action && `${action.label}: ${action.href}`, `${APP_NAME}, Cake Jalan Tiung`].filter(Boolean).join('\n\n'),
    html: [
      '<!doctype html><html lang="en"><body style="margin:0;background:#FFFFFF">',
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">',
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px"><tr><td>',
      `<h1 style="${font};font-size:24px;line-height:28px;font-weight:500;margin:0 0 16px">${escape(title)}</h1>`,
      code ? `<p style="${font};font-size:40px;line-height:48px;font-weight:500;letter-spacing:0.12em;margin:0 0 16px">${escape(code)}</p>` : '',
      ...paragraphs,
      action ? `<p style="margin:24px 0"><a href="${escape(action.href)}" style="${font};font-size:16px;color:#FFFFFF;background:#031CFE;text-decoration:none;padding:14px 24px;border-radius:999px;display:inline-block">${escape(action.label)}</a></p>` : '',
      `<p style="${font};font-size:13px;line-height:16px;color:#6d6d6d;margin:32px 0 0">${APP_NAME}, Cake Jalan Tiung</p>`,
      '</td></tr></table></td></tr></table></body></html>',
    ].join(''),
  };
}

export async function sendEmail(env: EmailEnv, to: string, email: Email): Promise<void> {
  await env.EMAIL.send({to, from: FROM, subject: email.subject, ...renderEmail(email)});
}
