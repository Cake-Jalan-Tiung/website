import {useState} from 'react';
import {createFileRoute, useRouter} from '@tanstack/react-router';
import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Link} from '@astryxdesign/core/Link';
import {Text} from '@astryxdesign/core/Text';
import {addMonths, formatDay, formatMonth, type Month} from '../../../lib/dates';
import {getPayrolls, startPayroll} from '../../../payroll/functions';
import {Choice, FormDialog, monthOptions, useValues} from '../../../ui/form';
import {useAction} from '../../../ui/action';
import {DataTable, type Column} from '../../../ui/DataTable';
import {Page} from '../../../ui/Page';
import {Money, State} from '../../../ui/show';

export const Route = createFileRoute('/_app/payroll/')({loader: () => getPayrolls(), component: Payrolls});

function Payrolls() {
  const {payrolls, next, canPickMonth, current} = Route.useLoaderData();
  const router = useRouter();
  const {isBusy, run} = useAction();
  const [isPicking, setIsPicking] = useState(false);
  const start = async (month: Month) => {
    const id = await startPayroll({data: {month}});
    await router.navigate({to: '/payroll/$id', params: {id}});
  };
  const action = next && next <= addMonths(current, 1) && <Button variant="primary" label={canPickMonth ? 'Start the first payroll' : `Start ${formatMonth(next)}`} isLoading={isBusy} onClick={() => (canPickMonth ? setIsPicking(true) : void run(() => start(next)))} />;
  type Row = (typeof payrolls)[number];
  const columns: [Column<Row>, ...Column<Row>[]] = [
    {key: 'month', header: 'Month', renderCell: ({id, month}) => <Link href={`/payroll/${id}`} color="primary" weight="medium">{formatMonth(month)}</Link>},
    {key: 'state', header: 'State', renderCell: ({state}) => (state === 'final' ? <State variant="success" label="Final" /> : <State variant="warning" label="Draft" />)},
    {key: 'payOn', header: 'Pay day', renderCell: ({payOn}) => <Text textWrap="nowrap">{formatDay(payOn)}</Text>},
    {key: 'people', header: 'People', align: 'end', renderCell: ({state, people}) => (state === 'final' ? <Text hasTabularNumbers>{people}</Text> : null)},
    {key: 'net', header: 'Net pay', align: 'end', renderCell: ({totals}) => (totals ? <Money sen={totals.net} /> : null)},
    {key: 'cost', header: 'Total cost', align: 'end', renderCell: ({totals}) => (totals ? <Money sen={totals.cost} /> : null)},
  ];
  return (
    <Page title="Payroll" actions={payrolls.length > 0 && action}>
      {payrolls.length === 0 ? <EmptyState title="No payroll yet" description="Pick the first month to run here. Hours, leave, EPF, SOCSO, EIS and PCB are worked out for you." actions={action || undefined} /> : <DataTable rows={payrolls} columns={columns} idOf="id" />}
      {isPicking && <FirstMonthDialog current={current} onStart={start} onClose={() => setIsPicking(false)} />}
    </Page>
  );
}

function FirstMonthDialog({current, onStart, onClose}: {current: Month; onStart: (month: Month) => Promise<void>; onClose: () => void}) {
  const {values, bind} = useValues({month: current});
  return (
    <FormDialog onClose={onClose} title="The first month to run" subtitle="Months follow one another from here. Pay from earlier this year goes under each person’s tax." submit="Start" onSubmit={() => onStart(values.month)}>
      <Choice label="Month" options={monthOptions(addMonths(current, 1), 13)} {...bind('month')} />
    </FormDialog>
  );
}
