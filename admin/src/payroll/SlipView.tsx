// A payslip on screen. The person's own page and the owner's payroll show the same one.
import type {ReactNode} from 'react';
import {Divider} from '@astryxdesign/core/Divider';
import {HStack, StackItem, VStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {formatSen, type Sen} from '../lib/money';
import type {Payslip} from './calculate';
import {slipSections, type SlipLine} from './slip-lines';

export function SlipView({slip}: {slip: Payslip}) {
  const {earned, claims, deducted, employer, totalDeducted} = slipSections(slip);
  return (
    <VStack gap={4}>
      <Lines title="Earned" lines={earned} total={slip.gross} />
      {deducted.length > 0 && <Lines title="Taken off" lines={deducted} total={totalDeducted} />}
      {claims.length > 0 && <Lines title="Claims paid back" lines={claims} total={slip.claims} />}
      <Divider />
      <Row label={<Text weight="semibold">Net pay</Text>} amount={slip.net} isStrong />
      {employer.length > 0 && <Lines title="Paid by the company on top" lines={employer} />}
    </VStack>
  );
}

function Lines({title, lines, total}: {title: string; lines: SlipLine[]; total?: Sen}) {
  return (
    <VStack gap={1.5}>
      <Text type="label" color="secondary">{title}</Text>
      {lines.map(({label, detail, amount}, i) => <Row key={`${label}${i}`} label={<><Text>{label}</Text>{detail && <Text type="supporting" color="secondary"> {detail}</Text>}</>} amount={amount} />)}
      {total !== undefined && lines.length > 1 && <Row label={<Text weight="medium">Total</Text>} amount={total} isStrong />}
    </VStack>
  );
}

function Row({label, amount, isStrong = false}: {label: ReactNode; amount: Sen; isStrong?: boolean}) {
  return (
    <HStack gap={4} vAlign="start">
      <StackItem size="fill">{label}</StackItem>
      <Text hasTabularNumbers textWrap="nowrap" weight={isStrong ? 'semibold' : undefined}>{formatSen(amount)}</Text>
    </HStack>
  );
}
