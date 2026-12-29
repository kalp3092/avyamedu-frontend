import { formatComplaintLine, formatComplaintType } from '../constants/complaintData'

const STATUS_GU = {
  present: 'હાજર',
  absent: 'ગેરહાજર',
  late: 'મોડું',
  approved: 'મંજૂર',
  rejected: 'નકારેલ',
  pending: 'બાકી',
}

const STATUS_EN = {
  present: 'Present',
  absent: 'Absent',
  late: 'Late',
  approved: 'Approved',
  rejected: 'Rejected',
  pending: 'Pending',
}

export function formatComplaintTextForDisplay(rawText, isGu = false) {
  if (!rawText) return ''
  return String(rawText)
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      if (line.startsWith('Custom: ')) {
        const note = line.slice('Custom: '.length)
        return isGu ? `કસ્ટમ નોંધ: ${note}` : `Custom: ${note}`
      }
      return formatComplaintLine(line, isGu)
    })
    .join('\n')
}

function buildComplaintMessage(subject, complaintType, complaintText, isGu) {
  const subj = subject || (isGu ? 'વર્ગ' : 'Class')
  const localizedType = formatComplaintType(complaintType, isGu)
  const typePrefix = localizedType ? `[${localizedType}] ` : ''
  const formattedBody = complaintText ? formatComplaintTextForDisplay(complaintText, isGu) : ''
  if (isGu) {
    return formattedBody
      ? `${subj} માટે શિક્ષકની નોંધ ઉમેરવામાં આવી છે: ${typePrefix}${formattedBody}`
      : `${subj} માટે શિક્ષકની નોંધ ઉમેરવામાં આવી છે. કૃપા કરીને તમારા એકાઉન્ટ સેટિંગ્સમાં તપાસો.`
  }
  return formattedBody
    ? `A teacher remark was recorded for ${subj}: ${typePrefix}${formattedBody}`
    : `A teacher remark was recorded for ${subj}: ${typePrefix}Please review in your account settings.`
}

