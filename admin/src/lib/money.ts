// Money is integer sen from the database to the page. Ringgit exist only in what people type and read.

export type Sen = number;

const grouped = new Intl.NumberFormat('en-MY', {minimumFractionDigits: 2, maximumFractionDigits: 2});

/** 123456 → "RM 1,234.56"; negatives keep their sign in front. */
export const formatSen = (sen: Sen): string => `${sen < 0 ? '−' : ''}RM ${grouped.format(Math.abs(sen) / 100)}`;

/** 123456 → "1234.56", for files other systems read. */
export const plainRinggit = (sen: Sen): string => (sen / 100).toFixed(2);

/** What a person typed into a ringgit field, or null when it is not an amount of money. */
export function parseRinggit(text: string): Sen | null {
  const cleaned = text.replace(/^\s*RM/i, '').replace(/[,\s]/g, '');
  if (!/^\d{1,9}(\.\d{0,2})?$/.test(cleaned)) return null;
  const [ringgit = '0', sen = ''] = cleaned.split('.');
  return Number(ringgit) * 100 + Number(sen.padEnd(2, '0'));
}

/** `amount × numerator ÷ denominator`, to the nearest sen. Multiplies first, so no fraction is lost on the way. */
export const share = (amount: Sen, numerator: number, denominator: number): Sen => Math.round((amount * numerator) / denominator);

export const sum = (values: Iterable<number>): number => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};
