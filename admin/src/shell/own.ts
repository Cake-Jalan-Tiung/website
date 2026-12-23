import {redirect} from '@tanstack/react-router';

/** The signed-in person's own record. An owner without one has no pages of their own, so goes home. */
export function needRecord({employeeId}: {employeeId: string | null}): string {
  if (!employeeId) throw redirect({to: '/'});
  return employeeId;
}
