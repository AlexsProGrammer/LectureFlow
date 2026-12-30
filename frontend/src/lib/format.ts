/** Dates and numbers in the chosen language. */
export const formatDate = (value: string | number, language: string) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(new Date(value))

export const formatDateTime = (value: string | number, language: string) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

export const formatTime = (value: string | number, language: string) =>
  new Intl.DateTimeFormat(language, { timeStyle: 'short' }).format(new Date(value))

/** `percent` from 0 to 100. */
export const formatPercent = (percent: number, language: string) =>
  new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 0 }).format(percent / 100)

/** Such as "1 day 3 hr 5 min". */
export function formatDuration(minutes: number, language: string) {
  const parts: [number, 'day' | 'hour' | 'minute'][] = [
    [Math.floor(minutes / 1440), 'day'],
    [Math.floor((minutes % 1440) / 60), 'hour'],
    [minutes % 60, 'minute'],
  ]
  const shown = parts.filter(([value]) => value)
  return (shown.length ? shown : [parts[2]])
    .map(([value, unit]) => new Intl.NumberFormat(language, { style: 'unit', unit, unitDisplay: 'short' }).format(value))
    .join(' ')
}

export const formatNumber = (value: number, language: string) =>
  new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(value)
