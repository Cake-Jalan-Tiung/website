import {createServerFn} from '@tanstack/react-start';
import {leaveTypeInput} from '../leave/input';
import {check, signedIn} from '../server/signed-in';
import * as company from './company.server';
import {companyInput, outletInput} from './input';

export const getSettings = createServerFn().middleware([signedIn]).handler(({context}) => company.readSettings(context.ctx));
export const getOutlets = createServerFn().middleware([signedIn]).handler(({context}) => company.listOutlets(context.ctx.db));
export const changeCompany = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(companyInput)).handler(({context, data}) => company.changeCompany(context.ctx, data));
export const saveOutlet = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(outletInput)).handler(({context, data}) => company.saveOutlet(context.ctx, data));
export const saveLeaveType = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(leaveTypeInput)).handler(({context, data}) => company.saveLeaveType(context.ctx, data));
