import {createServerFn} from '@tanstack/react-start';
import {env} from 'cloudflare:workers';
import {z} from 'zod';
import * as f from '../lib/fields';
import {Refusal} from '../server/refusal';
import {check, signedIn} from '../server/signed-in';
import {adjustmentInput, decisionInput, leaveInput} from './input';
import * as leave from './leave.server';

/** A request with its paper, sent as a form because a file can't travel as JSON. */
function leaveForm(form: FormData) {
  const request: unknown = JSON.parse(String(form.get('leave') ?? 'null'));
  const parsed = leaveInput.safeParse(request);
  if (!parsed.success) throw new Refusal(f.firstProblem(parsed.error));
  return {leave: parsed.data, paper: fileIn(form)};
}
const fileIn = (form: FormData): File | null => {
  const file = form.get('paper');
  return file instanceof File && file.size > 0 ? file : null;
};
const read = async (file: File): Promise<leave.Paper> => ({name: file.name, bytes: new Uint8Array(await file.arrayBuffer())});

export const getLeave = createServerFn().middleware([signedIn]).validator(check(z.object({employeeId: f.id, year: z.number().int()}))).handler(({context, data}) => leave.readLeave(context.ctx, data.employeeId, data.year));
export const getTeamLeave = createServerFn().middleware([signedIn]).handler(({context}) => leave.readTeamLeave(context.ctx));
export const getTeamBalances = createServerFn().middleware([signedIn]).validator(check(z.object({year: z.number().int()}))).handler(({context, data}) => leave.readTeamBalances(context.ctx, data.year));
/** What the asker's request would take, for the form to show before it is sent. */
export const planMyLeave = createServerFn().middleware([signedIn]).validator(check(leaveInput)).handler(async ({context, data}) => {
  if (!context.ctx.actor.employeeId) throw new Refusal('Your sign-in has no staff record yet.');
  const {halves, problem, left} = await leave.planLeave(context.ctx, context.ctx.actor.employeeId, data);
  return {halves, problem, left};
});
export const askForLeave = createServerFn({method: 'POST'}).middleware([signedIn]).validator((form: FormData) => leaveForm(form)).handler(async ({context, data}) => leave.askForLeave(context.ctx, env.FILES, data.leave, data.paper && (await read(data.paper))));
export const attachPaper = createServerFn({method: 'POST'})
  .middleware([signedIn])
  .validator((form: FormData) => ({id: f.id.parse(form.get('id')), paper: fileIn(form)}))
  .handler(async ({context, data}) => {
    if (!data.paper) throw new Refusal('Pick a file first.');
    await leave.attachPaper(context.ctx, env.FILES, data.id, await read(data.paper));
  });
export const decideLeave = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(decisionInput)).handler(({context, data}) => leave.decideLeave(context.ctx, data));
export const cancelLeave = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(z.object({id: f.id}))).handler(({context, data}) => leave.cancelLeave(context.ctx, data.id));
export const adjustLeave = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(adjustmentInput)).handler(({context, data}) => leave.adjustLeave(context.ctx, data));
