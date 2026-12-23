// Signing in: a six-digit code by email, or a passkey (Face ID, a fingerprint) once someone has added
// one. There are no passwords to forget, share or leak, and nobody can sign themselves up.
import {passkey} from '@better-auth/passkey';
import {betterAuth} from 'better-auth';
import {createAuthMiddleware} from 'better-auth/api';
import {drizzleAdapter} from 'better-auth/adapters/drizzle';
import {emailOTP} from 'better-auth/plugins/email-otp';
import {eq} from 'drizzle-orm';
import {APP_NAME} from '../app';
import {openDb, type Db} from '../db/db.server';
import * as schema from '../db/schema';
import {sendEmail, type EmailEnv} from '../notify/email.server';

export type AuthEnv = EmailEnv & {DB: D1Database; AUTH_SECRET: string; OWNER_EMAIL: string; SITE_URL: string};
const CODE_MINUTES = 10;

export function createAuth(env: AuthEnv, background: (work: Promise<unknown>) => void) {
  const db = openDb(env.DB);
  return betterAuth({
    appName: APP_NAME,
    baseURL: env.SITE_URL,
    secret: env.AUTH_SECRET,
    database: drizzleAdapter(db, {provider: 'sqlite', schema}),
    telemetry: {enabled: false},
    user: {
      additionalFields: {
        role: {type: 'string', required: true, input: false, defaultValue: 'staff'},
        isActive: {type: 'boolean', required: true, input: false, defaultValue: true},
      },
    },
    // Read from the database on every request, so removing someone takes effect at once.
    session: {expiresIn: 30 * 86_400, updateAge: 86_400, cookieCache: {enabled: false}},
    // In the database, since each Worker isolate has its own memory.
    rateLimit: {enabled: true, storage: 'database', window: 60, max: 60},
    advanced: {
      // Its own name, so it can't collide with another app on the same host while developing.
      cookiePrefix: 'sarang',
      ipAddress: {ipAddressHeaders: ['cf-connecting-ip']},
      backgroundTasks: {handler: background},
    },
    hooks: {
      before: createAuthMiddleware(async ({path, body}) => {
        if (path === '/email-otp/send-verification-otp' && typeof body?.email === 'string') await ensureOwner(env, body.email);
      }),
    },
    databaseHooks: {
      session: {create: {before: async (session) => ((await isActive(db, session.userId)) ? undefined : false)}},
    },
    plugins: [
      emailOTP({
        disableSignUp: true,
        storeOTP: 'hashed',
        expiresIn: CODE_MINUTES * 60,
        allowedAttempts: 5,
        rateLimit: {window: 60, max: 5},
        async sendVerificationOTP({email, otp, type}) {
          if (type !== 'sign-in' || !(await isActive(db, {email}))) return;
          if (import.meta.env.DEV) console.log(`[dev] Sign-in code for ${email}: ${otp}`);
          await sendEmail(env, email, {
            subject: `${otp} is your ${APP_NAME} code`,
            title: 'Your sign-in code',
            body: `Enter ${otp} to sign in. It works once, for ${CODE_MINUTES} minutes.\n\nIf you didn’t ask for it, ignore this email: nobody can sign in without the code.`,
            code: otp,
          });
        },
      }),
      passkey({rpID: new URL(env.SITE_URL).hostname, rpName: APP_NAME, origin: new URL(env.SITE_URL).origin}),
    ],
  });
}

async function isActive(db: Db, who: string | {email: string}): Promise<boolean> {
  const row = await db.query.user.findFirst({columns: {isActive: true}, where: typeof who === 'string' ? eq(schema.user.id, who) : eq(schema.user.email, who.email)});
  return row?.isActive ?? false;
}

/** Makes OWNER_EMAIL an owner the first time it is used to sign in; does nothing once it is a user. */
export async function ensureOwner(env: Pick<AuthEnv, 'DB' | 'OWNER_EMAIL'>, email: string): Promise<void> {
  const owner = env.OWNER_EMAIL.trim().toLowerCase();
  if (!owner || email.trim().toLowerCase() !== owner) return;
  const now = new Date();
  await openDb(env.DB)
    .insert(schema.user)
    .values({id: crypto.randomUUID(), name: owner.split('@')[0] ?? owner, email: owner, emailVerified: true, role: 'owner', createdAt: now, updatedAt: now})
    .onConflictDoNothing();
}
