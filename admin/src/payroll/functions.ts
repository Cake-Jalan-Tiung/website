import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import * as f from '../lib/fields';
import {check, signedIn} from '../server/signed-in';
import {finaliseInput, payOnInput, payrollItemInput} from './input';
import * as payroll from './payroll.server';

const byId = z.object({id: f.id});

export const getPayrolls = createServerFn().middleware([signedIn]).handler(({context}) => payroll.listPayrolls(context.ctx));
export const getPayroll = createServerFn().middleware([signedIn]).validator(check(byId)).handler(({context, data}) => payroll.readPayroll(context.ctx, data.id));
export const getMyPay = createServerFn().middleware([signedIn]).handler(({context}) => payroll.readMyPay(context.ctx));
export const startPayroll = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(z.object({month: f.month}))).handler(({context, data}) => payroll.startPayroll(context.ctx, data.month));
export const addPayrollItem = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(payrollItemInput)).handler(({context, data}) => payroll.addPayrollItem(context.ctx, data));
export const removePayrollItem = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(byId)).handler(({context, data}) => payroll.removePayrollItem(context.ctx, data.id));
export const setPayOn = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(payOnInput)).handler(({context, data}) => payroll.setPayOn(context.ctx, data.id, data.payOn));
export const finalisePayroll = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(finaliseInput)).handler(({context, data}) => payroll.finalisePayroll(context.ctx, data));
export const reopenPayroll = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(byId)).handler(({context, data}) => payroll.reopenPayroll(context.ctx, data.id));
export const discardPayroll = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(byId)).handler(({context, data}) => payroll.discardPayroll(context.ctx, data.id));
