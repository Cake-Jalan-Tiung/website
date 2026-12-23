import {useEffect, useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, StackItem, VStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {clockIn, clockOut} from '../attendance/functions';
import {formatMinutes, timeAt} from '../lib/dates';
import {useAction} from '../ui/action';

type Reading = {since: number | null; wantsPlace: boolean; isForgotten: boolean; today: {in: string; out: string | null}[]};

const PATIENCE = 6_000;
/** Where the phone is, if it says in time. Clocking in never waits longer, or fails for want of it. */
const whereAmI = (): Promise<{lat: number; lng: number} | null> =>
  new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null);
    // The browser's own timeout doesn't run while it is asking for permission.
    setTimeout(() => resolve(null), PATIENCE);
    navigator.geolocation.getCurrentPosition(({coords}) => resolve({lat: coords.latitude, lng: coords.longitude}), () => resolve(null), {enableHighAccuracy: true, timeout: PATIENCE, maximumAge: 60_000});
  });

export function Clock({since, wantsPlace, isForgotten, today}: Reading) {
  const {isBusy, run} = useAction();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 15_000);
    return () => clearInterval(timer);
  }, []);
  const isIn = since !== null;
  const press = () => run(async () => { const place = wantsPlace ? await whereAmI() : null; await (isIn ? clockOut({data: place}) : clockIn({data: place})); }, {done: isIn ? 'Clocked out. Have a good rest.' : 'Clocked in. Have a good shift.'});
  const earlier = today.filter((shift) => shift.out !== null).map((shift) => `${shift.in} to ${shift.out}`).join(', ');
  return (
    <Card padding={5}>
      <HStack gap={4} wrap="wrap" vAlign="center">
        <StackItem size="fill">
          <VStack gap={1}>
            <Text type="display-3" display="block">{isIn ? (now === null ? 'Clocked in' : formatMinutes(Math.max(0, Math.floor((now - since) / 60_000)))) : 'Not clocked in'}</Text>
            <Text color="secondary">
              {isForgotten ? 'This shift looks forgotten. Clock out, then tell your manager when you finished.' : isIn ? `Since ${timeAt(new Date(since))}` : earlier ? `Today: ${earlier}` : 'Tap when you start.'}
            </Text>
          </VStack>
        </StackItem>
        <Button size="lg" variant={isIn ? 'secondary' : 'primary'} label={isIn ? 'Clock out' : 'Clock in'} isLoading={isBusy} onClick={() => void press()} />
      </HStack>
    </Card>
  );
}
