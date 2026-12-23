// The staff form's starting values. Apart from the form, so a loader can use them without loading it.
import type {PersonInput} from './input';
import type {Person} from './people.server';

export const newPerson = (outletId: string | null): PersonInput => ({
  fullName: '', preferredName: '', email: '', phone: '', address: '', emergencyName: '', emergencyPhone: '', dateOfBirth: '', status: 'citizen', identityNo: '', passportCountry: '', position: '', outletId,
  employment: 'full_time', joinedOn: '', workDays: [1, 2, 3, 4, 5, 6], restDay: 0, hoursPerDay: 7.5, bankName: '', bankAccount: '', epfNo: '', socsoNo: '', taxNo: '', hasEpf: true, hasEis: true, socso: 'auto',
  isTaxResident: true, taxCategory: 1, taxChildren: 0, isDisabled: false, hasDisabledSpouse: false, role: 'staff',
});

/** The form's values for someone already here. Null when the reader may not see all of them. */
export function valuesOf(person: Person): PersonInput | null {
  const own = person.private;
  if (!own) return null;
  const {rates: _rates, items: _items, openMonth: _openMonth, ...numbers} = own;
  const {fullName, preferredName, email, phone, address, emergencyName, emergencyPhone, status, position, outletId, employment, joinedOn, workDays, restDay, hoursPerDay, role} = person;
  return {...numbers, fullName, preferredName, email, phone, address, emergencyName, emergencyPhone, status, position, outletId, employment, joinedOn, workDays, restDay, hoursPerDay, role};
}
