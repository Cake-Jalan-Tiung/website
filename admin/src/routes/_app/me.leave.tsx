import {useState} from 'react';
import {createFileRoute} from '@tanstack/react-router';
import {z} from 'zod';
import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {AskDialog} from '../../leave/AskDialog';
import {Balances} from '../../leave/Balances';
import {getLeave} from '../../leave/functions';
import {LeaveList} from '../../leave/LeaveList';
import {yearOf} from '../../lib/dates';
import {year} from '../../lib/fields';
import {needRecord} from '../../shell/own';
import {Page, Part} from '../../ui/Page';
import {YearNav} from '../../ui/show';

export const Route = createFileRoute('/_app/me/leave')({
  validateSearch: z.object({year: year.optional().catch(undefined)}),
  loaderDeps: ({search}) => search,
  loader: ({context, deps}) => getLeave({data: {employeeId: needRecord(context.me), year: deps.year ?? yearOf(context.me.today)}}),
  component: function MyLeave() {
    const {types, requests, year: shown} = Route.useLoaderData();
    const {me} = Route.useRouteContext();
    const [isAsking, setIsAsking] = useState(false);
    return (
      <Page title="My leave" width="reading" actions={<Button variant="primary" label="Ask for leave" onClick={() => setIsAsking(true)} />}>
        <YearNav year={shown} href={(next) => `/me/leave?year=${next}`} />
        <Balances year={shown} types={types} />
        <Part title="Requests">
          {requests.length === 0 ? <EmptyState isCompact title="No leave yet" description="Your requests, and what was decided, show up here." /> : <LeaveList rows={requests} hasNames={false} />}
        </Part>
        {isAsking && <AskDialog kinds={types.filter(({isOpen, balance, tiers}) => isOpen && (tiers === null || Math.max(...tiers, balance?.left ?? 0) > 0))} today={me.today} onClose={() => setIsAsking(false)} />}
      </Page>
    );
  },
});