function translateFromI18nKey(key, params = {}, isGu = false, fallbackTitle = '', fallbackMessage = '') {
  const subject = params.subject || (isGu ? 'વર્ગ' : 'class')
  const classLabel = params.class_label || ''
  switch (key) {
    case 'attendance': {
      const st = String(params.status || '').toLowerCase()
      const statusText = isGu ? (params.status_gu || STATUS_GU[st] || st) : (params.status_en || STATUS_EN[st] || st)
      return {
        title: isGu ? 'હાજરી અપડેટ' : 'Attendance Updated',
        message: isGu
          ? `${subject}${classLabel ? ` (ધોરણ ${classLabel})` : ''} માટે તમારી હાજરી ${statusText} તરીકે નોંધાઈ છે.`
          : `Your attendance for ${subject}${classLabel ? ` (Class ${classLabel})` : ''} has been marked ${statusText}.`,
      }
    }
    case 'complaint': {
      return {
        title: isGu ? 'શિક્ષકની નોંધ / ફરિયાદ' : 'Teacher Remark / Complaint',
        message: buildComplaintMessage(params.subject, params.complaint_type, params.complaint_text, isGu),
      }
    }
    case 'homework': {
      const hwTitle = params.title || ''
      return {
        title: isGu ? `નવું ગૃહકાર્ય: ${hwTitle}` : `New Homework: ${hwTitle}`,
        message: isGu
          ? `${subject} માં નવું ગૃહકાર્ય આપવામાં આવ્યું છે${params.due_date ? ` (અંતિમ તારીખ: ${params.due_date})` : ''}.${params.description ? `\n${params.description}` : ''}`
          : `New homework in ${subject}${params.due_date ? ` (Due: ${params.due_date})` : ''}.${params.description ? `\n${params.description}` : ''}`,
      }
    }
    case 'result': {
      const testTitle = params.test_title || (isGu ? 'કસોટી' : 'Test')
      return {
        title: isGu ? `નવું પરિણામ: ${subject}` : `New Result: ${subject}`,
        message: isGu
          ? `${testTitle} ના પરિણામ જાહેર થયા છે: ${params.marks_obtained ?? ''}/${params.total_marks ?? ''} (${params.percentage ?? ''}%)`
          : `Results published for ${testTitle}: ${params.marks_obtained ?? ''}/${params.total_marks ?? ''} (${params.percentage ?? ''}%)`,
      }
    }
    case 'leave_request': {
      return {
        title: isGu ? 'નવી રજા વિનંતી' : 'New Leave Request',
        message: isGu
          ? `${params.requester_name || 'વપરાશકર્તા'} એ ${params.start_date || ''} થી ${params.end_date || ''} સુધી રજા માટે અરજી કરી છે.`
          : `${params.requester_name || 'User'} requested leave from ${params.start_date || ''} to ${params.end_date || ''}.`,
      }
    }
    case 'leave_decision': {
      const st = String(params.status || '').toLowerCase()
      const stLabel = isGu ? (STATUS_GU[st] || st) : (STATUS_EN[st] || st)
      return {
        title: isGu ? `રજા વિનંતી ${stLabel}` : `Leave ${stLabel}`,
        message: isGu
          ? `${params.start_date || ''} થી ${params.end_date || ''} સુધીની તમારી રજા વિનંતી ${stLabel} કરવામાં આવી છે.${params.remarks ? ` નોંધ: ${params.remarks}` : ''}`
          : `Your leave request (${params.start_date || ''} to ${params.end_date || ''}) has been ${stLabel}.${params.remarks ? ` Remarks: ${params.remarks}` : ''}`,
      }
    }
    case 'study_material': {
      return {
        title: isGu ? `નવું અભ્યાસ સાહિત્ય: ${params.title || ''}` : `New Study Material: ${params.title || ''}`,
        message: isGu
          ? `${subject} માટે નવું અભ્યાસ સાહિત્ય અપલોડ કરવામાં આવ્યું છે.`
          : `New study material uploaded for ${subject}.`,
      }
    }
    case 'test': {
      return {
        title: isGu ? `નવી કસોટી: ${params.title || ''}` : `New Test: ${params.title || ''}`,
        message: isGu
          ? `${subject} માટે નવી કસોટી અને જવાબ ચાવી અપલોડ કરવામાં આવી છે.`
          : `New test and answer key uploaded for ${subject}.`,
      }
    }
    case 'schedule': {
      return {
        title: isGu ? 'સમયપત્રક અપડેટ' : 'Schedule Updated',
        message: isGu
          ? `${subject}${params.title ? ` — ${params.title}` : ''}${params.when ? ` (${params.when})` : ''}`
          : `${subject}${params.title ? ` — ${params.title}` : ''}${params.when ? ` (${params.when})` : ''}`,
      }
    }
    case 'chat': {
      if (params.attachment_only) {
        return {
          title: fallbackTitle || (isGu ? 'નવો સંદેશ' : 'New Message'),
          message: isGu ? '📎 જોડાણ' : '📎 Attachment',
        }
      }
      return { title: fallbackTitle, message: fallbackMessage }
    }
    case 'test_notification': {
      return {
        title: isGu ? 'અવ્યમ એજ્યુ સૂચના' : 'Avyam Edu Notification',
        message: isGu
          ? 'પરીક્ષણ સૂચના: પોપઅપ ચેતવણી, અવાજ અને 3-સેકન્ડનું હોવરિંગ બેનર કાર્યરત છે!'
          : 'Test notification: popup alert, sound, and 3-second hovering banner working!',
      }
    }
    default:
      return { title: fallbackTitle, message: fallbackMessage }
  }
}

