import { Text, Tooltip } from '@mantine/core'
import { deepseekPriceWindow } from '@shared/deepseek-pricing'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { dayKind, type DurationParts, durationParts } from './deepseek-price-text'

type T = (key: string, options?: Record<string, unknown>) => string

function durationText(d: DurationParts, t: T): string {
  switch (d.kind) {
    case 'minutes':
      return t('{{n}} min', { n: d.n })
    case 'hours':
      return t('{{n}} h', { n: d.n })
    case 'hoursMinutes':
      return t('{{hours}} h {{minutes}} min', { hours: d.hours, minutes: d.minutes })
    case 'days':
      return t('{{n}} d', { n: d.n })
    case 'daysHours':
      return t('{{days}} d {{hours}} h', { days: d.days, hours: d.hours })
  }
}

/** "until 23:00 today", "until 04:00 tomorrow", "until Mon 04:00" (the user's time) */
function untilText(at: number, now: number, t: T): string {
  const d = new Date(at)
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  const kind = dayKind(at, now)
  if (kind === 'today') return t('until {{time}} today', { time })
  if (kind === 'tomorrow') return t('until {{time}} tomorrow', { time })
  return t('until {{when}}', { when: `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${time}` })
}

/**
 * DeepSeek's price now: half outside the peak hours (see shared/deepseek-pricing.ts). Green "½" while it is cheap, a
 * dim "peak" while it is not. The hint is one line of what matters: in peak, when the cheap time begins and how long
 * it lasts; in the cheap time, until when and how much is left. It only informs: nothing is sent anywhere.
 */
export function DeepSeekPriceBadge() {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => Date.now())
  // looked at again every minute: a laptop that slept, or a clock change, cannot leave it stale for long
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  const { peak, changeAt, endsAt } = deepseekPriceWindow(now)
  const label = peak
    ? t('Off-peak in {{in}}, lasts {{until}}', {
        in: durationText(durationParts(changeAt - now), t as T),
        until: untilText(endsAt, now, t as T),
      })
    : t('Off-peak {{until}} ({{left}} left)', {
        until: untilText(changeAt, now, t as T),
        left: durationText(durationParts(changeAt - now), t as T),
      })
  return (
    <Tooltip withArrow position="top" label={label}>
      <Text
        span
        size="xs"
        data-testid="deepseek-price-badge"
        data-peak={peak ? 'true' : 'false'}
        aria-label={peak ? (t('DeepSeek peak hours') ?? '') : (t('DeepSeek off-peak hours: half price') ?? '')}
        className={`flex-shrink-0 cursor-default select-none rounded px-1.5 py-[1px] ${peak ? 'text-chatbox-tertiary' : 'bg-green-500/15 text-green-600 font-medium'}`}
      >
        {peak ? t('peak') : t('½ price')}
      </Text>
    </Tooltip>
  )
}
