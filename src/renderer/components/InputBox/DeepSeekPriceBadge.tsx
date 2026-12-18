import { Text, Tooltip } from '@mantine/core'
import { deepseekPriceWindow } from '@shared/deepseek-pricing'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** When the price changes, in the user's time (the date too when it is not today) and in UTC */
function whenText(changeAt: number, now: number): { local: string; utc: string } {
  const d = new Date(changeAt)
  const sameDay = new Date(now).toDateString() === d.toDateString()
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  return {
    local: sameDay
      ? time
      : `${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`,
    utc: `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`,
  }
}

/**
 * DeepSeek's price now: half outside the peak hours (see shared/deepseek-pricing.ts). Green "½" while it is cheap, a
 * dim "peak" while it is not; the hint says until when, in the user's time. It only informs: nothing is sent anywhere.
 */
export function DeepSeekPriceBadge() {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => Date.now())
  // looked at again every minute: a laptop that slept, or a clock change, cannot leave it stale for long
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  const { peak, changeAt } = deepseekPriceWindow(now)
  const when = whenText(changeAt, now)
  const label = peak
    ? t('DeepSeek peak hours: the price is double until {{local}} your time ({{utc}} UTC).', when)
    : t('DeepSeek off-peak hours: half the price until {{local}} your time ({{utc}} UTC).', when)
  return (
    <Tooltip
      withArrow
      multiline
      w={260}
      position="top"
      label={`${label} ${t('Peak: 01:00-04:00 and 06:00-10:00 UTC, Monday to Friday, except the public holidays of China.')}`}
    >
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
