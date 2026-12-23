import {useEffect, useState} from 'react';
import {createFileRoute} from '@tanstack/react-router';
import {Button} from '@astryxdesign/core/Button';
import {List, ListItem} from '@astryxdesign/core/List';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {authClient} from '../../auth/client';
import {dayAt, formatDay} from '../../lib/dates';
import {Details, contactFacts} from '../../people/Details';
import {changeMyContact, getPerson} from '../../people/functions';
import type {Person} from '../../people/people.server';
import {MetadataList, MetadataListItem} from '@astryxdesign/core/MetadataList';
import {needRecord} from '../../shell/own';
import {useAction} from '../../ui/action';
import {FormDialog, useValues} from '../../ui/form';
import {Page, Part} from '../../ui/Page';

export const Route = createFileRoute('/_app/me/details')({loader: ({context}) => getPerson({data: {id: needRecord(context.me)}}), component: MyDetails});

function MyDetails() {
  const person = Route.useLoaderData();
  const [isEditing, setIsEditing] = useState(false);
  return (
    <Page title="My details" width="reading">
      <Part title="Contact" actions={<Button label="Change" onClick={() => setIsEditing(true)} />}>
        <MetadataList columns="multi">{contactFacts(person).map(([label, value]) => <MetadataListItem key={label} label={label}>{value || <Text color="secondary">Not given</Text>}</MetadataListItem>)}</MetadataList>
      </Part>
      <Details person={person} hasContact={false} />
      <Text color="secondary">Something wrong with your job, bank or tax details? Tell the owner: they keep that part.</Text>
      <Passkeys />
      {isEditing && <ContactDialog person={person} onClose={() => setIsEditing(false)} />}
    </Page>
  );
}

function ContactDialog({person: {preferredName, phone, address, emergencyName, emergencyPhone}, onClose}: {person: Person; onClose: () => void}) {
  const {values, bind} = useValues({preferredName, phone, address, emergencyName, emergencyPhone});
  return (
    <FormDialog onClose={onClose} title="Change your contact details" submit="Save" done="Saved" onSubmit={() => changeMyContact({data: values})}>
      <TextInput label="What people call you" isOptional {...bind('preferredName')} />
      <TextInput label="Phone" type="tel" autoComplete="tel" isOptional {...bind('phone')} />
      <TextArea label="Home address" rows={2} isOptional {...bind('address')} />
      <TextInput label="Emergency contact" isOptional {...bind('emergencyName')} />
      <TextInput label="Their phone" type="tel" isOptional {...bind('emergencyPhone')} />
    </FormDialog>
  );
}

type Passkey = {id: string; name: string | null; createdAt: Date | null};

/** Face or fingerprint in place of the emailed code. */
function Passkeys() {
  const {isBusy, run} = useAction();
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const read = async () => {
    const {data} = await authClient.passkey.listUserPasskeys();
    setPasskeys((data ?? []).map(({id, name, createdAt}) => ({id, name: name ?? null, createdAt: createdAt ? new Date(createdAt) : null})));
  };
  useEffect(() => void read(), []);
  const add = () =>
    run(async () => {
      const result = await authClient.passkey.addPasskey();
      if (result?.error) throw new Error('No passkey was added. Try again when you’re ready.');
      await read();
    }, {done: 'Passkey added. Use it next time you sign in.'});
  const remove = (id: string) =>
    run(async () => {
      const {error} = await authClient.passkey.deletePasskey({id});
      if (error) throw new Error('We couldn’t remove it. Try again.');
      await read();
    }, {done: 'Passkey removed'});
  return (
    <Part title="Passkeys" description="Sign in with your face, fingerprint or phone lock instead of a code." actions={<Button label="Add a passkey" isLoading={isBusy} onClick={() => void add()} />}>
      {passkeys.length > 0 && (
        <List hasDividers edge="flush">
          {passkeys.map(({id, name, createdAt}) => <ListItem key={id} label={name || 'Passkey'} description={createdAt ? `Added ${formatDay(dayAt(createdAt))}` : undefined} endContent={<Button size="sm" variant="ghost" label="Remove" isDisabled={isBusy} onClick={() => void remove(id)} />} />)}
        </List>
      )}
    </Part>
  );
}
