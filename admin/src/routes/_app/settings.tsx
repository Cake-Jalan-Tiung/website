import {useState} from 'react';
import {createFileRoute, redirect, useRouter} from '@tanstack/react-router';
import {z} from 'zod';
import {Button} from '@astryxdesign/core/Button';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {List, ListItem} from '@astryxdesign/core/List';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {HStack, VStack} from '@astryxdesign/core/Stack';
import {Tab, TabList} from '@astryxdesign/core/TabList';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {getHolidays, removeHoliday, saveHoliday} from '../../calendar/functions';
import {changeCompany, getSettings, saveLeaveType, saveOutlet} from '../../company/functions';
import {dayAt, formatDay, formatShortDay, timeAt, yearOf} from '../../lib/dates';
import {getActivity} from '../../people/functions';
import {messageOf} from '../../lib/message';
import {useAction} from '../../ui/action';
import {DayInput, Fields, Form, FormDialog, useValues} from '../../ui/form';
import {Page, Part} from '../../ui/Page';

const TABS = [{value: 'company', label: 'Company'}, {value: 'leave', label: 'Leave'}, {value: 'holidays', label: 'Holidays'}, {value: 'activity', label: 'Activity'}] as const;
const tab = z.enum(['company', 'leave', 'holidays', 'activity']);

export const Route = createFileRoute('/_app/settings')({
  validateSearch: z.object({tab: tab.optional().catch(undefined), year: z.number().int().min(2020).max(2100).optional().catch(undefined)}),
  beforeLoad: ({context}) => {
    if (context.me.role !== 'owner') throw redirect({to: '/'});
  },
  loaderDeps: ({search}) => search,
  loader: async ({deps, context}) => {
    // In December the holidays someone comes to check are next year's.
    const {today} = context.me;
    const year = deps.year ?? yearOf(today) + (today.slice(5, 7) === '12' ? 1 : 0);
    const [settings, holidays, activity] = await Promise.all([getSettings(), getHolidays({data: {year}}), getActivity({data: {before: null}})]);
    return {settings, holidays, activity, year};
  },
  component: Settings,
});

type Loaded = Awaited<ReturnType<typeof getSettings>>;
type LeaveType = Loaded['leaveTypes'][number];
type Outlet = Loaded['outlets'][number];

function Settings() {
  const {settings, holidays, activity, year} = Route.useLoaderData();
  const {tab: shown = 'company'} = Route.useSearch();
  const router = useRouter();
  return (
    <Page title="Settings" width="reading">
      <TabList value={shown} hasDivider onChange={(next) => { const picked = tab.safeParse(next); if (picked.success) void router.navigate({to: '/settings', search: {tab: picked.data}}); }}>
        {TABS.map(({value, label}) => <Tab key={value} value={value} label={label} />)}
      </TabList>
      {shown === 'company' && <VStack gap={8}><CompanyForm company={settings.company} /><Outlets outlets={settings.outlets} /></VStack>}
      {shown === 'leave' && <LeavePolicy types={settings.leaveTypes} />}
      {shown === 'holidays' && <Holidays year={year} holidays={holidays} />}
      {shown === 'activity' && <Activity first={activity} />}
    </Page>
  );
}

function CompanyForm({company: {id: _id, ...company}}: {company: Loaded['company']}) {
  const {values, bind} = useValues(company);
  return (
    <Form submit="Save" done="Company saved" onSubmit={() => changeCompany({data: values})}>
      <VStack gap={8}>
        <Part title="Company" description="Payslips and tax files carry these.">
          <Fields>
            <TextInput label="Name" {...bind('name')} />
            <TextInput label="Registered name" {...bind('legalName')} />
            <TextInput label="Registration number" isOptional {...bind('registrationNo')} />
            <TextInput label="Employer tax number (E)" isOptional inputMode="numeric" {...bind('taxNo')} />
            <TextInput label="Employer EPF number" isOptional inputMode="numeric" {...bind('epfNo')} />
            <TextInput label="Employer SOCSO code" isOptional {...bind('socsoNo')} />
          </Fields>
          <TextArea label="Address" isOptional rows={2} {...bind('address')} />
        </Part>
        <Part title="Pay and time">
          <Fields>
            <NumberInput label="Pay day" description="Of the next month. By the 7th, by law" min={1} max={7} isIntegerOnly {...bind('payDay')} />
            <NumberInput label="Unpaid break" units="minutes" description="Taken off shifts longer than 5 hours" min={0} max={120} isIntegerOnly {...bind('breakMinutes')} />
            <NumberInput label="First year of leave records here" description="Nothing is carried over from before it" min={2020} max={2100} isIntegerOnly {...bind('leaveRecordsFrom')} />
          </Fields>
        </Part>
      </VStack>
    </Form>
  );
}

