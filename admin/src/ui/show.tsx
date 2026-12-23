// Small shared pieces of display: money, states, and moving between months.
import {ChevronLeftIcon, ChevronRightIcon} from '@heroicons/react/24/outline';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Link} from '@astryxdesign/core/Link';
import {HStack, VStack} from '@astryxdesign/core/Stack';
import {StatusDot, type StatusDotVariant} from '@astryxdesign/core/StatusDot';
import {Text} from '@astryxdesign/core/Text';
import {addMonths, formatMonth, type Month} from '../lib/dates';
import {formatSen, type Sen} from '../lib/money';

export function Money({sen, isStrong = false}: {sen: Sen; isStrong?: boolean}) {
  return <Text hasTabularNumbers weight={isStrong ? 'semibold' : undefined} textWrap="nowrap">{formatSen(sen)}</Text>;
}

/** One number worth knowing at a glance, and what it means or where it leads. */
export function Figure({label, value, note, link}: {label: string; value: string; note?: string; link?: {href: string; label: string}}) {
  return (
    <Card variant="muted" padding={4}>
      <VStack gap={1}>
        <Text color="secondary">{label}</Text>
        <Text type="large" weight="medium" hasTabularNumbers>{value}</Text>
        {note && <Text type="supporting" color="secondary">{note}</Text>}
        {link && <Link href={link.href} isStandalone>{link.label}</Link>}
      </VStack>
    </Card>
  );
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
  return (
    <HStack gap={2} vAlign="center">
      {max !== undefined && month < max && <Button label="This month" variant="ghost" href={href(max)} />}
      <Stepper unit="Month" label={formatMonth(month)} labelWidth={136} before={href(addMonths(month, -1))} after={max !== undefined && month >= max ? null : href(addMonths(month, 1))} />
    </HStack>
  );
}
export function YearNav({year, href}: {year: number; href: (year: number) => string}) {
  return <Stepper unit="Year" label={String(year)} before={href(year - 1)} after={href(year + 1)} />;
}

/** `labelWidth` fits the longest label, so the arrows stay under the pointer from one step to the next. */
function Stepper({unit, label, labelWidth, before, after}: {unit: string; label: string; labelWidth?: number; before: string; after: string | null}) {
  return (
    <HStack gap={1} vAlign="center">
      <IconButton label={`${unit} before`} variant="ghost" icon={<Icon icon={ChevronLeftIcon} />} href={before} />
      <VStack width={labelWidth} hAlign="center"><Text weight="medium" textWrap="nowrap">{label}</Text></VStack>
      <IconButton label={`${unit} after`} variant="ghost" icon={<Icon icon={ChevronRightIcon} />} href={after ?? undefined} isDisabled={after === null} />
    </HStack>
  );
}
