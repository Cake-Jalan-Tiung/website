import {useRouter, type ErrorComponentProps} from '@tanstack/react-router';
import {Button} from '@astryxdesign/core/Button';
import {Center} from '@astryxdesign/core/Center';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {messageOf} from '../lib/message';

export function Failed({error, reset}: ErrorComponentProps) {
  const router = useRouter();
  const again = () => {
    reset();
    void router.invalidate();
  };
  return (
    <Center axis="both" padding={8} minHeight="60dvh">
      <EmptyState headingLevel={1} title="This page didn’t open" description={messageOf(error)} actions={<><Button label="Try again" variant="primary" onClick={again} /><Button label="Go home" href="/" /></>} />
    </Center>
  );
}

export function NotFound() {
  return (
    <Center axis="both" padding={8} minHeight="60dvh">
      <EmptyState headingLevel={1} title="Page not found" description="It has moved, or never existed." actions={<Button label="Go home" variant="primary" href="/" />} />
    </Center>
  );
}
