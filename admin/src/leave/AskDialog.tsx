import {useEffect, useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {TextArea} from '@astryxdesign/core/TextArea';
import {messageOf} from '../lib/message';
import {Choice, DayInput, FormDialog, useValues} from '../ui/form';
import {askForLeave, planMyLeave} from './functions';
import {PaperInput} from './LeaveList';
import {formatHalves, type LeavePart} from './rules';

type Kind = {id: string; name: string; hint: string; needsPaper: boolean};
type Plan = {halves: number; problem: string | null; left: number | null};
const PARTS: {value: LeavePart; label: string}[] = [{value: 'full', label: 'The whole day'}, {value: 'am', label: 'Morning only'}, {value: 'pm', label: 'Afternoon only'}];

/** Asks for leave, and says what it will take from the balance while the dates are being picked. */
export function AskDialog({kinds, today, onClose}: {kinds: Kind[]; today: string; onClose: () => void}) {
  const {values, set, bind} = useValues({typeId: kinds[0]?.id ?? '', from: today, to: today, part: 'full' as LeavePart, reason: ''});
  const [paper, setPaper] = useState<File | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const {typeId, from, to} = values;
  const part = from === to ? values.part : 'full';
  const kind = kinds.find(({id}) => id === typeId);

  useEffect(() => {
    let isCurrent = true;
    setPlan(null);
    planMyLeave({data: {typeId, from, to, part, reason: ''}})
      .then((next) => isCurrent && setPlan(next))
      .catch((error: unknown) => isCurrent && setPlan({halves: 0, problem: messageOf(error), left: null}));
    return () => { isCurrent = false; };
  }, [typeId, from, to, part]);

  const send = () => {
    const form = new FormData();
    form.set('leave', JSON.stringify({...values, part}));
    if (paper) form.set('paper', paper);
    return askForLeave({data: form});
  };
  return (
    <FormDialog onClose={onClose} title="Ask for leave" submit="Send request" done="Sent. You’ll be told when it’s decided." isDisabled={!plan || plan.problem !== null} onSubmit={send}>
      <Choice label="Kind of leave" options={kinds.map(({id, name}) => ({value: id, label: name}))} description={kind?.hint} {...bind('typeId')} />
      <DayInput label="First day" value={from} onChange={(day) => { if (!day) return; set('from', day); if (to < day) set('to', day); }} />
      <DayInput label="Last day" value={to} min={from} onChange={(day) => day && set('to', day)} />
      {from === to && <Choice label="How much of the day" options={PARTS} {...bind('part')} />}
      {plan && <Banner status={plan.problem ? 'warning' : 'info'} role={plan.problem ? 'alert' : undefined} title={plan.problem ?? `This takes ${formatHalves(plan.halves)}${plan.left === null ? '' : `, and leaves you ${formatHalves(plan.left)}`}.`} />}
      {kind?.needsPaper && <PaperInput value={paper} onChange={setPaper} isOptional />}
      <TextArea label="Note for your manager" isOptional rows={2} {...bind('reason')} />
    </FormDialog>
  );
}
