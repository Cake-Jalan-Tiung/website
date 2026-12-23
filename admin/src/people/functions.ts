import {createServerFn} from '@tanstack/react-start';
import {z} from 'zod';
import * as f from '../lib/fields';
import {check, signedIn} from '../server/signed-in';
import {contactInput, leavingInput, monthlyItemInput, newPersonInput, payChangeInput, personInput, taxOpeningInput, taxReliefInput} from './input';
import * as people from './people.server';

const byId = z.object({id: f.id});

export const getPeople = createServerFn().middleware([signedIn]).handler(({context}) => people.listPeople(context.ctx));
export const getPerson = createServerFn().middleware([signedIn]).validator(check(byId)).handler(({context, data}) => people.readPerson(context.ctx, data.id));
export const getTax = createServerFn().middleware([signedIn]).validator(check(z.object({id: f.id, year: z.number().int()}))).handler(({context, data}) => people.readTax(context.ctx, data.id, data.year));
export const getActivity = createServerFn().middleware([signedIn]).validator(check(z.object({before: z.number().int().nullable()}))).handler(({context, data}) => people.readActivity(context.ctx, data.before));

export const addPerson = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(newPersonInput)).handler(({context, data}) => people.addPerson(context.ctx, data));
export const changePerson = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(z.object({id: f.id, person: personInput}))).handler(({context, data}) => people.changePerson(context.ctx, data.id, data.person));
export const changeMyContact = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(contactInput)).handler(({context, data}) => people.changeMyContact(context.ctx, data));
export const setSignIn = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(z.object({id: f.id, canSignIn: z.boolean()}))).handler(({context, data}) => people.setSignIn(context.ctx, data.id, data.canSignIn));
export const setLeaving = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(leavingInput)).handler(({context, data}) => people.setLeaving(context.ctx, data));
export const sendInvite = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(byId)).handler(({context, data}) => people.sendInvite(context.ctx, data.id));
export const changePay = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(payChangeInput)).handler(({context, data}) => people.changePay(context.ctx, data));
export const addMonthlyItem = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(monthlyItemInput)).handler(({context, data}) => people.addMonthlyItem(context.ctx, data));
export const endMonthlyItem = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(byId)).handler(({context, data}) => people.endMonthlyItem(context.ctx, data.id));
export const setTaxOpening = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(taxOpeningInput)).handler(({context, data}) => people.setTaxOpening(context.ctx, data));
export const addTaxRelief = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(taxReliefInput)).handler(({context, data}) => people.addTaxRelief(context.ctx, data));
export const removeTaxRelief = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(byId)).handler(({context, data}) => people.removeTaxRelief(context.ctx, data.id));
