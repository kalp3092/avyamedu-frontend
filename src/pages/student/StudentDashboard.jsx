import { useEffect, useState, useRef, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../context/AuthContext'
import { useNotifications } from '../../context/NotificationContext'
import api from '../../api/axios'
import DashboardLayout from '../../components/layout/DashboardLayout'
import Icon from '../../components/common/Icon'
import PointsCard from '../../components/common/PointsCard'
import AbsenceDetailsModal from '../../components/common/AbsenceDetailsModal'
import AttendanceDonut from '../../components/charts/AttendanceDonut'
import PerformanceAreaChart from '../../components/charts/PerformanceAreaChart'
import SubjectMasteryRadar from '../../components/charts/SubjectMasteryRadar'
import TestResultsPieChart from '../../components/charts/TestResultsPieChart'
import SubjectAttendanceBars from '../../components/charts/SubjectAttendanceBars'
import { formatComplaintLine, formatComplaintType } from '../../constants/complaintData'
import { formatLocalizedDate, getLocalDateYYYYMMDD } from '../../utils/dateFormat'
import { resolveNotificationContent } from '../../utils/notificationL10n'

export default function StudentDashboard() {
  const { user } = useAuth() || {}
  const { unreadCount = 0, unreadLoaded } = useNotifications() || {}
  const { t, i18n } = useTranslation()
  const lang = i18n?.language || user?.preferred_language || 'en'
  const isGu = lang === 'gu'
  const navigate = useNavigate()

  const [stats, setStats] = useState({
    attendance_percentage: 0,
    average_score: 0,
    total_tests: 0,
    absent_distinct_days: 0,
    attendance_points: { total_attendance_points: 0, current_streak: 0 },
    test_points: { total_test_points: 0, test_count: 0, breakdown: [] },
    total_points: 0,
    weekly_attendance: [],
    performance_trend: []
  })
  const [leaderboard, setLeaderboard] = useState([])
  const [todayAbsences, setTodayAbsences] = useState([])
  const [complaints, setComplaints] = useState([])
  const [resultRemarks, setResultRemarks] = useState([])
  const [absenceModalOpen, setAbsenceModalOpen] = useState(false)
  const [loading, setLoading] = useState(true)

  const refreshAttendanceAndRemarks = useCallback(async () => {
    if (!user?.id) return
    const todayStr = getLocalDateYYYYMMDD()
    try {
      const [todayAttRes, complaintsRes, resultsRes] = await Promise.all([
        api.get('/attendance', { params: { student_id: user.id, date: todayStr } }).catch(() => ({ data: [] })),
        api.get('/attendance/complaints/my').catch(() => ({ data: [] })),
        api.get('/results', { params: { student_id: user.id } }).catch(() => ({ data: [] })),
      ])
      const attList = Array.isArray(todayAttRes.data) ? todayAttRes.data : []
      setTodayAbsences(attList.filter((r) => r.status === 'absent'))
      setComplaints(Array.isArray(complaintsRes.data) ? complaintsRes.data : [])
      const resultsList = Array.isArray(resultsRes.data) ? resultsRes.data : []
      setResultRemarks(resultsList.filter((r) => r.remarks && String(r.remarks).trim().length > 0))
    } catch (err) {
      console.error('Failed to refresh today absences and remarks:', err)
    }
  }, [user?.id])

  useEffect(() => {
    async function fetchDashboardData() {
      if (!user?.student_id && !user?.id) {
        setLoading(false)
        return
      }
      const todayStr = getLocalDateYYYYMMDD()
      try {
        const [statsRes, lbRes, todayAttRes, complaintsRes, resultsRes] = await Promise.all([
          user?.student_id ? api.get(`/students/${user.student_id}/stats`) : Promise.resolve({ data: null }),
          api.get('/students/leaderboard').catch(() => ({ data: [] })),
          user?.id ? api.get('/attendance', { params: { student_id: user.id, date: todayStr } }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
          api.get('/attendance/complaints/my').catch(() => ({ data: [] })),
          user?.id ? api.get('/results', { params: { student_id: user.id } }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        ])
        if (statsRes?.data) {
          setStats(statsRes.data)
        }
        if (lbRes?.data) {
          setLeaderboard(lbRes.data)
        }
        const attList = Array.isArray(todayAttRes?.data) ? todayAttRes.data : []
        setTodayAbsences(attList.filter((r) => r.status === 'absent'))
        setComplaints(Array.isArray(complaintsRes?.data) ? complaintsRes.data : [])
        const resultsList = Array.isArray(resultsRes?.data) ? resultsRes.data : []
        setResultRemarks(resultsList.filter((r) => r.remarks && String(r.remarks).trim().length > 0))
      } catch (err) {
        console.error('Failed to load real dashboard stats:', err)
      } finally {
        setLoading(false)
      }
    }
    fetchDashboardData()
  }, [user?.id, user?.student_id, user?.grade, user?.section])

  // Attendance & complaint notification sync driven by NotificationContext unreadCount
  const [attendancePopup, setAttendancePopup] = useState(null)
  const seenNotifIds = useRef(new Set())
  const isFirstPoll = useRef(true)
  const prevUnreadCountRef = useRef(null)
  const popupTimerRef = useRef(null)

  useEffect(() => {
    seenNotifIds.current = new Set()
    isFirstPoll.current = true
    prevUnreadCountRef.current = null
    setAttendancePopup(null)
    if (popupTimerRef.current) {
      clearTimeout(popupTimerRef.current)
      popupTimerRef.current = null
    }
    return () => {
      if (popupTimerRef.current) {
        clearTimeout(popupTimerRef.current)
        popupTimerRef.current = null
      }
    }
  }, [user?.id])

  useEffect(() => {
    if (!user?.id) return
    if (unreadLoaded === false) return

    if (unreadCount <= 0) {
      if (isFirstPoll.current) {
        isFirstPoll.current = false
      }
      prevUnreadCountRef.current = unreadCount
      return
    }
    if (prevUnreadCountRef.current !== null && unreadCount <= prevUnreadCountRef.current) {
      prevUnreadCountRef.current = unreadCount
      return
    }
    prevUnreadCountRef.current = unreadCount

    let cancelled = false

    async function syncNotifications() {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      try {
        const res = await api.get('/notifications', { params: { limit: 5 } })
        const items = res.data || []
        if (cancelled) return
        if (isFirstPoll.current) {
          items.forEach(n => seenNotifIds.current.add(n.id))
          isFirstPoll.current = false
          return
        }
        const newAttendance = items.find(n => n.type === 'attendance' && !seenNotifIds.current.has(n.id))
        const newComplaint = items.find(n => n.type === 'complaint' && !seenNotifIds.current.has(n.id))
        items.forEach(n => seenNotifIds.current.add(n.id))

        if (newAttendance || newComplaint) {
          refreshAttendanceAndRemarks()
          if (user?.student_id) {
            api.get(`/students/${user.student_id}/stats`)
              .then((r) => { if (!cancelled && r.data) setStats(r.data) })
              .catch(() => {})
          }
        }
        if (newAttendance) {
          const resolved = resolveNotificationContent(newAttendance, lang)
          setAttendancePopup({
            title: resolved.title,
            message: resolved.message,
            status: newAttendance.data?.status,
          })
          if (popupTimerRef.current) clearTimeout(popupTimerRef.current)
          popupTimerRef.current = setTimeout(() => setAttendancePopup(null), 3000)
        }
      } catch (err) {
        console.error('Failed to sync notifications for attendance popup:', err)
      }
    }

    syncNotifications()
    return () => {
      cancelled = true
    }
  }, [unreadCount, unreadLoaded, lang, refreshAttendanceAndRemarks, user?.student_id, user?.id])

  // Dynamic values
  const attendance = stats?.attendance_percentage ?? 0
  const score = stats?.average_score ?? 0
  const testsCount = stats?.total_tests ?? 0
  const absentDistinctDays = stats?.absent_distinct_days ?? stats?.absent_days ?? 0

  const attendancePoints = stats?.attendance_points ?? { total_attendance_points: 0, current_streak: 0 }
  const testPoints = useMemo(
    () => stats?.test_points ?? { total_test_points: 0, test_count: 0, breakdown: [] },
    [stats?.test_points]
  )
  const totalPoints = stats?.total_points ?? 0
  const rank = stats?.class_rank ? `#${stats.class_rank}` : '—'
  const rankPercentile = stats?.class_rank && stats?.class_size
    ? t('studentDashboard.topPercent', { pct: Math.max(1, Math.round((stats.class_rank / stats.class_size) * 100)) })
    : t('studentDashboard.notRankedYet')
  const tier = score >= 90 ? t('topbar.legendTier') : score >= 80 ? t('topbar.eliteTier') : t('topbar.aspirantTier')

  const trendData = useMemo(() => stats?.performance_trend || [], [stats?.performance_trend])
  const subjectAttendance = stats?.subject_attendance || []

  const getGreeting = () => {
    const hrs = new Date().getHours()
    if (hrs >= 5 && hrs < 12) return t('common.goodMorning')
    if (hrs >= 12 && hrs < 18) return t('common.goodAfternoon')
    return t('common.goodEvening')
  }

  const combinedRemarks = useMemo(() => {
    const items = []
    complaints.forEach((c) => {
      items.push({
        id: `complaint-${c.id}`,
        kind: 'complaint',
        subject: c.subject || t('userManagement.general'),
        date: c.date,
        teacherName: c.assigned_teacher_name || c.teacher_name || t('studentResultReport.teacherFallback'),
        complaintType: c.complaint_type,
        complaintText: c.complaint_text || '',
      })
    })
    resultRemarks.forEach((r) => {
      items.push({
        id: `result-${r.id}`,
        kind: 'result',
        subject: r.subject || t('userManagement.general'),
        date: r.test_date || r.created_at,
        teacherName: r.teacher_name || t('studentResultReport.teacherFallback'),
        testTitle: r.test_title,
        text: r.remarks,
      })
    })
    return items
  }, [complaints, resultRemarks, t])

  return (
    <DashboardLayout hideTopBar={false}>
      <div className="flex flex-col gap-4 mt-stack-md pb-4 text-left">

        {/* R4: Red Persistent "Absent Today" Alert Banner */}
        {todayAbsences.length > 0 && (
          <section
            role="alert"
            data-testid="absent-today-alert"
            onClick={() => setAbsenceModalOpen(true)}
            className="bg-red-600 text-white p-4 rounded-[22px] shadow-md border border-red-700 flex items-center justify-between gap-4 cursor-pointer hover:bg-red-700 transition-colors animate-fadeIn"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                <Icon name="warning" className="text-xl text-white" filled />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-black tracking-tight">{t('studentDashboard.absentTodayTitle')}</h3>
                <p className="text-xs text-white/95 font-semibold mt-0.5 break-words">
                  {todayAbsences
                    .map((a) => {
                      const subj = a.subject || t('studentAttendance.classSession')
                      const cls = a.class_label || (a.grade && a.section ? `${a.grade}-${a.section}` : '')
                      const teacher = a.assigned_teacher_name || a.teacher_name || ''
                      return [subj, cls ? `(${cls})` : '', teacher ? `• ${teacher}` : ''].filter(Boolean).join(' ')
                    })
                    .join(' | ')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 text-xs font-bold bg-white/20 px-3 py-1.5 rounded-full shrink-0">
              <span>{t('studentDashboard.viewDetails')}</span>
              <Icon name="chevron_right" className="text-sm" />
            </div>
          </section>
        )}

        {/* Welcome Greeting Banner Widget */}
        <section className="bg-gradient-to-br from-[#6351E0] to-[#8F43F2] p-5 rounded-[24px] text-white shadow-lg relative overflow-hidden flex flex-col justify-between select-none animate-fadeIn flex-shrink-0">
          <div className="absolute -right-8 -top-8 w-32 h-32 bg-white/10 rounded-full blur-2xl pointer-events-none"></div>
          <div className="absolute -left-12 -bottom-12 w-40 h-40 bg-white/10 rounded-full blur-3xl pointer-events-none"></div>

          <div className="md:hidden z-10 text-left">
            <h2 className="text-xl font-black tracking-tight leading-tight">
              {getGreeting()}, {t('studentDashboard.totalPointsAre')}
            </h2>
            <p className="text-3xl font-black tracking-tight mt-1 flex items-center gap-1.5">
              <Icon name="stars" className="text-2xl text-yellow-300 animate-spin" style={{ animationDuration: '3s' }} filled />
              {totalPoints} <span className="text-sm font-bold">{t('common.pts')}</span>
            </p>
          </div>

          <div className="hidden md:flex justify-between items-center gap-4 z-10 text-left">
            <div>
              <h2 className="text-2xl font-black tracking-tight leading-tight">
                {getGreeting()}, {user?.full_name?.split(' ')[0] || t('studentDashboard.greetingName')}! 👋
              </h2>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <span className="bg-white/20 text-white px-2 py-0.5 rounded-full flex items-center gap-1 text-[10px] font-bold shrink-0">
                  <Icon name="stars" className="text-[11px]" filled />
                  {tier}
                </span>
                <span className="text-xs text-white/80 font-semibold">
                  {t('topbar.grade')} {user?.grade || '10'}-{user?.section || 'A'} • {user?.org_name || t('topbar.academicPrecisionSchool')}
                </span>
              </div>
            </div>
            <div className="px-4 py-2 bg-white/20 text-white font-bold text-xs rounded-xl backdrop-blur-md cursor-default select-none flex items-center gap-1.5 shrink-0">
              <Icon name="stars" className="text-sm text-yellow-300 animate-spin" style={{ animationDuration: '3s' }} filled />
              <span>{totalPoints} {t('common.points')}</span>
            </div>
          </div>
        </section>

        {/* 2-Column Responsive Dashboard Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:items-start">

          {/* Left Column - Stats & Charts */}
          <div className="lg:col-span-8 flex flex-col gap-4">

            {/* Stats Section */}
            <section className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 flex-shrink-0">
              {/* Attendance Card */}
              <div
                onClick={() => navigate('/student/attendance')}
                className="bg-white p-5 rounded-[24px] shadow-sm border border-outline-variant flex flex-col justify-between relative overflow-hidden group cursor-pointer hover:shadow-md transition-all h-32 text-left animate-fade-in"
              >
                <div className="absolute -right-4 -top-4 w-24 h-24 bg-primary-fixed opacity-10 rounded-full group-hover:scale-110 transition-transform duration-500"></div>
                <div className="flex items-center gap-2.5 z-10 w-full">
                  <div className="w-8 h-8 rounded-lg bg-[#e2dfff] flex items-center justify-center text-primary shrink-0">
                    <Icon name="calendar_today" className="text-base" />
                  </div>
                  <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider block truncate">{t('nav.attendance')}</span>
                </div>
                <div className="flex items-baseline justify-between mt-auto z-10 w-full">
                  <h3 className="text-3xl font-black text-on-surface tracking-tight leading-none">{attendance}%</h3>
                  <span className="text-[9px] font-bold text-primary bg-primary-fixed-dim px-2 py-0.5 rounded shrink-0">
                    {attendance >= 75 ? '+2.4%' : '-1.2%'}
                  </span>
                </div>
              </div>

              {/* R3: Days Absent Card (clickable to open AbsenceDetailsModal) */}
              <button
                type="button"
                data-testid="days-absent-card"
                onClick={() => setAbsenceModalOpen(true)}
                className="bg-white p-5 rounded-[24px] shadow-sm border border-outline-variant flex flex-col justify-between relative overflow-hidden group cursor-pointer hover:shadow-md hover:border-error/40 transition-all h-32 text-left animate-fade-in"
              >
                <div className="flex items-center gap-2.5 z-10 w-full">
                  <div className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center text-error shrink-0">
                    <Icon name="event_busy" className="text-base" />
                  </div>
                  <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider block truncate">{t('studentDashboard.daysAbsent')}</span>
                </div>
                <div className="flex items-baseline justify-between mt-auto z-10 w-full">
                  <h3 className="text-3xl font-black text-error tracking-tight leading-none">{absentDistinctDays}</h3>
                  <span className="text-[9px] font-bold text-error bg-red-50 px-2 py-0.5 rounded shrink-0 flex items-center gap-0.5">
                    <span>{t('studentDashboard.tapForDetails')}</span>
                    <Icon name="chevron_right" className="text-[11px]" />
                  </span>
                </div>
              </button>

              {/* Points Card */}
              <PointsCard attendancePoints={attendancePoints} testPoints={testPoints} totalPoints={totalPoints} />

              {/* Current Rank Card */}
              <div
                onClick={() => navigate('/student/results')}
                className="bg-primary-container p-5 rounded-[24px] shadow-sm flex flex-col justify-between relative overflow-hidden group cursor-pointer hover:shadow-md transition-all h-32 text-left animate-fade-in"
              >
                <div className="absolute -right-2 -top-2 w-32 h-32 bg-white/10 rounded-full group-hover:scale-125 transition-transform duration-700"></div>
                <div className="flex items-center gap-2.5 z-10 w-full text-white">
                  <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center text-white shrink-0">
                    <Icon name="trophy" className="text-base" filled />
                  </div>
                  <span className="text-[11px] font-bold text-white/90 uppercase tracking-wider block truncate">{t('studentDashboard.currentRank')}</span>
                </div>
                <div className="flex items-baseline justify-between mt-auto z-10 w-full text-white">
                  <h3 className="text-3xl font-black tracking-tight leading-none">{rank}</h3>
                  <span className="text-[9px] font-bold text-white bg-white/20 px-2 py-0.5 rounded shrink-0">{rankPercentile}</span>
                </div>
              </div>
            </section>

            {/* R5: Teacher Remarks Card on Student Homepage */}
            <section
              data-testid="teacher-remarks-card"
              className="bg-white p-5 rounded-[24px] shadow-sm border border-outline-variant/35 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <Icon name="rate_review" className="text-base" />
                  </div>
                  <div>
                    <h3 className="font-title-lg text-sm text-on-surface font-bold">{t('studentDashboard.teacherRemarksTitle')}</h3>
                    <p className="text-[11px] text-on-surface-variant font-medium">{t('studentDashboard.teacherRemarksSubtitle')}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/${user?.role || 'student'}/settings`, { state: { initialView: 'complaints' } })}
                  className="text-primary font-bold text-xs hover:underline cursor-pointer shrink-0"
                >
                  {t('common.viewAll')}
                </button>
              </div>

              {loading && combinedRemarks.length === 0 ? (
                <p className="text-xs text-on-surface-variant font-semibold py-2">{t('common.loading')}</p>
              ) : combinedRemarks.length === 0 ? (
                <div className="p-4 rounded-2xl bg-surface-container-low/50 border border-dashed border-outline-variant/40 text-center">
                  <p className="text-xs font-semibold text-on-surface-variant">{t('studentDashboard.noTeacherRemarks')}</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {combinedRemarks.slice(0, 4).map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-2xl bg-surface-container-low/60 border border-outline-variant/25 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-bold text-[10px]">
                            {item.subject}
                          </span>
                          {item.complaintType && (
                            <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-800 font-bold text-[10px] border border-amber-200/60">
                              {formatComplaintType(item.complaintType, isGu)}
                            </span>
                          )}
                          {item.testTitle && (
                            <span className="text-[11px] font-bold text-on-surface-variant">
                              {item.testTitle}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-on-surface-variant">
                          {formatLocalizedDate(item.date, lang)}
                        </span>
                      </div>

                      {item.kind === 'complaint' ? (
                        <div className="space-y-1 text-xs">
                          {item.complaintText.split('\n').filter(Boolean).map((line, idx) => {
                            if (line.startsWith('Custom: ')) {
                              return (
                                <p key={idx} className="text-on-surface font-medium whitespace-pre-line break-words">
                                  {line.slice('Custom: '.length)}
                                </p>
                              )
                            }
                            return (
                              <div key={idx} className="flex items-start gap-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                                <span className="text-on-surface font-medium leading-relaxed">{formatComplaintLine(line, isGu)}</span>
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-on-surface font-medium whitespace-pre-line break-words">
                          {item.text}
                        </p>
                      )}

                      <div className="flex items-center gap-1.5 text-[11px] text-on-surface-variant font-semibold pt-1">
                        <Icon name="person" className="text-xs text-primary" />
                        <span>{item.teacherName}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Charts & Performance */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">

              <div className="bg-white p-5 rounded-[24px] shadow-sm border border-outline-variant/35 flex flex-col overflow-hidden">
                <div className="flex justify-between items-center gap-2 mb-4 w-full">
                  <h3 className="font-title-lg text-sm text-on-surface font-bold truncate pr-1">{t('studentDashboard.attendanceOverview')}</h3>
                </div>

                <div className="flex-1 flex flex-col items-center justify-center gap-10">
                  <AttendanceDonut
                    percentage={attendance}
                    size={190}
                    showLabel={true}
                  />

                  <div className="w-full">
                    <h4 className="font-title-lg text-xs text-on-surface font-bold text-center mb-3">{t('studentDashboard.attendanceBySubject')}</h4>
                    <SubjectAttendanceBars data={subjectAttendance} />
                  </div>
                </div>
              </div>

              <div className="bg-white p-5 rounded-[24px] shadow-sm border border-outline-variant/35 flex flex-col overflow-hidden">
                <div className="flex justify-between items-center gap-2 mb-4 w-full">
                  <h3 className="font-title-lg text-sm text-on-surface font-bold truncate pr-1">{t('studentDashboard.performanceAnalytics')}</h3>
                </div>

                <div className="flex flex-col gap-6">
                  <div className="h-[210px]">
                    <PerformanceAreaChart
                      trendData={trendData}
                      height={210}
                      showClassAvg={true}
                      showTopper={true}
                      showTarget={true}
                      targetValue={75}
                    />
                  </div>

                  <div>
                    <SubjectMasteryRadar
                      subjects={useMemo(() => {
                        const subjectMap = {}
                        trendData.forEach(item => {
                          if (item.subject && !subjectMap[item.subject]) {
                            subjectMap[item.subject] = { scores: [], count: 0 }
                          }
                          if (item.subject) {
                            subjectMap[item.subject].scores.push(item.personal || 0)
                            subjectMap[item.subject].count++
                          }
                        })
                        return Object.entries(subjectMap).map(([subject, data]) => ({
                          subject,
                          score: data.scores.length > 0 ? Math.round(data.scores.reduce((a, b) => a + b, 0) / data.scores.length) : 0
                        }))
                      }, [trendData])}
                      size={220}
                      showLegend={true}
                    />
                  </div>
                </div>
              </div>

            </section>

            {/* Test Results Distribution */}
            <section className="bg-white p-5 rounded-[24px] shadow-sm border border-outline-variant/35 lg:col-span-2">
              <TestResultsPieChart
                results={useMemo(() => {
                  const breakdown = testPoints?.breakdown || []
                  const bySubject = {}
                  breakdown.forEach(b => {
                    if (!b.subject) return
                    bySubject[b.subject] = bySubject[b.subject] || { count: 0, totalPct: 0 }
                    bySubject[b.subject].count++
                    bySubject[b.subject].totalPct += b.percentage || 0
                  })
                  return Object.entries(bySubject).map(([subject, d]) => ({
                    subject,
                    count: d.count,
                    avgScore: Math.round(d.totalPct / d.count)
                  }))
                }, [testPoints])}
                size={280}
                innerRadius={50}
                showLegend={true}
                title={t('studentDashboard.testDistributionBySubject')}
              />
            </section>

          </div>

          {/* Right Column - Actions & Rankings */}
          <div className="lg:col-span-4 flex flex-col gap-4 lg:h-full lg:min-h-0">

            <section className="bg-white p-4 rounded-[24px] shadow-sm border border-outline-variant/35 space-y-3 flex-shrink-0">
              <h3 className="font-title-lg text-sm text-on-surface font-bold text-left">{t('studentDashboard.actionItems')}</h3>
              <div className="grid grid-cols-2 gap-2.5">
                <div
                  onClick={() => navigate('/student/results')}
                  className="bg-slate-50 p-3 rounded-xl hover:bg-slate-100 transition-all cursor-pointer border border-outline-variant/30 flex flex-col items-center justify-center gap-1.5 group text-center active:scale-98"
                >
                  <Icon name="event" className="text-error group-hover:scale-105 transition-transform text-lg" />
                  <div>
                    <p className="font-numeric-bold text-xs text-on-surface font-bold leading-none">{testsCount}</p>
                    <p className="text-[9px] font-bold text-on-surface-variant uppercase tracking-wide mt-1">{t('studentDashboard.classTests')}</p>
                  </div>
                </div>

                <div
                  onClick={() => navigate('/student/profile/achievements')}
                  className="bg-slate-50 p-3 rounded-xl hover:bg-slate-100 transition-all cursor-pointer border border-outline-variant/30 flex flex-col items-center justify-center gap-1.5 group text-center active:scale-98"
                >
                  <Icon name="workspace_premium" className="text-secondary group-hover:scale-105 transition-transform text-lg" />
                  <div>
                    <p className="font-numeric-bold text-xs text-on-surface font-bold leading-none">{t('studentDashboard.cabinet')}</p>
                    <p className="text-[9px] font-bold text-on-surface-variant uppercase tracking-wide mt-1">{t('studentDashboard.achievements')}</p>
                  </div>
                </div>

                <div
                  onClick={() => navigate('/student/reports')}
                  className="bg-slate-50 p-3 rounded-xl hover:bg-slate-100 transition-all cursor-pointer border border-outline-variant/30 flex flex-col items-center justify-center gap-1.5 group text-center active:scale-98"
                >
                  <Icon name="analytics" className="text-primary group-hover:scale-105 transition-transform text-lg" />
                  <div>
                    <p className="font-numeric-bold text-xs text-on-surface font-bold leading-none">{t('studentDashboard.report')}</p>
                    <p className="text-[9px] font-bold text-on-surface-variant uppercase tracking-wide mt-1">{t('studentDashboard.analytics')}</p>
                  </div>
                </div>

                <div
                  onClick={() => navigate('/student/schedule')}
                  className="bg-slate-50 p-3 rounded-xl hover:bg-slate-100 transition-all cursor-pointer border border-outline-variant/30 flex flex-col items-center justify-center gap-1.5 group text-center active:scale-98"
                >
                  <Icon name="calendar_today" className="text-secondary group-hover:scale-105 transition-transform text-lg" />
                  <div>
                    <p className="font-numeric-bold text-xs text-on-surface font-bold leading-none">{t('studentDashboard.schedule')}</p>
                    <p className="text-[9px] font-bold text-on-surface-variant uppercase tracking-wide mt-1">{t('studentDashboard.lectures')}</p>
                  </div>
                </div>

                <div
                  onClick={() => navigate('/student/leave')}
                  className="bg-slate-50 p-3 rounded-xl hover:bg-slate-100 transition-all cursor-pointer border border-outline-variant/30 flex flex-col items-center justify-center gap-1.5 group text-center active:scale-98"
                >
                  <Icon name="event_busy" className="text-primary group-hover:scale-105 transition-transform text-lg" />
                  <div>
                    <p className="font-numeric-bold text-xs text-on-surface font-bold leading-none">{t('studentDashboard.apply')}</p>
                    <p className="text-[9px] font-bold text-on-surface-variant uppercase tracking-wide mt-1">{t('studentDashboard.leaveRequest')}</p>
                  </div>
                </div>
              </div>
            </section>

            {/* Attendance Rankers */}
            <section className="bg-white p-5 rounded-[24px] shadow-sm border border-outline-variant/35 flex flex-col lg:flex-1 lg:min-h-0 space-y-3">
              <div className="flex justify-between items-center">
                <h3 className="font-title-lg text-sm text-on-surface font-bold">{t('studentDashboard.attendanceRankers')}</h3>
                <span onClick={() => navigate('/student/profile/achievements')} className="text-primary font-bold text-xs hover:underline cursor-pointer">
                  {t('common.viewAll')}
                </span>
              </div>

              <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto pr-0.5 hide-scrollbar space-y-2">
                {leaderboard.length === 0 ? (
                  <div className="text-center py-4 text-xs text-on-surface-variant font-semibold">
                    {t('studentDashboard.noClassmates')}
                  </div>
                ) : leaderboard.map((entry, idx) => {
                  const entryRank = idx + 1
                  const badgeColor = entryRank === 1 ? 'bg-yellow-400' : entryRank === 3 ? 'bg-orange-400' : 'bg-slate-400'
                  const isMe = entry.is_me
                  return (
                    <div
                      key={entry.user_id || idx}
                      className={`flex items-center justify-between p-2.5 rounded-xl transition-colors border ${
                        isMe ? 'bg-primary-fixed/20 hover:bg-primary-fixed/30 border-primary/10' : 'hover:bg-slate-50 border-outline-variant/10'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="relative shrink-0">
                          {entry.avatar ? (
                            <img src={entry.avatar} alt={entry.name} className="w-10 h-10 rounded-full object-cover" />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-primary-fixed border border-primary flex items-center justify-center">
                              <span className="text-primary font-bold text-xs">{entry.name?.[0] || '?'}</span>
                            </div>
                          )}
                          <div className={`absolute -bottom-1 -right-1 w-5 h-5 ${badgeColor} rounded-full border border-white flex items-center justify-center`}>
                            <span className="text-[9px] font-bold text-white font-numeric-bold">{entryRank}</span>
                          </div>
                        </div>
                        <div className="text-left">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-on-surface">
                              {isMe ? `${entry.name?.split(' ')[0] || t('common.you')} (${t('common.you')})` : entry.name}
                            </span>
                          </div>
                          <p className="text-[9px] text-on-surface-variant flex items-center gap-1 font-semibold mt-0.5">
                            <Icon name="local_fire_department" className="text-[10px] text-tertiary" filled />
                            {t('studentDashboard.dayStreak', { count: entry.streak_days })}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-bold text-on-surface font-numeric-bold">{entry.attendance_pct}%</p>
                        <p className="text-[8px] uppercase font-bold text-on-surface-variant">{entry.total_points} {t('common.pts')}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>

          </div>

        </div>

      </div>

      <AbsenceDetailsModal
        open={absenceModalOpen}
        onClose={() => setAbsenceModalOpen(false)}
        studentId={user?.id}
        initialAbsences={todayAbsences}
      />

      {attendancePopup && (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-xs flex items-center justify-center z-[100] animate-fadeIn duration-200 p-4">
          <div className="bg-surface w-full max-w-xs rounded-3xl shadow-xl p-6 text-center space-y-3">
            <div className={`mx-auto w-14 h-14 rounded-full flex items-center justify-center ${
              attendancePopup.status === 'present'
                ? 'bg-emerald-100 text-emerald-600'
                : attendancePopup.status === 'late'
                  ? 'bg-amber-100 text-amber-600'
                  : 'bg-error-container text-error'
            }`}>
              <Icon
                name={attendancePopup.status === 'present' ? 'check_circle' : attendancePopup.status === 'late' ? 'schedule' : 'cancel'}
                className="text-3xl"
                filled
              />
            </div>
            <h3 className="text-sm font-black text-on-surface">{attendancePopup.title}</h3>
            <p className="text-xs text-on-surface-variant font-semibold leading-relaxed">{attendancePopup.message}</p>
          </div>
        </div>
      )}
    </DashboardLayout>
  )
}
