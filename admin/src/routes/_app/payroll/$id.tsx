import {useState} from 'react';
import {createFileRoute, useRouter} from '@tanstack/react-router';
import {z} from 'zod';
import {useImperativeAlertDialog} from '@astryxdesign/core/AlertDialog';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {Grid} from '@astryxdesign/core/Grid';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {Layout, LayoutContent, LayoutFooter} from '@astryxdesign/core/Layout';
import {HStack, VStack} from '@astryxdesign/core/Stack';
import {proportional} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {dayAt, formatDay, formatMonth} from '../../../lib/dates';
import {formatSen, type Sen} from '../../../lib/money';
import {EXPORTS} from '../../../payroll/exports';
import {addPayrollItem, discardPayroll, finalisePayroll, getPayroll, removePayrollItem, reopenPayroll, setPayOn} from '../../../payroll/functions';
import {ADDED_KINDS, itemRule, type AddedKind} from '../../../payroll/items';
import type {PayrollView} from '../../../payroll/payroll.server';
import {SlipView} from '../../../payroll/SlipView';
import {useAction} from '../../../ui/action';
import {Choice, DayInput, FormDialog, MoneyInput, useValues} from '../../../ui/form';
import {DataTable, type Column} from '../../../ui/DataTable';
import {Page, Part} from '../../../ui/Page';
import {Money} from '../../../ui/show';

export const Route = createFileRoute('/_app/payroll/$id')({
  /** Whose payslip is open. In the address, so Back closes it. */
  validateSearch: z.object({slip: z.string().optional().catch(undefined)}),
  loader: ({params}) => getPayroll({data: params}),
  component: PayrollPage,
});

type Entry = PayrollView['entries'][number];

