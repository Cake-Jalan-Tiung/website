import {createFileRoute} from '@tanstack/react-router';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Collapsible} from '@astryxdesign/core/Collapsible';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Heading} from '@astryxdesign/core/Heading';
import {HStack, StackItem, VStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {formatDay, formatMonth, yearOf} from '../../lib/dates';
import {formatSen, sum} from '../../lib/money';
import {getMyPay} from '../../payroll/functions';
import {SlipView} from '../../payroll/SlipView';
import {needRecord} from '../../shell/own';
import {Page, Part} from '../../ui/Page';

export const Route = createFileRoute('/_app/me/pay')({
  loader: ({context}) => {
    needRecord(context.me);
    return getMyPay();
  },
  component: MyPay,
});

function MyPay() {
  const slips = Route.useLoaderData();
  const {me} = Route.useRouteContext();
  const [latest, ...earlier] = slips;
  if (!latest) return <Page title="My pay" width="reading"><EmptyState title="No payslips yet" description="Your first one shows up here when the month’s payroll is done. You’ll get an email." /></Page>;
  const year = yearOf(latest.month);
  const thisYear = slips.filter(({month}) => yearOf(month) === year);
  return (
    <Page title="My pay" width="reading">
      <Card padding={5}>
        <VStack gap={5}>
          <HStack gap={3} wrap="wrap" vAlign="center">
            <StackItem size="fill">
              <VStack gap={0.5}>
                <Heading level={2}>{formatMonth(latest.month)}</Heading>
                <Text color="secondary">{latest.payOn < me.today ? 'Paid' : 'Pay day is'} {formatDay(latest.payOn)}</Text>
              </VStack>
            </StackItem>
            <Button label="Open PDF" href={`/files/payslip/${latest.id}`} target="_blank" />
          </HStack>
          <SlipView slip={latest.slip} />
        </VStack>
      </Card>
      <Text color="secondary">So far in {year}: {formatSen(sum(thisYear.map(({slip}) => slip.net)))} net pay, {formatSen(sum(thisYear.map(({slip}) => slip.epfEmployee + slip.epfEmployer)))} into your EPF, {formatSen(sum(thisYear.map(({slip}) => slip.pcb)))} in tax.</Text>
      {earlier.length > 0 && (
        <Part title="Earlier">
          <VStack gap={3}>
            {earlier.map(({id, month, slip}) => (
              <Collapsible key={id} defaultIsOpen={false} trigger={<Text>{formatMonth(month)} · {formatSen(slip.net)}</Text>}>
                <VStack gap={4} paddingBlock={3}>
                  <SlipView slip={slip} />
                  <HStack><Button label="Open PDF" href={`/files/payslip/${id}`} target="_blank" /></HStack>
                </VStack>
              </Collapsible>
            ))}
          </VStack>
        </Part>
      )}
    </Page>
  );
}
