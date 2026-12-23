// A sign-in code, one box a digit. The boxes are a picture: one real field lies over them, so pasting,
// a phone filling the code in from the message, and screen readers all work as in any other field.
import {useEffect, useId, useRef} from 'react';
import {Field} from '@astryxdesign/core/Field';

export function CodeInput({label, description, length, value, onChange, onFull, isWrong = false}: {
  label: string;
  description: string;
  length: number;
  value: string;
  onChange: (digits: string) => void;
  /** Every digit is in. */
  onFull: (digits: string) => void;
  isWrong?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const change = (typed: string) => {
    const digits = typed.replace(/\D/g, '').slice(0, length);
    if (digits === value) return;
    onChange(digits);
    if (digits.length === length) onFull(digits);
  };
  return (
    <Field label={label} inputID={id} description={description} descriptionID={`${id}-about`}>
      <span className="code-input" data-wrong={isWrong || undefined}>
        <input
          ref={input}
          id={id}
          value={value}
          onChange={(event) => change(event.target.value)}
          // The digits only grow and shrink at the end, whichever box is tapped.
          onSelect={({currentTarget}) => currentTarget.setSelectionRange(value.length, value.length)}
          inputMode="numeric"
          autoComplete="one-time-code"
          // The code comes by email: a password manager has none to offer, and its menu would cover the boxes.
          data-1p-ignore
          data-bwignore
          data-lpignore="true"
          aria-describedby={`${id}-about`}
          aria-invalid={isWrong || undefined}
        />
        {Array.from({length}, (_, i) => (
          <span key={i} aria-hidden data-next={i === Math.min(value.length, length - 1) || undefined}>{value[i]}</span>
        ))}
      </span>
    </Field>
  );
}
