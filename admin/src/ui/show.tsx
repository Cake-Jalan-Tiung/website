// Small shared pieces of display: money, states, and moving between months.
import {ChevronLeftIcon, ChevronRightIcon} from '@heroicons/react/24/outline';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {HStack} from '@astryxdesign/core/Stack';
import {StatusDot, type StatusDotVariant} from '@astryxdesign/core/StatusDot';
import {Text} from '@astryxdesign/core/Text';
import {addMonths, formatMonth, type Month} from '../lib/dates';
import {formatSen, type Sen} from '../lib/money';

export function Money({sen, isStrong = false}: {sen: Sen; isStrong?: boolean}) {
  return <Text hasTabularNumbers weight={isStrong ? 'semibold' : undefined} textWrap="nowrap">{formatSen(sen)}</Text>;
}

/** A state in words, with a dot so a list can be scanned. */
export function State({variant, label}: {variant: StatusDotVariant; label: string}) {
  return (
    <HStack gap={2} vAlign="center">
      <StatusDot variant={variant} label={label} />
      <Text textWrap="nowrap" aria-hidden>{label}</Text>
    </HStack>
  );
}

export const LEAVE_STATES = {
  pending: {variant: 'warning', label: 'Waiting'},
  approved: {variant: 'success', label: 'Approved'},
  declined: {variant: 'error', label: 'Turned down'},
  cancelled: {variant: 'neutral', label: 'Cancelled'},
} as const satisfies Record<string, {variant: StatusDotVariant; label: string}>;

export function MonthNav({month, href, max}: {month: Month; href: (month: Month) => string; max?: Month}) {
  return <Stepper unit="Month" label={formatMonth(month)} before={href(addMonths(month, -1))} after={max !== undefined && month >= max ? null : href(addMonths(month, 1))} />;
}
export function YearNav({year, href}: {year: number; href: (year: number) => string}) {
  return <Stepper unit="Year" label={String(year)} before={href(year - 1)} after={href(year + 1)} />;
}

function Stepper({unit, label, before, after}: {unit: string; label: string; before: string; after: string | null}) {
  return (
    <HStack gap={1} vAlign="center">
      <IconButton label={`${unit} before`} variant="ghost" icon={<Icon icon={ChevronLeftIcon} />} href={before} />
      <Text weight="medium">{label}</Text>
      <IconButton label={`${unit} after`} variant="ghost" icon={<Icon icon={ChevronRightIcon} />} href={after ?? undefined} isDisabled={after === null} />
    </HStack>
  );
}
