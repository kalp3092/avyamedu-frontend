import { useEffect, useState, useRef } from 'react'
import PropTypes from 'prop-types'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import Icon from './Icon'
import { formatLocalizedDate, formatLocalizedTime } from '../../utils/dateFormat'

function formatAbsenceDateTime(record, lang) {
  const datePart = record?.date ? formatLocalizedDate(record.date, lang) : ''
  const timePart = record?.created_at ? formatLocalizedTime(record.created_at, lang) : ''
  if (datePart && timePart) return `${datePart} • ${timePart}`
  return datePart || timePart || ''
}

export default function AbsenceDetailsModal({ open, onClose, studentId, initialAbsences = null }) {
  const { t, i18n } = useTranslation()
  const tRef = useRef(t)
  tRef.current = t
  const initialRef = useRef(initialAbsences)
  initialRef.current = initialAbsences

  const lang = i18n.language || 'en'
  const [absences, setAbsences] = useState(Array.isArray(initialAbsences) ? initialAbsences : [])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open || !studentId) return
    let cancelled = false
    async function loadAbsences() {
      setLoading(true)
      setError('')
      try {
        const res = await api.get('/attendance', {
          params: { student_id: studentId, status: 'absent' },
        })
        if (cancelled) return
        const list = Array.isArray(res.data) ? res.data : []
        const onlyAbsent = list.filter((r) => !r.status || r.status === 'absent')
        setAbsences(onlyAbsent)
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.detail || tRef.current('absenceDetails.failedToLoad'))
          if (Array.isArray(initialRef.current)) {
            setAbsences(initialRef.current)
          }
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    loadAbsences()
    return () => {
      cancelled = true
    }
  }, [open, studentId])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[150] bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('absenceDetails.title')}
    >
      <div
        className="w-full max-w-lg max-h-[85vh] flex flex-col bg-surface-container-lowest rounded-[28px] shadow-xl border border-outline-variant/30 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-4 border-b border-outline-variant/20 bg-surface-container-low/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-error/10 text-error flex items-center justify-center shrink-0">
              <Icon name="event_busy" className="text-xl" />
            </div>
            <div>
              <h2 className="text-base font-black text-on-surface">{t('absenceDetails.title')}</h2>
              <p className="text-[11px] font-semibold text-on-surface-variant">{t('absenceDetails.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center text-outline hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
            aria-label={t('common.close')}
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-4 space-y-3">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-on-surface-variant">
              <Icon name="progress_activity" className="animate-spin text-2xl text-primary" />
              <span className="text-xs font-semibold">{t('common.loading')}</span>
            </div>
          ) : error && absences.length === 0 ? (
            <div className="p-4 rounded-2xl bg-error-container text-error text-xs font-semibold flex items-center gap-2">
              <Icon name="error" className="text-base" />
              <span>{error}</span>
            </div>
          ) : absences.length === 0 ? (
            <div className="py-10 text-center space-y-2 bg-surface-container-low/40 rounded-2xl border border-dashed border-outline-variant/40 p-6">
              <Icon name="check_circle" className="text-3xl text-emerald-600 mx-auto" filled />
              <p className="text-xs font-bold text-on-surface">{t('absenceDetails.noAbsencesTitle')}</p>
              <p className="text-[11px] text-on-surface-variant font-medium">{t('absenceDetails.noAbsencesDesc')}</p>
            </div>
          ) : (
            absences.map((item, idx) => {
              const classLabel =
                item.class_label ||
                (item.grade && item.section ? `${item.grade}-${item.section}` : item.grade || t('studentProfile.notAvailable'))
              const teacherName =
                item.assigned_teacher_name ||
                item.teacher_name ||
                item.marked_by_name ||
                t('studentProfile.notAvailable')
              const subjectName = item.subject || t('studentAttendance.classSession')
              const dateTimeLabel = formatAbsenceDateTime(item, lang)

              return (
                <div
                  key={item.id || `${item.date}-${item.subject}-${idx}`}
                  className="p-4 rounded-2xl bg-surface-container-low/60 border border-outline-variant/30 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-error/10 text-error text-[10px] font-black uppercase">
                        {t('common.statusAbsent')}
                      </span>
                      <span className="text-xs font-bold text-on-surface">{subjectName}</span>
                    </div>
                    <span className="text-[11px] font-semibold text-on-surface-variant text-right">
                      {dateTimeLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-outline-variant/15 text-xs">
                    <div className="flex items-center gap-1.5 text-on-surface-variant">
                      <Icon name="class" className="text-sm text-primary shrink-0" />
                      <span className="font-semibold">{t('absenceDetails.classLabel')}:</span>
                      <span className="font-bold text-on-surface">{classLabel}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-on-surface-variant">
                      <Icon name="person" className="text-sm text-primary shrink-0" />
                      <span className="font-semibold">{t('absenceDetails.teacherLabel')}:</span>
                      <span className="font-bold text-on-surface truncate">{teacherName}</span>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-outline-variant/20 flex justify-end bg-surface-container-low/30">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:opacity-95 transition-opacity cursor-pointer"
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  )
}

AbsenceDetailsModal.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  studentId: PropTypes.string,
  initialAbsences: PropTypes.array,
}