function translateLegacyNotification(notif, isGu) {
  const rawTitle = String(notif?.title || '')
  const rawMsg = String(notif?.message || '')
  const data = notif?.data || {}

  if (notif?.type === 'complaint' || rawTitle.startsWith('Teacher Remark')) {
    const fullText = data.complaint_text || ''
    const subject = data.subject || ''
    const ctype = data.complaint_type || ''
    if (fullText) {
      return {
        title: isGu ? 'શિક્ષકની નોંધ / ફરિયાદ' : 'Teacher Remark / Complaint',
        message: buildComplaintMessage(subject, ctype, fullText, isGu),
      }
    }
    if (isGu) {
      const m = rawMsg.match(/^A teacher remark was recorded for ([^:]+):\s*(.*)$/s)
      if (m) {
        return {
          title: 'શિક્ષકની નોંધ / ફરિયાદ',
          message: `${m[1]} માટે શિક્ષકની નોંધ ઉમેરવામાં આવી છે: ${formatComplaintTextForDisplay(m[2], true)}`,
        }
      }
    }
  }

  if (!isGu) {
    return { title: rawTitle, message: rawMsg }
  }

  // Legacy English -> Gujarati fallback
  if (rawTitle === 'Attendance Updated') {
    const m = rawMsg.match(/^Your attendance for (.+?) \(Class ([^)]+)\) has been marked (Present|Absent|Late)\.?$/i)
    if (m) {
      const stGu = STATUS_GU[m[3].toLowerCase()] || m[3]
      return {
        title: 'હાજરી અપડેટ',
        message: `${m[1]} (ધોરણ ${m[2]}) માટે તમારી હાજરી ${stGu} તરીકે નોંધાઈ છે.`,
      }
    }
    return { title: 'હાજરી અપડેટ', message: rawMsg }
  }

  if (rawTitle === 'Avyam Edu Notification' && rawMsg.includes('Test notification:')) {
    return {
      title: 'અવ્યમ એજ્યુ સૂચના',
      message: 'પરીક્ષણ સૂચના: પોપઅપ ચેતવણી, અવાજ અને 3-સેકન્ડનું હોવરિંગ બેનર કાર્યરત છે!',
    }
  }

  if (/^New homework:/i.test(rawTitle)) {
    const title = rawTitle.replace(/^New homework:/i, 'નવું ગૃહકાર્ય:')
    const msg = rawMsg
      .replace(/^New homework in ([^\n]+?)(?:\s*\(Due:\s*([^)]+)\))?\.?(?=\n|$)/i, (_, s, d) => `${s} માં નવું ગૃહકાર્ય આપવામાં આવ્યું છે${d ? ` (અંતિમ તારીખ: ${d})` : ''}.`)
      .replace(/^New homework:\s*/i, 'નવું ગૃહકાર્ય: ')
      .replace(/\bDue:\s*/gi, 'અંતિમ તારીખ: ')
      .replace(/\bDue\s+/gi, 'અંતિમ તારીખ: ')
    return { title, message: msg }
  }

  if (/^New result:/i.test(rawTitle)) {
    const title = rawTitle.replace(/^New result:/i, 'નવું પરિણામ:')
    const msg = rawMsg
      .replace(/^Results published for (.+?):\s*(.+)$/i, (_, tTitle, scorePart) => `${tTitle} ના પરિણામ જાહેર થયા છે: ${scorePart}`)
      .replace(/^You scored (\S+) \(([^)]+)\) in (.+?)\.?$/i, (_, marks, pct, tTitle) => `${tTitle} માં તમારા ગુણ ${marks} (${pct}) છે.`)
    return { title, message: msg }
  }

  if (/^New leave request$/i.test(rawTitle)) {
    let msg = rawMsg
    const mType = rawMsg.match(/^(.+?) requested (.+?) \((.+?) to (.+?)\)$/)
    const mFrom = rawMsg.match(/^(.+?) requested leave from (.+?) to (.+?)\.?$/)
    if (mType) {
      msg = `${mType[1]} એ ${mType[2]} રજા (${mType[3]} થી ${mType[4]}) માટે અરજી કરી છે.`
    } else if (mFrom) {
      msg = `${mFrom[1]} એ ${mFrom[2]} થી ${mFrom[3]} સુધી રજા માટે અરજી કરી છે.`
    }
    return { title: 'નવી રજા વિનંતી', message: msg }
  }

  const leaveDecMatch = rawTitle.match(/^Leave\s+(approved|rejected)$/i)
  if (leaveDecMatch) {
    const st = leaveDecMatch[1].toLowerCase()
    const stLabel = STATUS_GU[st] || st
    let msg = rawMsg
    const mRange = rawMsg.match(/^Your leave request \((.+?) to (.+?)\) has been (approved|rejected)\.(?:\s*Remarks:\s*(.*))?$/i)
    const mWas = rawMsg.match(/^Your leave request was (approved|rejected)(?::\s*(.+))?\.?$/i)
    if (mRange) {
      const decLabel = STATUS_GU[mRange[3].toLowerCase()] || mRange[3]
      msg = `${mRange[1]} થી ${mRange[2]} સુધીની તમારી રજા વિનંતી ${decLabel} કરવામાં આવી છે.${mRange[4] ? ` નોંધ: ${mRange[4]}` : ''}`
    } else if (mWas) {
      const decLabel = STATUS_GU[mWas[1].toLowerCase()] || mWas[1]
      msg = mWas[2]
        ? `તમારી રજાની અરજી ${decLabel} કરવામાં આવી છે: ${mWas[2]}`
        : `તમારી રજાની અરજી ${decLabel} કરવામાં આવી છે.`
    }
    return { title: `રજા વિનંતી ${stLabel}`, message: msg }
  }

  if (rawTitle === 'Schedule Updated') {
    const msg = rawMsg
      .replace(/^Schedule changed:\s*/i, 'સમયપત્રકમાં ફેરફાર: ')
      .replace(/\son\s(\d{4}-\d{2}-\d{2})\.?$/, ' ($1)')
    return { title: 'સમયપત્રક અપડેટ', message: msg }
  }

  if (/^New study material:/i.test(rawTitle)) {
    const title = rawTitle.replace(/^New study material:/i, 'નવું અભ્યાસ સાહિત્ય:')
    let msg = rawMsg
    if (/^A new study material was added\.?$/i.test(rawMsg)) {
      msg = 'નવું અભ્યાસ સાહિત્ય ઉમેરવામાં આવ્યું છે.'
    } else {
      msg = rawMsg.replace(/^New study material uploaded for (.+?)\.?$/i, (_, s) => `${s} માટે નવું અભ્યાસ સાહિત્ય અપલોડ કરવામાં આવ્યું છે.`)
    }
    return { title, message: msg }
  }

  if (/^New test:/i.test(rawTitle)) {
    const title = rawTitle.replace(/^New test:/i, 'નવી કસોટી:')
    let msg = rawMsg
    if (/^A new test paper was added\.?$/i.test(rawMsg)) {
      msg = 'નવું પ્રશ્નપત્ર ઉમેરવામાં આવ્યું છે.'
    } else {
      msg = rawMsg.replace(/^New test and answer key uploaded for (.+?)\.?$/i, (_, s) => `${s} માટે નવી કસોટી અને જવાબ ચાવી અપલોડ કરવામાં આવી છે.`)
    }
    return { title, message: msg }
  }

  if (notif?.type === 'chat' && rawMsg === '📎 Attachment') {
    return { title: rawTitle, message: '📎 જોડાણ' }
  }

  return { title: rawTitle, message: rawMsg }
}

