/**
 * DeepSeek's API is half the price outside the peak hours. Peak: 01:00-04:00 and 06:00-10:00 UTC, Monday to Friday,
 * except the public holidays of China; every other hour is off-peak, weekends and holidays in full.
 *
 * Within the peak hours the date in Beijing (UTC+8) is the date in UTC, so a holiday is looked up by the UTC date.
 * The holidays are the State Council's notices (国务院办公厅关于20XX年部分节假日安排的通知), one per year, published in
 * November: ADD THE NEXT YEAR'S EVERY NOVEMBER. A year that is not listed counts as having no holidays, which errs
 * to the side of showing "peak" on a day that may be cheap. A make-up working day on a weekend stays off-peak: the
 * rule names Monday to Friday only.
 */

/** [first day, last day] of each holiday, inclusive, as YYYY-MM-DD */
export const CHINA_HOLIDAYS: Record<number, [string, string][]> = {
  // 2026: notice of 2025-11-04 (国办发明电〔2025〕7号)
  2026: [
    ['2026-01-01', '2026-01-03'],
    ['2026-02-15', '2026-02-23'],
    ['2026-04-04', '2026-04-06'],
    ['2026-05-01', '2026-05-05'],
    ['2026-06-19', '2026-06-21'],
    ['2026-09-25', '2026-09-27'],
    ['2026-10-01', '2026-10-07'],
  ],
  // 2027: notice of 2026-11-05 (国办发明电〔2026〕10号)
  2027: [
    ['2027-01-01', '2027-01-03'],
    ['2027-02-05', '2027-02-13'],
    ['2027-04-03', '2027-04-05'],
    ['2027-05-01', '2027-05-05'],
    ['2027-06-09', '2027-06-09'],
    ['2027-09-15', '2027-09-15'],
    ['2027-10-01', '2027-10-07'],
  ],
}

/** [from, to) in hours of the UTC day */
export const PEAK_HOURS_UTC: [number, number][] = [
  [1, 4],
  [6, 10],
]

const DAY_MS = 86_400_000

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function isChinaHoliday(ms: number): boolean {
  const date = isoDate(ms)
  return (CHINA_HOLIDAYS[Number(date.slice(0, 4))] ?? []).some(([from, to]) => date >= from && date <= to)
}

export function isPeak(ms: number): boolean {
  const d = new Date(ms)
  const weekday = d.getUTCDay() // 0 Sunday
  if (weekday === 0 || weekday === 6 || isChinaHoliday(ms)) return false
  const hour = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600
  return PEAK_HOURS_UTC.some(([from, to]) => hour >= from && hour < to)
}

export interface PriceWindow {
  /** the API costs double now */
  peak: boolean
  /** when it changes (ms since the epoch) */
  changeAt: number
  /** when the state that begins at `changeAt` ends: the other change after that one */
  endsAt: number
}

/** The first moment after `from` at which the state differs from the one at `from` (looked for up to a month ahead) */
function nextChange(from: number): number {
  const peak = isPeak(from)
  const dayStart = Math.floor(from / DAY_MS) * DAY_MS
  const hours = PEAK_HOURS_UTC.flat().sort((a, b) => a - b)
  for (let day = 0; day <= 31; day++) {
    // the state can change only where a peak window starts or ends
    for (const hour of hours) {
      const at = dayStart + day * DAY_MS + hour * 3_600_000
      if (at > from && isPeak(at) !== peak) return at
    }
  }
  return from + 31 * DAY_MS
}

/**
 * The state at `now`, when it changes, and when the next state ends in its turn ("off-peak in 15 minutes, and it
 * lasts until 23:00"). A long holiday is well under the month that is looked ahead.
 */
export function deepseekPriceWindow(now: number): PriceWindow {
  const changeAt = nextChange(now)
  return { peak: isPeak(now), changeAt, endsAt: nextChange(changeAt) }
}
