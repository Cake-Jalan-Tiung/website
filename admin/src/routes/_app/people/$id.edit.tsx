import {createFileRoute, redirect, useRouter} from '@tanstack/react-router';
import {getOutlets} from '../../../company/functions';
import {changePerson, getPerson} from '../../../people/functions';
import {PersonFields} from '../../../people/PersonFields';
import {valuesOf} from '../../../people/values';
import {Form, useValues} from '../../../ui/form';
import {Page} from '../../../ui/Page';

export const Route = createFileRoute('/_app/people/$id/edit')({
  beforeLoad: ({context, params}) => {
    if (context.me.role !== 'owner') throw redirect({to: '/people/$id', params});
  },
  loader: async ({params}) => {
    const [person, outlets] = await Promise.all([getPerson({data: {id: params.id}}), getOutlets()]);
    const values = valuesOf(person);
    if (!values) throw redirect({to: '/people/$id', params});
    return {name: person.name, values, outlets};
  },
  component: EditPerson,
});

function EditPerson() {
  const {name, values, outlets} = Route.useLoaderData();
  const {id} = Route.useParams();
  const {me} = Route.useRouteContext();
  const router = useRouter();
  const form = useValues(values);
  const leave = () => void router.navigate({to: '/people/$id', params: {id}});
  return (
    <Page title={`Change ${name}’s details`} back={{href: `/people/${id}`, label: name}} width="reading">
      <Form submit="Save" done="Details saved" onSubmit={() => changePerson({data: {id, person: form.values}})} onDone={leave} onCancel={leave}>
        <PersonFields form={form} outlets={outlets} today={me.today} />
      </Form>
    </Page>
  );
}
