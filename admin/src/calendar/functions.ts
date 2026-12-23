import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import * as f from '../lib/fields';
import {check, signedIn} from '../server/signed-in';
import * as calendar from './calendar.server';
import {eventInput, holidayInput, spanInput} from './input';

export const getCalendar = createServerFn().middleware([signedIn]).validator(check(spanInput)).handler(({context, data}) => calendar.readCalendar(context.ctx, data.from, data.to));
export const getEvent = createServerFn().middleware([signedIn]).validator(check(z.object({id: f.id}))).handler(({context, data}) => calendar.readEvent(context.ctx, data.id));
export const getHolidays = createServerFn().middleware([signedIn]).validator(check(z.object({year: z.number().int()}))).handler(({context, data}) => calendar.listHolidays(context.ctx, data.year));
export const saveEvent = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(eventInput)).handler(({context, data}) => calendar.saveEvent(context.ctx, data));
export const removeEvent = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(z.object({id: f.id}))).handler(({context, data}) => calendar.removeEvent(context.ctx, data.id));
export const saveHoliday = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(holidayInput)).handler(({context, data}) => calendar.saveHoliday(context.ctx, data));
export const removeHoliday = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(z.object({day: f.day}))).handler(({context, data}) => calendar.removeHoliday(context.ctx, data.day));
