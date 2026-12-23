import {useState} from 'react';
import {createFileRoute} from '@tanstack/react-router';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {List, ListItem} from '@astryxdesign/core/List';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {ROLE_LABELS} from '../../../auth/roles';
import {addMonths, formatDay, formatMonth, monthOf, yearOf, type Month} from '../../../lib/dates';
import {formatSen, type Sen} from '../../../lib/money';
import {ADDED_KINDS, itemRule, type AddedKind} from '../../../payroll/items';
import {RELIEFS, type ReliefId} from '../../../payroll/statutory/pcb';
import {Details} from '../../../people/Details';
import {addMonthlyItem, addTaxRelief, changePay, endMonthlyItem, getPerson, getTax, removeTaxRelief, sendInvite, setLeaving, setSignIn, setTaxOpening} from '../../../people/functions';
import type {Person} from '../../../people/people.server';
import {useAction} from '../../../ui/action';
import {Choice, DayInput, FormDialog, MoneyInput, monthOptions, useValues} from '../../../ui/form';
import {Page, Part} from '../../../ui/Page';
import {Money} from '../../../ui/show';

export const Route = createFileRoute('/_app/people/$id/')({
  loader: async ({params: {id}, context: {me}}) => {
    const [person, tax] = await Promise.all([getPerson({data: {id}}), me.role === 'owner' ? getTax({data: {id, year: yearOf(me.today)}}) : null]);
    return {person, tax};
  },
  component: PersonPage,
});

type Tax = NonNullable<Awaited<ReturnType<typeof getTax>>>;
type Open = 'pay' | 'item' | 'opening' | 'relief' | 'leaving' | null;

function PersonPage() {
  const {me} = Route.useRouteContext();
  const {person, tax} = Route.useLoaderData();
  const {run} = useAction();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const isOwner = me.role === 'owner';
  const thisMonth = monthOf(me.today);
  const openMonth = person.private?.openMonth ?? thisMonth;
  return (
    <Page
      title={person.fullName}
      description={`${person.position} · ${person.canSignIn ? ROLE_LABELS[person.role] : 'Can’t sign in'}`}
      back={{href: '/people', label: 'People'}}
      width="reading"
      actions={
        <>
          <Button label="Hours" href={`/attendance/${person.id}`} />
          {isOwner && (
            <>
              <Button label="Change details" href={`/people/${person.id}/edit`} />
              <MoreMenu
                label={`More for ${person.name}`}
                items={[
                  {label: 'Email the way in again', isDisabled: !person.canSignIn, onClick: () => void run(() => sendInvite({data: {id: person.id}}), {done: 'Email sent'})},
                  {label: person.canSignIn ? 'Stop them signing in' : 'Let them sign in', onClick: () => void run(() => setSignIn({data: {id: person.id, canSignIn: !person.canSignIn}}), {done: person.canSignIn ? 'They’re signed out everywhere' : 'They can sign in again'})},
                  {label: person.leftOn ? 'Change their last day' : 'They’re leaving', onClick: () => setOpen('leaving')},
                ]}
              />
            </>
          )}
        </>
      }>
      {person.leftOn && <Banner status="info" title={person.leftOn < me.today ? `Left on ${formatDay(person.leftOn)}` : `Last day is ${formatDay(person.leftOn)}`} description={person.canSignIn ? 'They can still sign in to fetch their payslips.' : undefined} />}
      {isOwner && person.private && <Pay own={person.private} month={thisMonth} onOpen={setOpen} />}
      <Details person={person} />
      {isOwner && tax && <TaxPart tax={tax} year={yearOf(me.today)} onOpen={setOpen} />}
      {open === 'pay' && <PayDialog person={person} month={openMonth} onClose={close} />}
      {open === 'item' && <ItemDialog employeeId={person.id} month={openMonth} onClose={close} />}
      {open === 'opening' && tax && <OpeningDialog employeeId={person.id} year={yearOf(me.today)} opening={tax.opening} onClose={close} />}
      {open === 'relief' && <ReliefDialog employeeId={person.id} month={openMonth} onClose={close} />}
      {open === 'leaving' && <LeavingDialog person={person} onClose={close} />}
    </Page>
  );
}