function PayrollPage() {
  const payroll = Route.useLoaderData();
  const {id, month, state, payOn, entries, totals, notices} = payroll;
  const router = useRouter();
  const {isBusy, run} = useAction();
  const confirm = useImperativeAlertDialog();
  const {slip: openId} = Route.useSearch();
  const closeSlip = () => void router.navigate({to: '/payroll/$id', params: {id}, search: {}, resetScroll: false});
  const [adding, setAdding] = useState<string | null>(null);
  const [isDating, setIsDating] = useState(false);
  const isDraft = state === 'draft';
  const opened = entries.find(({employeeId}) => employeeId === openId);
  const isBlocked = [...notices, ...entries.flatMap((entry) => entry.notices)].some(({level}) => level === 'stop');
  const ask = (title: string, description: string, actionLabel: string, work: () => Promise<unknown>, done: string, isDestructive = false) =>
    confirm.show({title, description, actionLabel, actionVariant: isDestructive ? 'destructive' : 'primary', onAction: () => { confirm.hide(); void run(work, {done}); }});

  const columns: [Column<Entry>, ...Column<Entry>[]] = [
    {key: 'name', header: 'Name', width: proportional(2), renderCell: ({employeeId, person}) => <Link href={`/payroll/${id}?slip=${employeeId}`} color="primary" weight="medium">{person.fullName}</Link>},
    {key: 'gross', header: 'Gross', align: 'end', renderCell: ({slip}) => <Money sen={slip.gross} />},
    {key: 'epf', header: 'EPF', align: 'end', renderCell: ({slip}) => <Money sen={slip.epfEmployee} />},
    {key: 'socso', header: 'SOCSO, EIS', align: 'end', renderCell: ({slip}) => <Money sen={slip.socsoEmployee + slip.lindung24 + slip.eisEmployee} />},
    {key: 'pcb', header: 'PCB', align: 'end', renderCell: ({slip}) => <Money sen={slip.pcb} />},
    {key: 'net', header: 'Net pay', align: 'end', renderCell: ({slip}) => <Money sen={slip.net} isStrong />},
    {key: 'cost', header: 'Cost', align: 'end', renderCell: ({slip}) => <Money sen={slip.cost} />},
  ];
  return (
    <Page
      title={formatMonth(month)}
      description={isDraft ? `Draft. Worked out from the records as they are now. Pay day is ${formatDay(payOn)}.` : `Final${payroll.finalisedAt ? ` since ${formatDay(dayAt(new Date(payroll.finalisedAt)))}` : ''}${payroll.finalisedBy ? `, by ${payroll.finalisedBy}` : ''}. Pay day is ${formatDay(payOn)}.`}
      back={{href: '/payroll', label: 'Payroll'}}
      actions={
        isDraft ? (
          <>
            <MoreMenu label="More for this payroll" items={[{label: 'Change pay day', onClick: () => setIsDating(true)}, {label: 'Discard this draft', onClick: () => ask(`Discard ${formatMonth(month)}?`, 'Bonuses, claims and deductions you added to it are lost. Hours, leave and pay stay.', 'Discard', async () => { await discardPayroll({data: {id}}); await router.navigate({to: '/payroll'}); }, 'Draft discarded', true)}]} />
            <Button variant="primary" label="Finalise" isLoading={isBusy} isDisabled={isBlocked} onClick={() => ask(`Finalise ${formatMonth(month)}?`, `${entries.length} payslips, ${formatSen(totals.net)} net pay. Everyone is told theirs is ready, and the month’s hours lock.`, 'Finalise', () => finalisePayroll({data: {id, net: totals.net, cost: totals.cost}}), 'Final. Payslips are out.')} />
          </>
        ) : (
          payroll.canReopen && <Button label="Reopen" isLoading={isBusy} onClick={() => ask(`Reopen ${formatMonth(month)}?`, 'Its payslips are withdrawn until you finalise again. If wages or contributions were already paid, check the new figures against them.', 'Reopen', () => reopenPayroll({data: {id}}), 'It’s a draft again')} />
        )
      }>
      <Notices title="This can’t be finalised yet" status="error" lines={notices.filter(({level}) => level === 'stop')} />
      <Notices title={isDraft ? 'Check before you finalise' : 'Check these figures'} status="warning" lines={notices.filter(({level}) => level === 'check')} />
      <Grid columns={{minWidth: 160, max: 4}} gap={3}>
        <Figure label="Net pay to staff" value={totals.net} />
        <Figure label="EPF to pay" value={totals.epfEmployee + totals.epfEmployer} />
        <Figure label="SOCSO and EIS to pay" value={totals.socsoEmployee + totals.lindung24 + totals.socsoEmployer + totals.eisEmployee + totals.eisEmployer} />
        <Figure label="PCB to pay" value={totals.pcb + totals.cp38} />
      </Grid>
      <LookAt entries={entries} />
      {entries.length > 0 && (
        <Part title="Payslips" description={`${formatSen(totals.cost)} in total, with the company’s own contributions.`}>
          <DataTable rows={entries} columns={columns} idOf="employeeId" isCompact />
        </Part>
      )}
      {!isDraft && (
        <Part title="Files" description="Only the PCB file is in the official upload format. The rest are spreadsheets to work from.">
          <List hasDividers edge="flush">
            {EXPORTS.map(({id: file, label, hint}) => <ListItem key={file} label={label} description={hint} endContent={<Button size="sm" label="Download" aria-label={`Download ${label}`} href={`/files/payroll/${id}/${file}`} target="_blank" />} />)}
          </List>
        </Part>
      )}
      {opened && !adding && <SlipDialog entry={opened} payroll={payroll} onAdd={() => setAdding(opened.employeeId)} onClose={closeSlip} />}
      {adding && <ItemDialog payrollId={id} employeeId={adding} name={opened?.person.fullName ?? ''} onClose={() => setAdding(null)} />}
      {isDating && <PayDayDialog id={id} payOn={payOn} onClose={() => setIsDating(false)} />}
      {confirm.element}
    </Page>
  );
}

function Figure({label, value}: {label: string; value: Sen}) {
  return (
    <Card variant="muted" padding={4}>
      <VStack gap={1}>
        <Text color="secondary">{label}</Text>
        <Text type="large" weight="medium" hasTabularNumbers>{formatSen(value)}</Text>
      </VStack>
    </Card>
  );
}

