import { describe, expect, it } from 'vitest'
import { deepseekPriceWindow, isChinaHoliday, isPeak } from './deepseek-pricing'

const at = (iso: string) => Date.parse(`${iso}Z`)

describe('DeepSeek peak hours', () => {
  it('peak is 01-04 and 06-10 UTC on weekdays, the end of a window already off-peak', () => {
    // Wednesday 2026-12-16
    expect(isPeak(at('2026-12-16T00:59:59'))).toBe(false)
    expect(isPeak(at('2026-12-16T01:00:00'))).toBe(true)
    expect(isPeak(at('2026-12-16T03:59:59'))).toBe(true)
    expect(isPeak(at('2026-12-16T04:00:00'))).toBe(false)
    expect(isPeak(at('2026-12-16T05:59:59'))).toBe(false)
    expect(isPeak(at('2026-12-16T06:00:00'))).toBe(true)
    expect(isPeak(at('2026-12-16T09:59:59'))).toBe(true)
    expect(isPeak(at('2026-12-16T10:00:00'))).toBe(false)
    expect(isPeak(at('2026-12-16T18:00:00'))).toBe(false)
  })

  it('weekends are off-peak all day', () => {
    expect(isPeak(at('2026-12-19T02:00:00'))).toBe(false) // Saturday
    expect(isPeak(at('2026-12-20T07:00:00'))).toBe(false) // Sunday
    expect(isPeak(at('2026-12-21T07:00:00'))).toBe(true) // Monday
    expect(isPeak(at('2026-12-18T07:00:00'))).toBe(true) // Friday
  })

  it('public holidays of China are off-peak, the days around them are not', () => {
    // Golden Week 2026: 1-7 October; 30 September is a Wednesday, 8 October a Thursday
    expect(isChinaHoliday(at('2026-10-01T00:00:00'))).toBe(true)
    expect(isPeak(at('2026-10-02T07:00:00'))).toBe(false)
    expect(isPeak(at('2026-10-07T07:00:00'))).toBe(false)
    expect(isPeak(at('2026-09-30T07:00:00'))).toBe(true)
    expect(isPeak(at('2026-10-08T07:00:00'))).toBe(true)
    // 2027: Dragon Boat is a single Wednesday, 9 June
    expect(isPeak(at('2027-06-09T07:00:00'))).toBe(false)
    expect(isPeak(at('2027-06-10T07:00:00'))).toBe(true)
    // Spring Festival 2027 (5-13 February) and the weekday after it
    expect(isPeak(at('2027-02-10T02:00:00'))).toBe(false)
    expect(isPeak(at('2027-02-15T02:00:00'))).toBe(true)
  })

  it('a year with no list has no holidays', () => {
    expect(isChinaHoliday(at('2031-10-01T00:00:00'))).toBe(false)
    expect(isPeak(at('2031-10-01T07:00:00'))).toBe(true) // Wednesday
  })
})

describe('deepseekPriceWindow', () => {
  it('names the next change and the one after it', () => {
    expect(deepseekPriceWindow(at('2026-12-16T02:30:00'))).toEqual({
      peak: true,
      changeAt: at('2026-12-16T04:00:00'),
      endsAt: at('2026-12-16T06:00:00'),
    })
    expect(deepseekPriceWindow(at('2026-12-16T04:30:00'))).toEqual({
      peak: false,
      changeAt: at('2026-12-16T06:00:00'),
      endsAt: at('2026-12-16T10:00:00'),
    })
    expect(deepseekPriceWindow(at('2026-12-16T07:00:00'))).toEqual({
      peak: true,
      changeAt: at('2026-12-16T10:00:00'),
      endsAt: at('2026-12-17T01:00:00'),
    })
  })

  it('skips the days that never change: after the last window of Friday the cheap time runs to Monday', () => {
    expect(deepseekPriceWindow(at('2026-12-18T11:00:00'))).toEqual({
      peak: false,
      changeAt: at('2026-12-21T01:00:00'),
      endsAt: at('2026-12-21T04:00:00'),
    })
    expect(deepseekPriceWindow(at('2026-12-19T12:00:00')).changeAt).toBe(at('2026-12-21T01:00:00'))
    // in the peak of Friday the off-peak that begins lasts only until the next window
    expect(deepseekPriceWindow(at('2026-12-18T07:00:00'))).toEqual({
      peak: true,
      changeAt: at('2026-12-18T10:00:00'),
      endsAt: at('2026-12-21T01:00:00'),
    })
  })

  it('skips a holiday week: off-peak until the first working day', () => {
    // Spring Festival 2027 ends on Saturday 13 February; Monday 15th is the first working day
    expect(deepseekPriceWindow(at('2027-02-04T12:00:00')).changeAt).toBe(at('2027-02-15T01:00:00'))
    // Golden Week 2026 ends on Wednesday 7 October: Thursday 8th at 01:00 is the first peak
    expect(deepseekPriceWindow(at('2026-09-30T11:00:00')).changeAt).toBe(at('2026-10-08T01:00:00'))
    // the peak before a holiday: the cheap time that follows runs to the end of the holiday
    expect(deepseekPriceWindow(at('2026-09-30T07:00:00'))).toMatchObject({
      peak: true,
      changeAt: at('2026-09-30T10:00:00'),
      endsAt: at('2026-10-08T01:00:00'),
    })
  })
})
