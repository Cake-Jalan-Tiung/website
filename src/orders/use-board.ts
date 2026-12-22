// The kitchen board's live side: it follows the server, says when it has lost it, rings, and keeps
// the tablet awake. A board that has quietly stopped is worse than none, so a lost connection is
// shown and heard, and an order nobody has accepted rings again until somebody does.
import {useEffect, useRef, useState} from 'react';
import {storefront} from '../site/content';
import {isOpenAt} from './pickup';
import {useAvailability} from './availability-store';
import {getStaffBoard, type StaffBoardData, type StaffOrder} from './functions';
import {KITCHEN_COLUMNS} from './model';

const POLL_MS = 5000;
/** A request with no answer by now has failed; the next one may do better. */
const ANSWER_MS = 10_000;
/** One missed answer is a blip; past this the board says it is out of date. */
const LOST_AFTER_MS = 15_000;
const RING_AGAIN_MS = 30_000;

export const isNewOrder = (order: StaffOrder) => order.status === KITCHEN_COLUMNS[0].status;

type Sound = 'order' | 'arrival' | 'lost';
/** Start and pitch of each tone: high for a new order, falling for a customer at the counter, low and slow for a lost connection, so staff know which without looking. */
const TONES: Record<Sound, readonly (readonly [start: number, pitch: number])[]> = {
  order: [[0, 880], [0.35, 880], [0.7, 880]],
  arrival: [[0, 660], [0.4, 523]],
  lost: [[0, 330], [0.6, 262]],
};

/** Short tones, loud enough to hear over a kitchen. Needs one tap first: browsers block sound until then. */
function ring(context: AudioContext, kind: Sound, delay = 0) {
  // A tablet that slept may have put its sound to sleep too.
  void context.resume();
  for (const [start, pitch] of TONES[kind]) {
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.frequency.value = pitch;
    const at = context.currentTime + delay + start;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.6, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
    tone.connect(gain).connect(context.destination);
    tone.start(at);
    tone.stop(at + 0.32);
  }
}

const within = <T>(answer: Promise<T>, ms: number) =>
  new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
    answer.then(resolve, reject).finally(() => window.clearTimeout(timer));
  });

/** Keeps the screen on while the board is open, on the browsers that can; asked again each time the page returns to view, as leaving it lets go. */
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(
        (held) => {
          if (live) lock = held;
          else void held.release();
        },
        // Refused on a low battery, say: the tablet then sleeps as it always would.
        () => undefined,
      );
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, [on]);
}

export function useBoard(initial: StaffBoardData | null) {
  const [board, setBoard] = useState(initial);
  /** When the board last heard from the server, once that is too long ago; null while it is up to date. */
  const [lostSince, setLostSince] = useState<Date | null>(null);
  const [sound, setSound] = useState<AudioContext | null>(null);
  const {closedDays} = useAvailability();
  const heardAt = useRef(0);
  const asked = useRef(0);
  // New orders already on the board when it opened (or when staff signed in) are not announced or
  // highlighted; every later one is. The same goes for customers already marked here.
  const onOpen = useRef(new Set((initial?.orders ?? []).filter(isNewOrder).map((o) => o.id)));
  const rung = useRef(new Set(onOpen.current));
  const greeted = useRef(new Set((initial?.orders ?? []).filter((o) => o.arrivedAt).map((o) => o.id)));
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const refresh = async ({opening = false} = {}) => {
    const ask = ++asked.current;
    let next: StaffBoardData | null;
    try {
      next = await within(getStaffBoard(), ANSWER_MS);
    } catch {
      if (heardAt.current === 0) heardAt.current = Date.now();
      if (Date.now() - heardAt.current >= LOST_AFTER_MS) setLostSince((was) => was ?? new Date(heardAt.current));
      return;
    }
    heardAt.current = Date.now();
    setLostSince(null);
    // An answer overtaken by a later question may be from before a ticket moved.
    if (ask !== asked.current) return;
    const orders = next?.orders ?? [];
    if (opening) {
      for (const order of orders.filter(isNewOrder)) {
        onOpen.current.add(order.id);
        rung.current.add(order.id);
      }
      for (const order of orders.filter((o) => o.arrivedAt)) greeted.current.add(order.id);
    }
    setBoard(next);
    const placed = orders.filter((o) => isNewOrder(o) && !rung.current.has(o.id));
    placed.forEach((o) => rung.current.add(o.id));
    const walkedIn = orders.filter((o) => o.arrivedAt && !greeted.current.has(o.id));
    walkedIn.forEach((o) => greeted.current.add(o.id));
    if (soundRef.current && placed.length > 0) ring(soundRef.current, 'order');
    // After a new order's tones, so the two never sound as one.
    if (soundRef.current && walkedIn.length > 0) ring(soundRef.current, 'arrival', placed.length > 0 ? 1.2 : 0);
  };
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  const signedIn = board !== null;
  useEffect(() => {
    if (!signedIn) return;
    heardAt.current = Date.now();
    // Each question waits for the last one's answer, so a slow connection is not asked faster than it can reply.
    let timer = 0;
    let live = true;
    const next = () => {
      timer = window.setTimeout(async () => {
        await refreshRef.current();
        if (live) next();
      }, POLL_MS);
    };
    next();
    // A tablet that woke, or whose wifi returned, catches up at once.
    const catchUp = () => document.visibilityState === 'visible' && void refreshRef.current();
    window.addEventListener('online', catchUp);
    document.addEventListener('visibilitychange', catchUp);
    return () => {
      live = false;
      window.clearTimeout(timer);
      window.removeEventListener('online', catchUp);
      document.removeEventListener('visibilitychange', catchUp);
    };
  }, [signedIn]);
  useAwake(signedIn);

  // While something still needs a person, it rings again; not at night, when an order for tomorrow can wait for the morning.
  const waiting = (board?.orders ?? []).some(isNewOrder);
  const lost = lostSince !== null;
  useEffect(() => {
    if (!sound || (!waiting && !lost)) return;
    if (lost) ring(sound, 'lost');
    const timer = window.setInterval(() => {
      if (isOpenAt(storefront, new Date(), closedDays)) ring(sound, lost ? 'lost' : 'order');
    }, RING_AGAIN_MS);
    return () => window.clearInterval(timer);
  }, [sound, waiting, lost, closedDays]);

  return {
    board,
    lostSince,
    refresh,
    signOut: () => setBoard(null),
    soundOn: sound !== null,
    turnOnSound: () => {
      const context = new AudioContext();
      ring(context, 'order');
      setSound(context);
    },
    /** Whether this order arrived after the board opened, and so is marked out. */
    isFresh: (order: StaffOrder) => isNewOrder(order) && !onOpen.current.has(order.id),
  };
}
