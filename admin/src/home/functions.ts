import {createServerFn} from '@tanstack/react-start';
import {getRequestHeader} from '@tanstack/react-start/server';
import {z} from 'zod';
import * as f from '../lib/fields';
import {dayAt} from '../lib/dates';
import {countUnread, markRead as markNoticesRead, readInbox} from '../notify/inbox.server';
import {check, signedIn} from '../server/signed-in';
import {readHome} from './home.server';

/** Who is signed in, for the frame around every page. */
export const getMe = createServerFn()
  .middleware([signedIn])
  .handler(async ({context: {ctx}}) => ({
    ...ctx.actor,
    unread: await countUnread(ctx),
    today: dayAt(ctx.now),
    /** A guess, so the first paint already has a phone's top bar. The screen's width decides after that. */
    isPhone: getRequestHeader('sec-ch-ua-mobile') === '?1' || /Mobi/.test(getRequestHeader('user-agent') ?? ''),
  }));
export const getHome = createServerFn().middleware([signedIn]).handler(({context}) => readHome(context.ctx));
export const getInbox = createServerFn().middleware([signedIn]).handler(({context}) => readInbox(context.ctx));
export const markRead = createServerFn({method: 'POST'}).middleware([signedIn]).validator(check(z.object({id: f.id.nullable()}))).handler(({context, data}) => markNoticesRead(context.ctx, data.id));
