// Who may do what. Three roles, each with everything the one before it has.
//   staff    their own record: clock, leave, payslips, details
//   manager  the team: people without their pay, leave requests, attendance, the calendar
//   owner    everything, pay and payroll included
export const ROLES = ['staff', 'manager', 'owner'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {staff: 'Staff', manager: 'Manager', owner: 'Owner'};
export const atLeast = (role: Role, needed: Role): boolean => ROLES.indexOf(role) >= ROLES.indexOf(needed);