/** One banner for everything of a kind, so two never stack. */
function Notices({title, status, lines}: {title: string; status: 'error' | 'warning'; lines: PayrollView['notices']}) {
  if (lines.length === 0) return null;
  return <Banner status={status} title={title} description={<VStack gap={1}>{lines.map(({text}) => <Text key={text} color="inherit">{text}</Text>)}</VStack>} />;
}

function LookAt({entries}: {entries: Entry[]}) {
  const lines = entries.flatMap(({employeeId, name, notices}) => notices.map((notice) => ({employeeId, name, ...notice})));
  if (lines.length === 0) return null;
  return (
    <Part title="Look at these first">
      <List hasDividers edge="flush">
        {lines.map(({employeeId, name, text, level}) => <ListItem key={`${employeeId}${text}`} label={name} description={<Text type="supporting" color="secondary">{level === 'stop' ? 'Fix before finalising: ' : ''}{text}</Text>} href={/overtime|shift/i.test(text) ? `/attendance/${employeeId}` : `/people/${employeeId}`} />)}
      </List>
    </Part>
  );
}

function SlipDialog({entry, payroll, onAdd, onClose}: {entry: Entry; payroll: PayrollView; onAdd: () => void; onClose: () => void}) {
  const {run, isBusy} = useAction();
  const added = payroll.items.filter(({employeeId}) => employeeId === entry.employeeId);
  const isDraft = payroll.state === 'draft';
  const close = (isOpen: boolean) => !isOpen && onClose();
  return (
    <Dialog isOpen width={520} onOpenChange={close}>
      <Layout
        header={<DialogHeader title={entry.person.fullName} subtitle={formatMonth(payroll.month)} onOpenChange={close} />}
        content={
          <LayoutContent>
            <VStack gap={5}>
              <SlipView slip={entry.slip} />
              {isDraft && added.length > 0 && (
                <List hasDividers edge="flush" header={<Text type="label" color="secondary">Added this month</Text>}>
                  {added.map(({id, label, amount}) => <ListItem key={id} label={label} description={formatSen(amount)} endContent={<Button size="sm" variant="ghost" label="Remove" isDisabled={isBusy} onClick={() => void run(() => removePayrollItem({data: {id}}), {done: `${label} removed`})} />} />)}
                </List>
              )}
            </VStack>
          </LayoutContent>
        }
        footer={
          <LayoutFooter>
            <HStack hAlign="end">{isDraft ? <Button label="Add a bonus, claim or deduction" onClick={onAdd} /> : <Button label="Open PDF" href={`/files/payroll/${payroll.id}/${entry.employeeId}`} target="_blank" />}</HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}

function ItemDialog({payrollId, employeeId, name, onClose}: {payrollId: string; employeeId: string; name: string; onClose: () => void}) {
  const {values, bind} = useValues({kind: 'bonus' as AddedKind, label: '', amount: 0 as Sen | null});
  return (
    <FormDialog onClose={onClose} title="Add to this month" subtitle={name} submit="Add" done="Added" isDisabled={!values.amount} onSubmit={() => addPayrollItem({data: {...values, amount: values.amount ?? 0, payrollId, employeeId}})}>
      <Choice label="What it is" options={ADDED_KINDS.map((kind) => ({value: kind, label: itemRule(kind).label, description: itemRule(kind).hint}))} {...bind('kind')} />
      <TextInput label="Name on the payslip" isOptional placeholder={itemRule(values.kind).label} {...bind('label')} />
      <MoneyInput label="Amount" {...bind('amount')} />
    </FormDialog>
  );
}

function PayDayDialog({id, payOn, onClose}: {id: string; payOn: string; onClose: () => void}) {
  const {values, bind} = useValues({payOn});
  return (
    <FormDialog onClose={onClose} title="Pay day" subtitle="By law, within seven days of the end of the month." submit="Save" done="Pay day changed" isDisabled={!values.payOn} onSubmit={() => setPayOn({data: {id, payOn: values.payOn}})}>
      <DayInput label="Wages are paid on" {...bind('payOn')} />
    </FormDialog>
  );
}
