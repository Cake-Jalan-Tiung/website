// Headers every page and call answers with. An order page's address is its only key and /staff
// takes the kitchen's PIN, so no other site may frame these pages or read their addresses.

const HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  // Another site is told which site a visitor came from, never which page.
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Delivery asks where the customer is; nothing here uses the rest.
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()',
  // This host only: the subdomains that send email are not this Worker's to speak for.
  'Strict-Transport-Security': 'max-age=31536000',
};

/** The same response with the site's security headers; one a route set itself is kept. */
export function secured(response: Response): Response {
  // A response passed on from elsewhere has headers that cannot be written, so they are copied.
  const answer = new Response(response.body, response);
  for (const [name, value] of Object.entries(HEADERS)) if (!answer.headers.has(name)) answer.headers.set(name, value);
  return answer;
}
