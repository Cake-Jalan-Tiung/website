// A month of someone's hours. Their own page and their manager's show the same thing; only the manager's can change it.
import {useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {Banner} from '@astryxdesign/core/Banner';
import {Card} from '@astryxdesign/core/Card';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {HStack, VStack} from '@astryxdesign/core/Stack';
import {pixel, proportional, Table, type TableColumn} from '@astryxdesign/core/Table';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {firstOf, formatMinutes, formatMonth, weekday} from '../lib/dates';
import {formatHalves} from '../leave/rules';
import {usePhone} from '../ui/DataTable';
import {useAction} from '../ui/action';
import {ClockTimeInput, DayInput, FormDialog, NumberField, useValues} from '../ui/form';
import {State} from '../ui/show';
import type {Timesheet} from './attendance.server';
import {decideOvertime, removeShift, saveShift} from './functions';

type Day = Timesheet['days'][number];
type ShiftValues = {id: string | null; day: string; from: string; to: string; breakMinutes: number; note: string};
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function TimesheetView({sheet, today, breakMinutes = 60}: {sheet: Timesheet; today: string; breakMinutes?: number}) {
  const {canEdit, days, employeeId, month} = sheet;
  const {run} = useAction();
  const [editing, setEditing] = useState<ShiftValues | null>(null);
  const [deciding, setDeciding] = useState<Day | null>(null);
  // A phone has no room for four columns: the last two go under the hours.
  const isPhone = usePhone();
  const start = today.startsWith(month) ? today : firstOf(month);

  const add = (day: string) => setEditing({id: null, day, from: '08:00', to: '17:00', breakMinutes, note: ''});

  const overtimeOf = (day: Day) =>
    day.extra === 0 ? null : day.allowed === null ? (
      canEdit ? <Button size="sm" label={`Decide on ${formatMinutes(day.extra)}`} onClick={() => setDeciding(day)} /> : <State variant="warning" label={`${formatMinutes(day.extra)} waiting`} />
    ) : (
      <HStack gap={1} vAlign="center">
        <State variant={day.allowed ? 'success' : 'neutral'} label={day.allowed ? `${formatMinutes(day.allowed)} approved` : 'Not approved'} />
        {canEdit && <Button size="sm" variant="ghost" label="Change" onClick={() => setDeciding(day)} />}
      </HStack>
    );

  const columns: TableColumn<Day>[] = [
    {key: 'day', header: 'Day', width: pixel(88), renderCell: ({day}) => <Text textWrap="nowrap">{SHORT_DAYS[weekday(day)]} {Number(day.slice(8))}</Text>},
    {
      key: 'shifts',
      header: 'Hours',
      width: proportional(3),
      renderCell: (day) =>
        day.shifts.length === 0 ? (
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Note day={day} />
            {canEdit && day.isMissing && <Button size="sm" variant="ghost" label="Add hours" aria-label={`Add hours on ${day.day}`} onClick={() => add(day.day)} />}
          </HStack>
        ) : (
          <VStack gap={1}>
            {day.shifts.map((shift) => (
              <VStack key={shift.id} gap={0}>
                <HStack gap={1} vAlign="center">
                  <Text hasTabularNumbers textWrap="nowrap">{shift.in} to {shift.out ?? 'now'}</Text>
                  {canEdit && (
                    <MoreMenu
                      size="sm"
                      label={`Change ${shift.in} on ${day.day}`}
                      items={[
                        {label: shift.out ? 'Correct the times' : 'Enter when it ended', onClick: () => setEditing({id: shift.id, day: day.day, from: shift.in, to: shift.out ?? '', breakMinutes: shift.breakMinutes, note: ''})},
                        {label: 'Remove', onClick: () => void run(() => removeShift({data: {id: shift.id}}), {done: 'Shift removed'})},
                      ]}
                    />
                  )}
                </HStack>
                {shift.isEdited && <Text type="supporting" color="secondary">Entered by a manager: {shift.note}</Text>}
                {shift.isFar && shift.distance !== null && <Text type="supporting" color="secondary">{shift.distance >= 1000 ? `${(shift.distance / 1000).toFixed(1)} km` : `${shift.distance} m`} from the shop</Text>}
              </VStack>
            ))}
            <Note day={day} />
            {isPhone && <Text color="secondary">{formatMinutes(day.worked)} worked</Text>}
            {isPhone && overtimeOf(day)}
          </VStack>
        ),
    },
    {key: 'worked', header: 'Worked', width: pixel(104), align: 'end', renderCell: ({worked}) => <Text hasTabularNumbers textWrap="nowrap">{worked ? formatMinutes(worked) : ''}</Text>},
    {
      key: 'extra',
      header: 'Overtime',
      width: proportional(2),
      renderCell: overtimeOf,
    },
  ];

  return (
    <VStack gap={4}>
      {sheet.isLocked && <Banner status="info" title={`${formatMonth(month)}’s payroll is final, so these hours can’t change.`} />}
      <HStack gap={3} wrap="wrap" vAlign="center" hAlign="between">
        <Text color="secondary">{sheet.worked ? `${formatMinutes(sheet.worked)} worked` : 'No hours yet'}{sheet.undecided > 0 ? `, ${formatMinutes(sheet.undecided)} of overtime waiting` : ''}</Text>
        {canEdit && <Button label="Add a shift" onClick={() => add(start)} />}
      </HStack>
      {isPhone ? <Table data={days} columns={columns.slice(0, 2)} idKey="day" density="compact" /> : <Card padding={4}><Table data={days} columns={columns} idKey="day" density="balanced" /></Card>}
      {editing && <ShiftDialog initial={editing} employeeId={employeeId} today={today} onClose={() => setEditing(null)} />}
      {deciding && <OvertimeDialog day={deciding} employeeId={employeeId} onClose={() => setDeciding(null)} />}
    </VStack>
  );
}

/** What kind of day it was, when that explains it. */
function Note({day: {kind, holiday, leave, isMissing}}: {day: Day}) {
  if (isMissing) return <State variant="warning" label="Nothing recorded" />;
  const words = [holiday, leave && `${leave.name}${leave.halves === 1 ? `, ${formatHalves(1)}` : ''}`, kind === 'rest' && 'Rest day', kind === 'off' && 'Day off'].filter(Boolean).join(' · ');
  return words ? <Text color="secondary">{words}</Text> : null;
}

function ShiftDialog({initial, employeeId, today, onClose}: {initial: ShiftValues; employeeId: string; today: string; onClose: () => void}) {
  const {values, bind} = useValues(initial);
  return (
    <FormDialog onClose={onClose} title={initial.id ? 'Correct a shift' : 'Add a shift'} subtitle="They are told what changed and why." submit="Save" done="Hours saved" isDisabled={!values.day || !values.from || !values.to} onSubmit={() => saveShift({data: {...values, employeeId, to: values.to || null}})}>
      <DayInput label="Day it started" max={today} {...bind('day')} />
      <ClockTimeInput label="Started" {...bind('from')} />
      <ClockTimeInput label="Finished" description="A time before the start means the next morning." {...bind('to')} />
      <NumberField label="Unpaid break" units="minutes" min={0} max={240} isIntegerOnly description="Taken off when the shift is longer than 5 hours." {...bind('breakMinutes')} />
      <TextInput label="Why" placeholder="Forgot to clock out" {...bind('note')} />
    </FormDialog>
  );
}

function OvertimeDialog({day, employeeId, onClose}: {day: Day; employeeId: string; onClose: () => void}) {
  const {values, bind} = useValues({minutes: day.allowed ?? day.extra});
  const rate = day.kind === 'rest' ? 'double' : day.kind === 'holiday' ? 'triple' : 'one and a half times';
  return (
    <FormDialog onClose={onClose} title="Overtime" subtitle={`They worked ${formatMinutes(day.extra)} past their normal hours. Approved minutes are paid at ${rate}.`} submit={values.minutes ? `Approve ${formatMinutes(values.minutes)}` : 'Don’t approve'} done="Overtime decided" onSubmit={() => decideOvertime({data: {employeeId, day: day.day, minutes: values.minutes}})}>
      <NumberField label="Minutes to pay" units="minutes" min={0} max={day.extra} isIntegerOnly description="Enter 0 to turn it down." {...bind('minutes')} />
    </FormDialog>
  );
}
