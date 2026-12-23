import {useEffect, useRef, useState, type FormEvent} from 'react';
import {createFileRoute, redirect, useHydrated} from '@tanstack/react-router';
import {createServerFn} from '@tanstack/react-start';
import {getRequestHeaders} from '@tanstack/react-start/server';
import {FingerPrintIcon} from '@heroicons/react/24/outline';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Center} from '@astryxdesign/core/Center';
import {Divider} from '@astryxdesign/core/Divider';
import {Heading} from '@astryxdesign/core/Heading';
import {Icon} from '@astryxdesign/core/Icon';
import {VStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {APP_NAME, APP_TAGLINE} from '../app';
import {authClient} from '../auth/client';
import {CodeInput} from '../ui/CodeInput';
import {Mark} from '../ui/Mark';
import {readActor} from '../server/session.server';

/** The one server function anyone may call: it says only whether this browser is already signed in. */
const isSignedIn = createServerFn().handler(async () => (await readActor(getRequestHeaders())) !== null);

export const Route = createFileRoute('/sign-in')({
  beforeLoad: async () => {
    if (await isSignedIn()) throw redirect({to: '/'});
  },
  head: () => ({meta: [{title: `Sign in · ${APP_NAME}`}]}),
  component: SignIn,
});

/** A full load, so nothing read before signing in is kept. */
const enter = () => window.location.assign('/');

function SignIn() {
  // Until the page's script runs, whatever is typed would be lost.
  const isReady = useHydrated();
  const emailInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (isReady) emailInput.current?.focus(); }, [isReady]);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState<'form' | 'passkey' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // Browsers that can will offer a saved passkey from the email field itself.
  useEffect(() => {
    void (async () => {
      if (!(await window.PublicKeyCredential?.isConditionalMediationAvailable?.())) return;
      const {data} = await authClient.signIn.passkey({autoFill: true});
      if (data) enter();
    })().catch(() => undefined);
  }, []);

  const send = async () => {
    const {error} = await authClient.emailOtp.sendVerificationOtp({email: email.trim(), type: 'sign-in'});
    if (error) return setProblem(error.status === 429 ? 'That’s a lot of codes. Wait a minute, then try again.' : 'We couldn’t send the code. Check the address and try again.');
    setCode('');
    setStep('code');
  };
  const verify = async (digits: string) => {
    const {error} = await authClient.signIn.emailOtp({email: email.trim(), otp: digits});
    if (!error) return enter();
    setCode('');
    setProblem(error.status === 429 ? 'Too many tries. Wait a minute, then ask for a new code.' : 'That code isn’t right, or it has run out. Check it, or ask for a new one.');
  };
  const act = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy('form');
    setProblem(null);
    await work();
    setBusy(null);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void act(() => (step === 'email' ? send() : verify(code)));
  };
  const usePasskey = async () => {
    setBusy('passkey');
    setProblem(null);
    const {error} = await authClient.signIn.passkey();
    if (error) setProblem('No passkey was used. Sign in with a code, then add one under My details.');
    else enter();
    setBusy(null);
  };

  return (
    <Center role="main" axis="both" padding={5} minHeight="100dvh">
      <VStack gap={5} width="100%" maxWidth={400}>
        <VStack gap={1} hAlign="center">
          <Mark size={72} />
          <Heading level={1}>{APP_NAME}</Heading>
          <Text color="secondary" justify="center">{APP_TAGLINE}</Text>
        </VStack>
        <Card padding={6}>
          <form onSubmit={submit} noValidate inert={!isReady}>
            <VStack gap={4}>
              {step === 'email' ? (
                <TextInput label="Email" type="email" size="lg" value={email} onChange={setEmail} autoComplete="username webauthn" placeholder="you@example.com" hasAutoFocus ref={emailInput} />
              ) : (
                <CodeInput label="Six-digit code" length={6} value={code} onChange={(digits) => { setCode(digits); setProblem(null); }} onFull={(digits) => void act(() => verify(digits))} isWrong={problem !== null} description={`If ${email.trim()} is on the team, a code is on its way. It can take a minute.`} />
              )}
              {problem && <Banner status="error" role="alert" title={problem} />}
              <Button type="submit" size="lg" variant="primary" label={step === 'email' ? 'Email me a code' : 'Sign in'} isLoading={busy === 'form'} isDisabled={step === 'email' ? !email.includes('@') : code.length !== 6} />
              {step === 'email' ? (
                <>
                  <Divider label="or" />
                  <Button size="lg" label="Use a passkey" icon={<Icon icon={FingerPrintIcon} />} isLoading={busy === 'passkey'} onClick={() => void usePasskey()} />
                </>
              ) : (
                <Button variant="ghost" label="Use another address, or a new code" onClick={() => { setStep('email'); setProblem(null); }} />
              )}
            </VStack>
          </form>
        </Card>
        <Text type="supporting" color="secondary" justify="center">Only people on the team can sign in. Ask your manager to add you.</Text>
      </VStack>
    </Center>
  );
}
