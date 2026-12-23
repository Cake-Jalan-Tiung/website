// Doing something from a page: one at a time, say how it went, and show the result everywhere.
import {useState} from 'react';
import {useRouter} from '@tanstack/react-router';
import {useToast} from '@astryxdesign/core/Toast';
import {messageOf} from '../lib/message';

/**
 * Runs `work`, then reads the page's data again. Resolves true when it worked. A failure is told in a
 * toast, unless `onProblem` takes it (a form shows it beside its fields).
 */
export function useAction(): {isBusy: boolean; run: (work: () => Promise<unknown>, options?: {done?: string; onProblem?: (message: string) => void}) => Promise<boolean>} {
  const router = useRouter();
  const showToast = useToast();
  const [isBusy, setIsBusy] = useState(false);
  return {
    isBusy,
    async run(work, {done, onProblem} = {}) {
      setIsBusy(true);
      let problem: string | null = null;
      try {
        await work();
        // `sync` waits for the new data, so "Added" never shows over a list without it.
        await router.invalidate({sync: true});
      } catch (error) {
        problem = messageOf(error);
      }
      setIsBusy(false);
      if (problem === null) {
        if (done) showToast({body: done});
      } else if (onProblem) onProblem(problem);
      else showToast({body: problem, type: 'error'});
      return problem === null;
    },
  };
}