function Outlets({outlets}: {outlets: Outlet[]}) {
  const [editing, setEditing] = useState<Outlet | 'new' | null>(null);
  return (
    <Part title="Outlets" description="With a location set, a clock-in from far away is marked for managers. It is never refused." actions={<Button label="Add an outlet" onClick={() => setEditing('new')} />}>
      <List hasDividers edge="flush">
        {outlets.map((outlet) => <ListItem key={outlet.id} label={outlet.name} description={<Text type="supporting" color="secondary">{[outlet.address, outlet.lat === null ? 'No location set' : 'Location set'].filter(Boolean).join(' · ')}</Text>} endContent={<Button size="sm" label="Change" aria-label={`Change ${outlet.name}`} onClick={() => setEditing(outlet)} />} />)}
      </List>
      {editing && <OutletDialog outlet={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Part>
  );
}

function OutletDialog({outlet, onClose}: {outlet: Outlet | null; onClose: () => void}) {
  const {values, set, bind} = useValues({name: outlet?.name ?? '', address: outlet?.address ?? '', lat: outlet?.lat ?? null, lng: outlet?.lng ?? null});
  const [problem, setProblem] = useState<string | null>(null);
  const useHere = () =>
    navigator.geolocation.getCurrentPosition(({coords}) => { set('lat', coords.latitude); set('lng', coords.longitude); setProblem(null); }, () => setProblem('This device didn’t say where it is.'), {enableHighAccuracy: true, timeout: 15_000});
  return (
    <FormDialog onClose={onClose} title={outlet ? 'Change the outlet' : 'Add an outlet'} submit="Save" done="Outlet saved" onSubmit={() => saveOutlet({data: {...values, id: outlet?.id ?? null}})}>
      <TextInput label="Name" {...bind('name')} />
      <TextArea label="Address" isOptional rows={2} {...bind('address')} />
      <HStack gap={3} vAlign="center" wrap="wrap">
        <Button label="Use where I am now" onClick={useHere} />
        <Text color="secondary">{problem ?? (values.lat !== null && values.lng !== null ? `${values.lat.toFixed(5)}, ${values.lng.toFixed(5)}` : 'Stand in the shop, then tap.')}</Text>
      </HStack>
    </FormDialog>
  );
}

const describeTiers = ({tiers, isPaid}: LeaveType): string => (tiers === null ? 'No yearly limit' : Math.max(...tiers) === 0 ? 'Only the days you add for someone' : tiers[0] === tiers[2] ? `${tiers[0]} days a year` : `${tiers.join(', ')} days a year with service`) + (isPaid ? '' : ', unpaid');

function LeavePolicy({types}: {types: LeaveType[]}) {
  const [editing, setEditing] = useState<LeaveType | 'new' | null>(null);
  return (
    <Part title="Kinds of leave" description="Annual, sick, hospital, maternity and paternity leave start at the least the Employment Act allows. You can give more." actions={<Button label="Add a kind" onClick={() => setEditing('new')} />}>
      <List hasDividers edge="flush">
        {types.map((type) => <ListItem key={type.id} label={type.name} description={describeTiers(type)} endContent={<Button size="sm" label="Change" aria-label={`Change ${type.name}`} onClick={() => setEditing(type)} />} />)}
      </List>
      {editing && <LeaveTypeDialog type={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Part>
  );
}

function LeaveTypeDialog({type, onClose}: {type: LeaveType | null; onClose: () => void}) {
  const {values, bind} = useValues({
    name: type?.name ?? '', hint: type?.hint ?? '', isPaid: type?.isPaid ?? true, isEarnedMonthly: type?.isEarnedMonthly ?? false, carriesOver: type?.carriesOver ?? false, needsPaper: type?.needsPaper ?? false,
    hasLimit: type ? type.tiers !== null : true, early: type?.tiers?.[0] ?? 0, middle: type?.tiers?.[1] ?? 0, late: type?.tiers?.[2] ?? 0,
  });
  const {hasLimit, early, middle, late, ...rest} = values;
  return (
    <FormDialog onClose={onClose} title={type ? `Change ${type.name.toLowerCase()}` : 'Add a kind of leave'} submit="Save" done="Leave policy saved" onSubmit={() => saveLeaveType({data: {...rest, id: type?.id ?? null, tiers: hasLimit ? [early, middle, late] : null}})}>
      <TextInput label="Name" {...bind('name')} />
      <TextInput label="What staff read when they pick it" isOptional {...bind('hint')} />
      <CheckboxInput label="Has a yearly limit" {...bind('hasLimit')} />
      {hasLimit && (
        <>
          <NumberInput label="Under 2 years of service" units="days" min={0} max={366} {...bind('early')} />
          <NumberInput label="2 to 5 years" units="days" min={0} max={366} {...bind('middle')} />
          <NumberInput label="5 years or more" units="days" min={0} max={366} {...bind('late')} />
        </>
      )}
      <CheckboxInput label="Paid" {...bind('isPaid')} />
      <CheckboxInput label="Earned month by month in the first year" {...bind('isEarnedMonthly')} />
      <CheckboxInput label="Unused days carry over" {...bind('carriesOver')} />
      <CheckboxInput label="Needs a paper, such as an MC" {...bind('needsPaper')} />
    </FormDialog>
  );
}

function Holidays({year, holidays}: {year: number; holidays: Awaited<ReturnType<typeof getHolidays>>}) {
  const {run} = useAction();
  const [isAdding, setIsAdding] = useState(false);
  return (
    <Part
      title={`Public holidays in ${year}`}
      description="Payroll pays these days, and work on them at the holiday rate. Dates that follow the moon can still move: change them when the government confirms."
      actions={<><Button variant="ghost" label={String(year - 1)} href={`/settings?tab=holidays&year=${year - 1}`} /><Button variant="ghost" label={String(year + 1)} href={`/settings?tab=holidays&year=${year + 1}`} /><Button label="Add a holiday" onClick={() => setIsAdding(true)} /></>}>
      {holidays.length === 0 ? (
        <Text color="secondary">None entered. Payroll treats every day of {year} as ordinary until you add them.</Text>
      ) : (
        <List hasDividers edge="flush">
          {holidays.map(({day, name, isTentative}) => <ListItem key={day} label={name} description={`${formatDay(day)}${isTentative ? ' · may still move' : ''}`} endContent={<Button size="sm" variant="ghost" label="Remove" aria-label={`Remove ${name}`} onClick={() => void run(() => removeHoliday({data: {day}}), {done: `${name} removed`})} />} />)}
        </List>
      )}
      {isAdding && <HolidayDialog year={year} onClose={() => setIsAdding(false)} />}
    </Part>
  );
}

function HolidayDialog({year, onClose}: {year: number; onClose: () => void}) {
  const {values, bind} = useValues({day: '', name: '', isTentative: false});
  return (
    <FormDialog onClose={onClose} title="Add a holiday" submit="Add" done="Holiday added" isDisabled={!values.day} onSubmit={() => saveHoliday({data: values})}>
      <DayInput label="Day" min={`${year}-01-01`} max={`${year}-12-31`} {...bind('day')} />
      <TextInput label="Name" {...bind('name')} />
      <CheckboxInput label="The date may still move" {...bind('isTentative')} />
    </FormDialog>
  );
}

type Log = Awaited<ReturnType<typeof getActivity>>;

function Activity({first}: {first: Log}) {
  const [older, setOlder] = useState<Log[]>([]);
  const [state, setState] = useState<{isBusy: boolean; problem: string | null}>({isBusy: false, problem: null});
  const pages = [first, ...older];
  const next = pages.at(-1)?.next ?? null;
  const more = async () => {
    setState({isBusy: true, problem: null});
    try {
      const page = await getActivity({data: {before: next}});
      setOlder((current) => [...current, page]);
      setState({isBusy: false, problem: null});
    } catch (error) {
      setState({isBusy: false, problem: messageOf(error)});
    }
  };
  return (
    <Part title="Activity" description="Who changed what. It can’t be edited.">
      <List hasDividers edge="flush" density="compact">
        {pages.flatMap(({rows}) => rows).map(({id, at, action, by}) => <ListItem key={id} label={<Text>{action}</Text>} description={`${by}, ${formatShortDay(dayAt(at))} at ${timeAt(at)}`} />)}
      </List>
      {state.problem && <Text color="secondary">{state.problem}</Text>}
      {next !== null && <HStack hAlign="center"><Button label="Show older" isLoading={state.isBusy} onClick={() => void more()} /></HStack>}
    </Part>
  );
}
