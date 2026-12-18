/** A time span as the parts the hint is written from: minutes under an hour, hours and minutes under a day, days and hours */
export type DurationParts =
  | { kind: 'minutes'; n: number }
  | { kind: 'hours'; n: number }
  | { kind: 'hoursMinutes'; hours: number; minutes: number }
  | { kind: 'days'; n: number }
  | { kind: 'daysHours'; days: number; hours: number }

/** Rounded up to a whole minute, so that it never says "0 min" while there is time left */
export function durationParts(ms: number): DurationParts {
  const total = Math.max(1, Math.ceil(ms / 60_000))
  if (total < 60) return { kind: 'minutes', n: total }
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  if (hours < 24) return minutes === 0 ? { kind: 'hours', n: hours } : { kind: 'hoursMinutes', hours, minutes }
  const days = Math.floor(hours / 24)
  const rest = hours % 24
  return rest === 0 ? { kind: 'days', n: days } : { kind: 'daysHours', days, hours: rest }
}

/** Where a moment stands against now in the user's calendar: today, tomorrow, or another day */
export function dayKind(at: number, now: number): 'today' | 'tomorrow' | 'other' {
  const day = (ms: number) => {
    const d = new Date(ms)
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  }
  const diff = Math.round((day(at) - day(now)) / 86_400_000)
  return diff === 0 ? 'today' : diff === 1 ? 'tomorrow' : 'other'
}