export function resolveNotificationContent(notif, lang = 'en') {
  if (!notif) return { title: '', message: '' }
  const isGu = lang === 'gu'
  const data = notif.data || {}

  // Ensure full teacher remark text is never truncated (R6)
  if (notif.type === 'complaint' && data.complaint_text) {
    const title = isGu
      ? (data.title_gu || 'શિક્ષકની નોંધ / ફરિયાદ')
      : (data.title_en || 'Teacher Remark / Complaint')
    const directMsg = isGu ? data.message_gu : data.message_en
    // Use direct bilingual message only if it includes the full complaint_text without '...' or '…' truncation
    const rawCtext = String(data.complaint_text)
    const isTruncated = Boolean(
      directMsg &&
      ((directMsg.endsWith('...') && !rawCtext.endsWith('...')) ||
        (directMsg.endsWith('\u2026') && !rawCtext.endsWith('\u2026')))
    )
    const message = directMsg && !isTruncated
      ? directMsg
      : buildComplaintMessage(data.subject, data.complaint_type, data.complaint_text, isGu)
    return { title, message }
  }

  if (isGu && (data.title_gu || data.message_gu)) {
    return {
      title: data.title_gu || notif.title || '',
      message: data.message_gu || notif.message || '',
    }
  }

  if (!isGu && (data.title_en || data.message_en)) {
    return {
      title: data.title_en || notif.title || '',
      message: data.message_en || notif.message || '',
    }
  }

  if (data.i18n_key) {
    return translateFromI18nKey(data.i18n_key, data.i18n_params || data, isGu, notif.title, notif.message)
  }

  return translateLegacyNotification(notif, isGu)
}
