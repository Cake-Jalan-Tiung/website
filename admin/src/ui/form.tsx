// Forms: one object of values, inputs bound to its keys, and the server's answer beside the button.
import {useEffect, useId, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {useHydrated} from '@tanstack/react-router';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import type {ISODateString} from '@astryxdesign/core/Calendar';
import {DateInput} from '@astryxdesign/core/DateInput';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {Layout, LayoutContent, LayoutFooter} from '@astryxdesign/core/Layout';
import {HStack, VStack} from '@astryxdesign/core/Stack';
import {Grid} from '@astryxdesign/core/Grid';
import {NumberInput, type NumberInputProps} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {TextInput} from '@astryxdesign/core/TextInput';
import {TimeInput, type ISOTimeString} from '@astryxdesign/core/TimeInput';
import {addMonths, formatMonth, isDay, type Day, type Month} from '../lib/dates';
import {parseRinggit, plainRinggit, type Sen} from '../lib/money';
import {useAction} from './action';

/** A form's values, and `bind('name')` for an input's `value` and `onChange`. */
export function useValues<Values extends object>(initial: Values) {
  const [values, setValues] = useState(initial);
  const set = <Key extends keyof Values>(key: Key, value: Values[Key]) => setValues((current) => ({...current, [key]: value}));
  const bind = <Key extends keyof Values>(key: Key) => ({value: values[key], onChange: (value: Values[Key]) => set(key, value)});
  return {values, set, bind};
}

type FormProps = {submit: string; onSubmit: () => Promise<unknown>; done?: string; onDone?: () => void; onCancel?: () => void; isDisabled?: boolean; children: ReactNode};

/** Sends a form once at a time, and keeps what the server said was wrong for the form to show. */
function useSubmit({onSubmit, done, onDone, isDisabled}: Pick<FormProps, 'onSubmit' | 'done' | 'onDone' | 'isDisabled'>) {
  const {isBusy, run} = useAction();
  const [problem, setProblem] = useState<string | null>(null);
  const problemRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (problem) problemRef.current?.scrollIntoView({block: 'nearest'});
  }, [problem]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy || isDisabled) return;
    setProblem(null);
    if (await run(onSubmit, {done, onProblem: setProblem})) onDone?.();
  };
  return {isBusy, onSubmit: (event: FormEvent) => void submit(event), problem: problem && <Banner ref={problemRef} status="error" role="alert" title={problem} />};
}

/** A form on a page. */
export function Form({submit, onSubmit, done, onDone, onCancel, isDisabled = false, children}: FormProps) {
  const form = useSubmit({onSubmit, done, onDone, isDisabled});
  // Until the page's script runs, whatever is typed would be lost.
  const isReady = useHydrated();
  return (
    <form onSubmit={form.onSubmit} noValidate inert={!isReady}>
      <VStack gap={6}>
        {children}
        {form.problem}
        <HStack gap={2} hAlign="end">
          {onCancel && <Button label="Cancel" variant="ghost" onClick={onCancel} />}
          <Button type="submit" label={submit} variant="primary" isLoading={form.isBusy} isDisabled={isDisabled} />
        </HStack>
      </VStack>
    </form>
  );
}

