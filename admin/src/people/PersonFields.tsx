// The staff record as a form, used to add someone and to change them.
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {CheckboxList, CheckboxListItem} from '@astryxdesign/core/CheckboxList';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {VStack} from '@astryxdesign/core/Stack';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {birthdayFromIc, type Day} from '../lib/dates';
import {Choice, DayInput, Fields, useValues} from '../ui/form';
import {Part} from '../ui/Page';
import type {PersonInput} from './input';
import {EMPLOYMENT_OPTIONS, ROLE_OPTIONS, SOCSO_OPTIONS, STATUS_OPTIONS, TAX_OPTIONS, WEEKDAYS} from './labels';

type Bound = ReturnType<typeof useValues<PersonInput>>;

export function PersonFields({form: {values, set, bind}, outlets, today}: {form: Bound; outlets: {id: string; name: string}[]; today: Day}) {
  const setIdentity = (identityNo: string) => {
    set('identityNo', identityNo);
    const birthday = values.status === 'foreign' ? null : birthdayFromIc(identityNo, today);
    if (birthday && !values.dateOfBirth) set('dateOfBirth', birthday);
  };
  const isForeign = values.status === 'foreign';
  return (
    <VStack gap={8}>
      <Part title="Who they are">
        <Fields>
          <TextInput label="Full name" description="As on their IC or passport" {...bind('fullName')} />
          <TextInput label="What people call them" isOptional {...bind('preferredName')} />
          <TextInput label="Email" type="email" autoComplete="off" data-1p-ignore data-lpignore="true" data-bwignore description="They sign in with it" {...bind('email')} />
          <TextInput label="Phone" type="tel" isOptional {...bind('phone')} />
          <Choice label="Nationality" options={STATUS_OPTIONS} {...bind('status')} />
          <TextInput label={isForeign ? 'Passport number' : 'IC number'} value={values.identityNo} onChange={setIdentity} />
          {isForeign && <TextInput label="Passport country" description="Two letters, such as ID or BD" {...bind('passportCountry')} />}
          <DayInput label="Date of birth" description="Sets their EPF, SOCSO and EIS rates" {...bind('dateOfBirth')} />
        </Fields>
        <TextArea label="Home address" isOptional rows={2} {...bind('address')} />
        <Fields>
          <TextInput label="Emergency contact" isOptional {...bind('emergencyName')} />
          <TextInput label="Emergency phone" type="tel" isOptional {...bind('emergencyPhone')} />
        </Fields>
      </Part>
      <Part title="Their job">
        <Fields>
          <TextInput label="Position" placeholder="Baker" {...bind('position')} />
          <Selector label="Outlet" isOptional hasClear options={outlets.map(({id, name}) => ({value: id, label: name}))} value={values.outletId} onChange={(id) => set('outletId', id)} />
          <Choice label="Employment" options={EMPLOYMENT_OPTIONS} {...bind('employment')} />
          <DayInput label="Joined on" description="Leave grows with service from this day" {...bind('joinedOn')} />
          <NumberInput label="Normal hours a day" description="Without the break. At most 8" min={1} max={8} step={0.5} {...bind('hoursPerDay')} />
          <Choice label="Rest day" options={WEEKDAYS.map((label, i) => ({value: String(i), label}))} value={String(values.restDay)} onChange={(day) => { set('restDay', Number(day)); set('workDays', values.workDays.filter((other) => other !== Number(day))); }} />
        </Fields>
        <CheckboxList label="Working days" value={values.workDays.map(String)} onChange={(days) => set('workDays', days.map(Number))}>
          {WEEKDAYS.map((label, i) => <CheckboxListItem key={label} value={String(i)} label={label} isDisabled={i === values.restDay} />)}
        </CheckboxList>
        <Choice label="What they can do here" options={ROLE_OPTIONS} {...bind('role')} />
      </Part>
      <Part title="Bank and contributions" description="You can fill these in later. Payroll says what is missing before you pay.">
        <Fields>
          <TextInput label="Bank" isOptional {...bind('bankName')} />
          <TextInput label="Account number" isOptional inputMode="numeric" {...bind('bankAccount')} />
          <TextInput label="EPF number" isOptional inputMode="numeric" {...bind('epfNo')} />
          <TextInput label="SOCSO number" isOptional description="PERKESO uses the IC number when there is none" {...bind('socsoNo')} />
        </Fields>
        <Choice label="SOCSO category" options={SOCSO_OPTIONS} {...bind('socso')} />
        <CheckboxInput label="Contributes to EPF" {...bind('hasEpf')} />
        <CheckboxInput label="Contributes to EIS" description="Only counts for ages 18 to 59, and not for foreign workers" {...bind('hasEis')} />
      </Part>
      <Part title="Income tax (PCB)" description="From their TP1 and TP3 forms. It sets how much tax is taken each month.">
        <Fields>
          <TextInput label="Tax number (TIN)" isOptional inputMode="numeric" description="The digits after IG" {...bind('taxNo')} />
          <Choice label="Family" options={TAX_OPTIONS} value={values.taxCategory === 1 ? '1' : values.taxCategory === 2 ? '2' : '3'} onChange={(category) => set('taxCategory', category === '1' ? 1 : category === '2' ? 2 : 3)} />
          <NumberInput label="Children they claim for" description="A child in higher education or with a disability counts for more: enter LHDN’s number" min={0} max={40} isIntegerOnly {...bind('taxChildren')} />
        </Fields>
        <CheckboxInput label="Tax resident" description="In Malaysia 182 days or more this year" {...bind('isTaxResident')} />
        <CheckboxInput label="Registered as disabled" {...bind('isDisabled')} />
        <CheckboxInput label="Spouse is registered as disabled" {...bind('hasDisabledSpouse')} />
      </Part>
    </VStack>
  );
}
