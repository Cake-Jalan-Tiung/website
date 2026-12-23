// A staff record to read. The person sees their own; a manager sees it without the private part.
import {MetadataList, MetadataListItem} from '@astryxdesign/core/MetadataList';
import {Text} from '@astryxdesign/core/Text';
import {formatDay} from '../lib/dates';
import {Part} from '../ui/Page';
import {EMPLOYMENT_OPTIONS, labelOf, SOCSO_OPTIONS, STATUS_OPTIONS, TAX_OPTIONS, WEEKDAYS} from './labels';
import type {Person} from './people.server';

type Entry = [label: string, value: string | null | undefined];

function Facts({entries}: {entries: Entry[]}) {
  return (
    <MetadataList columns="multi">
      {entries.map(([label, value]) => <MetadataListItem key={label} label={label}>{value ? value : <Text color="secondary">Not given</Text>}</MetadataListItem>)}
    </MetadataList>
  );
}

export const contactFacts = (person: Person): Entry[] => [['Called', person.preferredName || person.fullName], ['Email', person.email], ['Phone', person.phone], ['Address', person.address], ['Emergency contact', [person.emergencyName, person.emergencyPhone].filter(Boolean).join(', ')]];

export function Details({person, hasContact = true}: {person: Person; hasContact?: boolean}) {
  const own = person.private;
  return (
    <>
      {hasContact && <Part title="Contact"><Facts entries={contactFacts(person)} /></Part>}
      <Part title="Job">
        <Facts
          entries={[
            ['Position', person.position], ['Employment', labelOf(EMPLOYMENT_OPTIONS, person.employment)], ['Outlet', person.outlet], ['Staff code', person.code], ['Joined', formatDay(person.joinedOn)],
            ...(person.leftOn ? [['Last day', formatDay(person.leftOn)] satisfies Entry] : []),
            ['Works', `${person.workDays.map((day) => WEEKDAYS[day]?.slice(0, 3)).join(', ')}, ${person.hoursPerDay} hours a day`], ['Rest day', WEEKDAYS[person.restDay]],
          ]}
        />
      </Part>
      {own && (
        <Part title="Identity, bank and tax">
          <Facts
            entries={[
              ['Nationality', labelOf(STATUS_OPTIONS, person.status)], [person.status === 'foreign' ? 'Passport' : 'IC number', [own.identityNo, own.passportCountry].filter(Boolean).join(' ')], ['Date of birth', formatDay(own.dateOfBirth)],
              ['Bank', [own.bankName, own.bankAccount].filter(Boolean).join(' ')], ['EPF', own.hasEpf ? own.epfNo : 'Doesn’t contribute'], ['SOCSO', own.socso === 'none' ? 'Not covered' : [own.socsoNo, labelOf(SOCSO_OPTIONS, own.socso)].filter(Boolean).join(', ')],
              ['Tax number', own.taxNo && `IG${own.taxNo}`], ['Tax family', `${labelOf(TAX_OPTIONS, own.taxCategory === 1 ? '1' : own.taxCategory === 2 ? '2' : '3')}${own.taxChildren ? `, ${own.taxChildren} children` : ''}`],
            ]}
          />
        </Part>
      )}
    </>
  );
}
