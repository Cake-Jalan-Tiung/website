import {passkeyClient} from '@better-auth/passkey/client';
import {emailOTPClient} from 'better-auth/client/plugins';
import {createAuthClient} from 'better-auth/react';

export const authClient = createAuthClient({plugins: [emailOTPClient(), passkeyClient()]});

/** Leaves, and drops everything this page had read. */
export async function signOut(): Promise<void> {
  await authClient.signOut();
  window.location.assign('/sign-in');
}
