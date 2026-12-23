import {createFileRoute, redirect, useRouter} from '@tanstack/react-router';
import {getOutlets} from '../../../company/functions';
import {addPerson} from '../../../people/functions';
import {PersonFields} from '../../../people/PersonFields';
import {newPerson} from '../../../people/values';
import {Choice, Fields, Form, MoneyInput, useValues} from '../../../ui/form';
import {VStack} from '@astryxdesign/core/Stack';
import {Page, Part} from '../../../ui/Page';

export const Route = createFileRoute('/_app/people/new')({
  beforeLoad: ({context}) => {
    if (context.me.role !== 'owner') throw redirect({to: '/'});
  },
  loader: () => getOutlets(),
  component: AddPerson,
});

function AddPerson() {
  const outlets = Route.useLoaderData();
  const {me} = Route.useRouteContext();
  const router = useRouter();
  const form = useValues(newPerson(outlets[0]?.id ?? null));
  const pay = useValues({basis: 'monthly' as 'monthly' | 'hourly', amount: 0 as number | null});
  const save = async () => {
    const id = await addPerson({data: {person: form.values, pay: {basis: pay.values.basis, amount: pay.values.amount ?? 0}}});
    await router.navigate({to: '/people/$id', params: {id}});
  };
  return (
    <Page title="Add someone" description="They get an email with the way in as soon as you save." back={{href: '/people', label: 'People'}} width="reading">
      <Form submit="Add to the team" done="Added, and emailed" onSubmit={save} onCancel={() => void router.navigate({to: '/people'})}>
        <VStack gap={8}>
          <PersonFields form={form} outlets={outlets} today={me.today} />
          <Part title="Pay">
            <Fields>
              <Choice label="Paid by" options={[{value: 'monthly', label: 'The month'}, {value: 'hourly', label: 'The hour'}]} {...pay.bind('basis')} />
              <MoneyInput label={pay.values.basis === 'monthly' ? 'Basic pay a month' : 'Pay an hour'} {...pay.bind('amount')} />
            </Fields>
          </Part>
        </VStack>
      </Form>
    </Page>
  );
}
