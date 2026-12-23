// What the app is made of, and who sees it. A new part of the business (sales, customers, stock) is one
// more section here and its own folder of pages; nothing else in the frame changes.
import {
  BanknotesIcon, BellIcon, CalendarDaysIcon, ClipboardDocumentCheckIcon, ClockIcon, Cog6ToothIcon, DocumentTextIcon, HomeIcon, IdentificationIcon, SunIcon, UsersIcon,
} from '@heroicons/react/24/outline';
import type {IconType} from '@astryxdesign/core/Icon';
import {atLeast, type Role} from '../auth/roles';

type NavItem = {
  label: string;
  href: string;
  icon: IconType;
  /** The least role that sees it. */
  needs: Role;
  /** Only for people with a staff record of their own. */
  isOwn?: boolean;
  count?: 'unread';
};
type NavSection = {title: string; isTitleShown: boolean; items: NavItem[]};

const SECTIONS: NavSection[] = [
  {
    title: 'Main',
    isTitleShown: false,
    items: [
      {label: 'Home', href: '/', icon: HomeIcon, needs: 'staff'},
      {label: 'Notifications', href: '/inbox', icon: BellIcon, needs: 'staff', count: 'unread'},
      {label: 'Calendar', href: '/calendar', icon: CalendarDaysIcon, needs: 'staff'},
    ],
  },
  {
    title: 'You',
    isTitleShown: true,
    items: [
      {label: 'My hours', href: '/me/hours', icon: ClockIcon, needs: 'staff', isOwn: true},
      {label: 'My leave', href: '/me/leave', icon: SunIcon, needs: 'staff', isOwn: true},
      {label: 'My pay', href: '/me/pay', icon: DocumentTextIcon, needs: 'staff', isOwn: true},
      {label: 'My details', href: '/me/details', icon: IdentificationIcon, needs: 'staff', isOwn: true},
    ],
  },
  {
    title: 'Team',
    isTitleShown: true,
    items: [
      {label: 'People', href: '/people', icon: UsersIcon, needs: 'manager'},
      {label: 'Attendance', href: '/attendance', icon: ClockIcon, needs: 'manager'},
      {label: 'Leave', href: '/leave', icon: ClipboardDocumentCheckIcon, needs: 'manager'},
      {label: 'Payroll', href: '/payroll', icon: BanknotesIcon, needs: 'owner'},
      {label: 'Settings', href: '/settings', icon: Cog6ToothIcon, needs: 'owner'},
    ],
  },
];

export function sectionsFor({role, employeeId}: {role: Role; employeeId: string | null}): NavSection[] {
  return SECTIONS.map((section) => ({...section, items: section.items.filter((item) => atLeast(role, item.needs) && (!item.isOwn || employeeId !== null))})).filter(({items}) => items.length > 0);
}

/** The item for a page: `/people/new` belongs to People. */
export const isUnder = (href: string, pathname: string): boolean => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`));