/** A form in a dialog. Render it only while it is open, so it always starts from the current values. */
export function FormDialog({title, subtitle, onClose, submit, onSubmit, done, isDisabled = false, children}: Omit<FormProps, 'onDone' | 'onCancel'> & {title: string; subtitle?: string; onClose: () => void}) {
  const id = useId();
  const form = useSubmit({onSubmit, done, onDone: onClose, isDisabled});
  const close = (isOpen: boolean) => !isOpen && onClose();
  return (
    <Dialog isOpen purpose="form" width={480} onOpenChange={close}>
      <Layout
        header={<DialogHeader title={title} subtitle={subtitle} onOpenChange={close} />}
        content={
          <LayoutContent>
            <form id={id} onSubmit={form.onSubmit} noValidate>
              <VStack gap={4}>
                <FormLayout>{children}</FormLayout>
                {form.problem}
              </VStack>
            </form>
          </LayoutContent>
        }
        footer={
          <LayoutFooter>
            <HStack gap={2} hAlign="end">
              <Button label="Cancel" variant="secondary" onClick={onClose} />
              <Button type="submit" form={id} label={submit} variant="primary" isLoading={form.isBusy} isDisabled={isDisabled} />
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}

/** A number. Scrolling the page over it leaves it alone: Astryx's own steps the value, unseen. */
export function NumberField(props: NumberInputProps) {
  return <NumberInput {...props} isWheelEnabled={false} />;
}

/** Ringgit as people type them, sen as the app keeps them; null while it isn't an amount. */
export function MoneyInput({label, value, onChange, description, isOptional}: {label: string; value: Sen | null; onChange: (value: Sen | null) => void; description?: string; isOptional?: boolean}) {
  const [text, setText] = useState(value ? plainRinggit(value) : '');
  const isWrong = text.trim() !== '' && parseRinggit(text) === null;
  return (
    <TextInput
      label={`${label} (RM)`}
      value={text}
      inputMode="decimal"
      placeholder="0.00"
      autoComplete="off"
      description={description}
      isOptional={isOptional}
      status={isWrong ? {type: 'error', message: 'Enter an amount, such as 1,700.00'} : undefined}
      onChange={(next) => {
        setText(next);
        onChange(next.trim() === '' ? 0 : parseRinggit(next));
      }}
    />
  );
}

/** Fields side by side where there is room, one under another on a phone. Aligned at the foot, so a hint over one doesn't push it out of line. */
export function Fields({children}: {children: ReactNode}) {
  return <Grid columns={{minWidth: 240, max: 2}} gap={4} align="end">{children}</Grid>;
}

/** A selector that only ever holds one of its own values. */
export function Choice<Value extends string>({label, options, value, onChange, description}: {label: string; options: readonly {value: Value; label: string; description?: string}[]; value: Value; onChange: (value: Value) => void; description?: string}) {
  return (
    <Selector
      label={label}
      description={description}
      options={options.map((option) => ({...option}))}
      value={value}
      onChange={(next) => {
        const picked = options.find((option) => option.value === next);
        if (picked) onChange(picked.value);
      }}
    />
  );
}

/** Months to pick from, newest first. */
export const monthOptions = (from: Month, count: number): {value: Month; label: string}[] => Array.from({length: count}, (_, i) => addMonths(from, -i)).map((month) => ({value: month, label: formatMonth(month)}));

const isDateValue = (value: string): value is ISODateString => isDay(value);
const isTimeValue = (value: string): value is ISOTimeString => /^\d{2}:\d{2}/.test(value);
const dateValue = (value: string | undefined): ISODateString | undefined => (value !== undefined && isDateValue(value) ? value : undefined);

/** A day. It is '' until one is picked. */
export function DayInput({label, value, onChange, min, max, description, isOptional = false}: {label: string; value: Day; onChange: (day: Day) => void; min?: Day; max?: Day; description?: string; isOptional?: boolean}) {
  return <DateInput label={label} value={dateValue(value)} min={dateValue(min)} max={dateValue(max)} description={description} isOptional={isOptional} hasClear={isOptional} weekStartsOn={1} onChange={(next) => onChange(next ?? '')} />;
}

/** A time as HH:MM. It is '' until one is picked. */
export function ClockTimeInput({label, value, onChange, description, isOptional = false}: {label: string; value: string; onChange: (time: string) => void; description?: string; isOptional?: boolean}) {
  return <TimeInput label={label} value={isTimeValue(value) ? value : undefined} hourFormat="24h" description={description} isOptional={isOptional} hasClear={isOptional} onChange={(next) => onChange(next?.slice(0, 5) ?? '')} />;
}
