import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {VStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {formatHalves, isBirthLeave, type Balance} from './rules';

/** What is left of each kind of leave, and how it got there. */
export function Balances({year, types}: {year: number; types: {id: string; name: string; balance: Balance | null; isOpen: boolean}[]}) {
  const shown = types.flatMap(({id, name, balance, isOpen}) => (balance && balance.left !== null && isOpen && balance.entitled !== null ? [{id, name, balance, left: balance.left, entitled: balance.entitled}] : []));
  return (
    <Grid columns={{minWidth: 150, max: 3}} gap={3}>
      {shown.filter(({id, left, entitled, balance}) => (isBirthLeave(id) ? balance.taken + balance.pending > 0 : left !== 0 || entitled !== 0 || balance.taken !== 0)).map(({id, name, balance, left, entitled}) => (
        <Card key={id} variant="muted" padding={4}>
          <VStack gap={1}>
            <Text color="secondary">{name}</Text>
            <Text type="large" weight="medium">{formatHalves(left)} left</Text>
            <Text type="supporting" color="secondary">
              {[`${formatHalves(entitled)} for ${year}`, balance.carried > 0 && `${formatHalves(balance.carried)} carried over`, balance.adjusted !== 0 && `${formatHalves(balance.adjusted)} ${balance.adjusted > 0 ? 'added' : 'taken off'}`, balance.taken > 0 && `${formatHalves(balance.taken)} taken`, balance.pending > 0 && `${formatHalves(balance.pending)} waiting`].filter(Boolean).join(', ')}
            </Text>
          </VStack>
        </Card>
      ))}
    </Grid>
  );
}
