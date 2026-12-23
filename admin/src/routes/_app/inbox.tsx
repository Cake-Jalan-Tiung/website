import {createFileRoute, useRouter} from '@tanstack/react-router';
import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {List, ListItem} from '@astryxdesign/core/List';
import {StatusDot} from '@astryxdesign/core/StatusDot';
import {Text} from '@astryxdesign/core/Text';
import {VStack} from '@astryxdesign/core/Stack';
import {getInbox, markRead} from '../../home/functions';
import {dayAt, formatShortDay, timeAt} from '../../lib/dates';
import {useAction} from '../../ui/action';
import {Page} from '../../ui/Page';

export const Route = createFileRoute('/_app/inbox')({loader: () => getInbox(), component: Inbox});

function Inbox() {
  const {notices, unread} = Route.useLoaderData();
  const {isBusy, run} = useAction();
  const router = useRouter();
  const open = (id: string, href: string, isRead: boolean) => {
    if (!isRead) void markRead({data: {id}}).then(() => router.invalidate());
    void router.navigate({href});
  };
  return (
    <Page title="Notifications" width="reading" actions={unread > 0 && <Button label="Mark all as read" isLoading={isBusy} onClick={() => void run(() => markRead({data: {id: null}}))} />}>
      {notices.length === 0 ? (
        <EmptyState title="Nothing here yet" description="Leave decisions, payslips and events show up here." />
      ) : (
        <List hasDividers edge="flush">
          {notices.map(({id, title, body, href, at, isRead}) => (
            <ListItem
              key={id}
              align="first-line"
              label={<Text weight={isRead ? 'normal' : 'semibold'}>{title}</Text>}
              description={<VStack gap={0.5}>{body && <Text color="secondary">{body}</Text>}<Text type="supporting" color="secondary">{formatShortDay(dayAt(new Date(at)))}, {timeAt(new Date(at))}</Text></VStack>}
              endContent={isRead ? undefined : <StatusDot variant="accent" label="Unread" />}
              onClick={() => open(id, href, isRead)}
            />
          ))}
        </List>
      )}
    </Page>
  );
}