function Pay({own, month, onOpen}: {own: NonNullable<Person['private']>; month: Month; onOpen: (open: Open) => void}) {
  const {run} = useAction();
  const current = own.rates.find(({from}) => monthOf(from) <= month) ?? own.rates.at(-1);
  const items = own.items.filter(({toMonth}) => toMonth === null || toMonth >= month);
  return (
    <Part title="Pay" actions={<><Button label="Add a monthly item" variant="ghost" onClick={() => onOpen('item')} /><Button label="Change pay" onClick={() => onOpen('pay')} /></>}>
      <List hasDividers edge="flush">
        {own.rates.map(({id, from, basis, amount, note}) => (
          <ListItem key={id} label={`${basis === 'monthly' ? 'Basic pay a month' : 'Pay an hour'}${id === current?.id ? '' : monthOf(from) > month ? ' (coming)' : ' (before)'}`} description={[`From ${formatMonth(monthOf(from))}`, note].filter(Boolean).join(' · ')} endContent={<Money sen={amount} isStrong={id === current?.id} />} />
        ))}
        {items.map(({id, kind, label, amount, fromMonth, toMonth}) => (
          <ListItem
            key={id}
            label={label}
            description={`${itemRuleLabel(kind)} every month from ${formatMonth(fromMonth)}${toMonth ? ` to ${formatMonth(toMonth)}` : ''}`}
            endContent={<><Money sen={amount} /><Button size="sm" variant="ghost" label="End" tooltip="Months already paid keep it" onClick={() => void run(() => endMonthlyItem({data: {id}}), {done: `${label} ended`})} /></>}
          />
        ))}
      </List>
    </Part>
  );
}
const KIND_OPTIONS = ADDED_KINDS.map((kind) => ({value: kind, label: itemRule(kind).label, description: itemRule(kind).hint}));
const itemRuleLabel = (kind: string): string => (KIND_OPTIONS.find(({value}) => value === kind) ? itemRule(KIND_OPTIONS.find(({value}) => value === kind)?.value ?? 'allowance').label : kind);

function PayDialog({person, month, onClose}: {person: Person; month: Month; onClose: () => void}) {
  const latest = person.private?.rates[0];
  const {values, bind} = useValues({basis: latest?.basis ?? 'monthly', amount: (latest?.amount ?? 0) as Sen | null, fromMonth: month, note: ''});
  return (
    <FormDialog onClose={onClose} title={`Change ${person.name}’s pay`} subtitle="It applies from the first of the month you pick." submit="Save" done="Pay changed" isDisabled={!values.amount} onSubmit={() => changePay({data: {...values, amount: values.amount ?? 0, employeeId: person.id}})}>
      <Choice label="Paid by" options={[{value: 'monthly', label: 'The month'}, {value: 'hourly', label: 'The hour'}]} {...bind('basis')} />
      <MoneyInput label={values.basis === 'monthly' ? 'Basic pay a month' : 'Pay an hour'} {...bind('amount')} />
      <Choice label="From" options={monthOptions(addMonths(month, 3), 16)} {...bind('fromMonth')} />
      <TextInput label="Note" isOptional placeholder="Yearly raise" {...bind('note')} />
    </FormDialog>
  );
}

function ItemDialog({employeeId, month, onClose}: {employeeId: string; month: Month; onClose: () => void}) {
  const {values, bind} = useValues({kind: 'allowance' as AddedKind, label: '', amount: 0 as Sen | null, fromMonth: month, toMonth: ''});
  return (
    <FormDialog onClose={onClose} title="Add a monthly item" subtitle="It goes into every payroll until it ends." submit="Add" done="Added" isDisabled={!values.amount} onSubmit={() => addMonthlyItem({data: {...values, employeeId, amount: values.amount ?? 0, toMonth: values.toMonth || null}})}>
      <Choice label="What it is" options={KIND_OPTIONS} {...bind('kind')} />
      <TextInput label="Name on the payslip" isOptional placeholder={itemRule(values.kind).label} {...bind('label')} />
      <MoneyInput label="Amount a month" {...bind('amount')} />
      <Choice label="First month" options={monthOptions(addMonths(month, 3), 7)} {...bind('fromMonth')} />
      <Choice label="Last month" options={[{value: '', label: 'No end'}, ...monthOptions(addMonths(month, 36), 40).toReversed()]} {...bind('toMonth')} />
    </FormDialog>
  );
}

