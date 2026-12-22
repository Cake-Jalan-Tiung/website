// How often one connection may do what costs the shop something at someone else's API: open a
// purchase, price a ride. The limits are set in cloudflare.config.ts.

/** Whether `key` has gone past the limit. A limiter that cannot answer lets the customer through: it guards against scripts, and must not stop orders. */
export async function isThrottled(limiter: RateLimit, key: string): Promise<boolean> {
  try {
    return !(await limiter.limit({key})).success;
  } catch (error) {
    console.error('Rate limit not checked', error);
    return false;
  }
}
