// The short traditional reading of a janma nakshatra (1..27), shared by the paid reports.
// [symbol and deity, nature, in a partnership]; languages without a reading fall back to English.
import NAK_READ from '../../i18n/nakshatra-readings.json' with { type: 'json' };

export function nakReading(lang: string, n: number): [string, string, string] {
  const list = ((NAK_READ as any)[lang] ?? NAK_READ.en) as string[][];
  return ((list[n - 1] ?? NAK_READ.en[n - 1]) as [string, string, string]);
}
