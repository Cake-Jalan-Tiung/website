/** What to tell someone about an error: a refusal says why, anything else says to try again. */
export const messageOf = (error: unknown): string => (error instanceof Error && error.message ? error.message : 'Something went wrong. Try again.');