function TaxPart({tax: {opening, reliefs}, year, onOpen}: {tax: Tax; year: number; onOpen: (open: Open) => void}) {
  const {run} = useAction();
  return (
    <Part title={`Tax in ${year}`} description="What PCB needs besides their payslips here." actions={<><Button label="Add a relief" variant="ghost" onClick={() => onOpen('relief')} /><Button label="Earlier pay" onClick={() => onOpen('opening')} /></>}>
      {!opening && reliefs.length === 0 ? (
        <Text color="secondary">Nothing added. If they were paid earlier this year, here or elsewhere, enter it so their PCB comes out right.</Text>
      ) : (
        <List hasDividers edge="flush">
          {opening && <ListItem label="Paid earlier this year" description={`EPF ${formatSen(opening.epf)}, PCB ${formatSen(opening.pcb)}`} endContent={<Money sen={opening.pay} />} />}
          {reliefs.map(({id, relief, month, amount}) => (
            <ListItem key={id} label={RELIEFS.find((entry) => entry.id === relief)?.label ?? relief} description={formatMonth(month)} endContent={<><Money sen={amount} /><Button size="sm" variant="ghost" label="Remove" onClick={() => void run(() => removeTaxRelief({data: {id}}), {done: 'Relief removed'})} /></>} />
          ))}
        </List>
      )}
    </Part>
  );
}

function OpeningDialog({employeeId, year, opening, onClose}: {employeeId: string; year: number; opening: Tax['opening']; onClose: () => void}) {
  type Figures = Record<'pay' | 'epf' | 'pcb' | 'zakat' | 'reliefs', Sen | null>;
  const {values, bind} = useValues<Figures>({pay: opening?.pay ?? 0, epf: opening?.epf ?? 0, pcb: opening?.pcb ?? 0, zakat: opening?.zakat ?? 0, reliefs: opening?.reliefs ?? 0});
  const isWrong = Object.values(values).includes(null);
  return (
    <FormDialog onClose={onClose} title={`Pay earlier in ${year}`} subtitle="Everything before their first payroll in Sarang: from their TP3 form, or your own earlier payslips." submit="Save" done="Saved" isDisabled={isWrong} onSubmit={() => setTaxOpening({data: {employeeId, year, pay: values.pay ?? 0, epf: values.epf ?? 0, pcb: values.pcb ?? 0, zakat: values.zakat ?? 0, reliefs: values.reliefs ?? 0}})}>
      <MoneyInput label="Taxable pay" {...bind('pay')} />
      <MoneyInput label="Their EPF" {...bind('epf')} />
      <MoneyInput label="PCB taken" {...bind('pcb')} />
      <MoneyInput label="Zakat" isOptional {...bind('zakat')} />
      <MoneyInput label="Reliefs claimed" isOptional {...bind('reliefs')} />
    </FormDialog>
  );
}

function ReliefDialog({employeeId, month, onClose}: {employeeId: string; month: Month; onClose: () => void}) {
  const {values, bind} = useValues({relief: 'medical' as ReliefId, amount: 0 as Sen | null, month});
  const limit = RELIEFS.find(({id}) => id === values.relief)?.limit ?? 0;
  return (
    <FormDialog onClose={onClose} title="Add a tax relief" subtitle="From their TP1 form. It lowers the PCB of the month you pick." submit="Add" done="Relief added" isDisabled={!values.amount} onSubmit={() => addTaxRelief({data: {...values, amount: values.amount ?? 0, employeeId}})}>
      <Choice label="Relief" options={RELIEFS.map(({id, label}) => ({value: id, label}))} {...bind('relief')} />
      <MoneyInput label="Amount" description={`Up to ${formatSen(limit)} a year`} {...bind('amount')} />
      <Choice label="Month" options={monthOptions(addMonths(month, 1), 6)} {...bind('month')} />
    </FormDialog>
  );
}

function LeavingDialog({person, onClose}: {person: Person; onClose: () => void}) {
  const {values, bind} = useValues({leftOn: person.leftOn ?? ''});
  return (
    <FormDialog onClose={onClose} title={`${person.name}’s last day`} subtitle="Their last pay covers the days up to it. Clear it if they’re staying." submit="Save" done="Saved" onSubmit={() => setLeaving({data: {employeeId: person.id, leftOn: values.leftOn || null}})}>
      <DayInput label="Last day" isOptional min={person.joinedOn} {...bind('leftOn')} />
    </FormDialog>
  );
}
