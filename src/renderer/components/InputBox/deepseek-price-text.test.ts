import { describe, expect, it } from 'vitest'
import { dayKind, durationParts } from './deepseek-price-text'

describe('durationParts', () => {
  it('goes from minutes to hours to days, rounding up to the minute', () => {
    expect(durationParts(15 * 60_000)).toEqual({ kind: 'minutes', n: 15 })
    expect(durationParts(14.2 * 60_000)).toEqual({ kind: 'minutes', n: 15 })
    expect(durationParts(1)).toEqual({ kind: 'minutes', n: 1 })
    expect(durationParts(0)).toEqual({ kind: 'minutes', n: 1 })
    expect(durationParts(59 * 60_000)).toEqual({ kind: 'minutes', n: 59 })
    expect(durationParts(60 * 60_000)).toEqual({ kind: 'hours', n: 1 })
    expect(durationParts((3 * 60 + 40) * 60_000)).toEqual({ kind: 'hoursMinutes', hours: 3, minutes: 40 })
    expect(durationParts(24 * 3_600_000)).toEqual({ kind: 'days', n: 1 })
    expect(durationParts((50 * 60 + 5) * 60_000)).toEqual({ kind: 'daysHours', days: 2, hours: 2 })
  })
})

describe('dayKind', () => {
  it('tells today, tomorrow and other days by the local calendar, not by 24 hours', () => {
    const now = new Date(2026, 11, 18, 23, 30).getTime() // Friday evening
    expect(dayKind(new Date(2026, 11, 18, 23, 59).getTime(), now)).toBe('today')
    expect(dayKind(new Date(2026, 11, 19, 0, 10).getTime(), now)).toBe('tomorrow')
    expect(dayKind(new Date(2026, 11, 19, 23, 0).getTime(), now)).toBe('tomorrow')
    expect(dayKind(new Date(2026, 11, 21, 4, 0).getTime(), now)).toBe('other')
  })
})
