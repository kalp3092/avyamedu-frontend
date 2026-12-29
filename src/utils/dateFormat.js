// Shared dd/mm/yyyy date formatting and locale-aware helpers.

export function getDateLocale(lang) {
  return lang === 'gu' ? 'gu-IN' : 'en-US'
}

export function normalizeUtcTimestamp(input) {
  if (!input || typeof input !== 'string') return input
  const s = input.trim()
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) {
    return `${s.replace(' ', 'T')}Z`
  }
  return s
}

export function parseDateInput(dateInput) {
  if (!dateInput) return null
  const d = dateInput instanceof Date ? dateInput : new Date(normalizeUtcTimestamp(dateInput))
  return isNaN(d.getTime()) ? null : d
}

function getGuPeriodLabel(hour) {
  if (hour >= 4 && hour < 12) return 'સવારે'
  if (hour >= 12 && hour < 16) return 'બપોરે'
  if (hour >= 16 && hour < 20) return 'સાંજે'
  return 'રાત્રે'
}

export function formatDateDMY(dateInput) {
  if (!dateInput) return ''
  const d = parseDateInput(dateInput)
  if (!d) return ''
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  return `${day}/${month}/${year}`
}

export function formatDateTimeDMY(dateInput) {
  if (!dateInput) return ''
  const d = parseDateInput(dateInput)
  if (!d) return ''
  const hours = String(d.getHours()).padStart(2, '0')
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${formatDateDMY(d)} ${hours}:${minutes}`
}

export function formatIsoDateDMY(isoDateStr) {
  if (!isoDateStr) return ''
  const [year, month, day] = isoDateStr.split('-')
  if (!year || !month || !day) return formatDateDMY(isoDateStr)
  return `${day}/${month}/${year}`
}

export function formatLocalizedDate(dateInput, lang = 'en', options = { month: 'short', day: 'numeric', year: 'numeric' }) {
  if (!dateInput) return ''
  const d = parseDateInput(dateInput)
  if (!d) return String(dateInput)
  return d.toLocaleDateString(getDateLocale(lang), options)
}

export function formatLocalizedTime(dateInput, lang = 'en', options = { hour: '2-digit', minute: '2-digit' }) {
  if (!dateInput) return ''
  const d = parseDateInput(dateInput)
  if (!d) return ''
  if (lang === 'gu' && options?.hour12 !== false) {
    const hrs = d.getHours()
    const mins = d.getMinutes()
    const h12 = hrs % 12 === 0 ? 12 : hrs % 12
    const period = getGuPeriodLabel(hrs)
    if (options?.minute === undefined && options?.hour === 'numeric') {
      return `${period} ${h12}`
    }
    const hStr = options?.hour === '2-digit' ? String(h12).padStart(2, '0') : String(h12)
    return `${period} ${hStr}:${String(mins).padStart(2, '0')}`
  }
  return d.toLocaleTimeString(getDateLocale(lang), options)
}

export function formatLocalizedDateTime(dateInput, lang = 'en') {
  if (!dateInput) return ''
  const d = parseDateInput(dateInput)
  if (!d) return ''
  const datePart = formatLocalizedDate(d, lang, { month: 'short', day: 'numeric', year: 'numeric' })
  const timePart = formatLocalizedTime(d, lang, { hour: '2-digit', minute: '2-digit' })
  return `${datePart}, ${timePart}`
}

export function getLocalDateYYYYMMDD(d = new Date()) {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
