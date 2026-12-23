import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import * as f from '../lib/fields';
import {check, signedIn} from '../server/signed-in';
import * as attendance from './attendance.server';
import {overtimeInput, positionInput, shiftInput, timesheetInput} from './input';

export const getTimesheet = createServerFn().middleware([signedIn]).validator(check(timesheetInput)).handler(({context, data}) => attendance.readTimesheet(context.ctx, data.employeeId, data.month));
export const getTeamMonth = createServerFn().middleware([signedIn]).validator(check(z.object({month: f.month}))).handler(({context, data}) => attendance.readTeamMonth(context.ctx, data.month));
export const clockIn = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(positionInput)).handler(({context, data}) => attendance.clockIn(context.ctx, data));
export const clockOut = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(positionInput)).handler(({context, data}) => attendance.clockOut(context.ctx, data));
export const saveShift = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(shiftInput)).handler(({context, data}) => attendance.saveShift(context.ctx, data));
export const removeShift = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(z.object({id: f.id}))).handler(({context, data}) => attendance.removeShift(context.ctx, data.id));
export const decideOvertime = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(overtimeInput)).handler(({context, data}) => attendance.decideOvertime(context.ctx, data));
