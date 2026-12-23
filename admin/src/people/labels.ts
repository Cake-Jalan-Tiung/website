// How the staff record's choices read.
import type {Person} from './people.server';
import {ROLES, type Role} from '../auth/roles';

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const EMPLOYMENT_OPTIONS = [{value: 'full_time', label: 'Full time'}, {value: 'part_time', label: 'Part time'}, {value: 'contract', label: 'Contract'}, {value: 'intern', label: 'Intern'}] as const satisfies {value: Person['employment']; label: string}[];
export const STATUS_OPTIONS = [{value: 'citizen', label: 'Malaysian'}, {value: 'resident', label: 'Permanent resident'}, {value: 'foreign', label: 'Foreign worker'}] as const satisfies {value: Person['status']; label: string}[];
const ROLE_HINTS: Record<Role, string> = {staff: 'Sees only their own hours, leave, pay and details', manager: 'Also runs attendance, leave and the calendar. Never sees pay', owner: 'Sees and changes everything, pay included'};
export const ROLE_OPTIONS = ROLES.map((value) => ({value, label: {staff: 'Staff', manager: 'Manager', owner: 'Owner'}[value], description: ROLE_HINTS[value]}));
export const SOCSO_OPTIONS = [{value: 'auto', label: 'By age (usual)'}, {value: 'first', label: 'First category'}, {value: 'second', label: 'Second category'}, {value: 'none', label: 'Not covered'}] as const satisfies {value: NonNullable<Person['private']>['socso']; label: string}[];
export const TAX_OPTIONS = [{value: '1', label: 'Single'}, {value: '2', label: 'Married, spouse not working'}, {value: '3', label: 'Married, spouse working; or divorced, or widowed'}] as const;
export const labelOf = <Value extends string>(options: readonly {value: Value; label: string}[], value: Value): string => options.find((option) => option.value === value)?.label ?? value;
