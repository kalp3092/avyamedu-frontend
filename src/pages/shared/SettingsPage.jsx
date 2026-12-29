import { formatComplaintLine, formatComplaintType } from '../../constants/complaintData'
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import api from '../../api/axios'
import DashboardLayout from '../../components/layout/DashboardLayout'
import AccountSidebar from '../../components/layout/AccountSidebar'
import Icon from '../../components/common/Icon'
import LanguageSelector from '../../components/common/LanguageSelector'
import DeleteAccountSection from '../../components/common/DeleteAccountSection'
import { formatLocalizedDate } from '../../utils/dateFormat'

const PHONE_RE = /^[+\d][\d\s-]{6,18}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export default function SettingsPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, logout, switchAccount, addAccount, updateUser, updateCredentialsSession } = useAuth()
  const { t, i18n } = useTranslation()
  const lang = i18n.language || user?.preferred_language || 'en'
  const isGu = lang === 'gu'

  const [activeView, setActiveView] = useState(location.state?.initialView || 'menu')
  const effectiveView = activeView === 'menu' ? 'profile-details' : activeView

  // Toggle States
  const [pushEnabled, setPushEnabled] = useState(true)
  const [emailEnabled, setEmailEnabled] = useState(false)

  // Edit Profile / Credentials form state
  const [firstName, setFirstName] = useState(user?.first_name || '')
  const [lastName, setLastName] = useState(user?.last_name || '')
  const [email, setEmail] = useState(user?.email || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrentPass, setShowCurrentPass] = useState(false)
  const [showNewPass, setShowNewPass] = useState(false)
  const [showConfirmPass, setShowConfirmPass] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [credError, setCredError] = useState('')
  const [credSuccess, setCredSuccess] = useState('')

  // Switch Account States
  const [savedAccounts, setSavedAccounts] = useState([])

  // Academic Profile details (For teachers)
  const qualifications = user?.qualifications || []
  const assignedClasses = user?.assigned_classes || []
  const subjects = user?.subjects || []

  const [teacherStats, setTeacherStats] = useState(null)
  const [complaints, setComplaints] = useState([])
  const [loadingComplaints, setLoadingComplaints] = useState(false)

  useEffect(() => {
    if (location.state?.initialView) {
      setActiveView(location.state.initialView)
    }
  }, [location.state?.initialView])

  useEffect(() => {
    if (user?.role === 'student' && (activeView === 'complaints' || effectiveView === 'complaints')) {
      async function fetchComplaints() {
        setLoadingComplaints(true)
        try {
          const res = await api.get('/attendance/complaints/my')
          if (res.data) setComplaints(res.data)
        } catch (err) {
          console.error('Failed to load complaints:', err)
        } finally {
          setLoadingComplaints(false)
        }
      }
      fetchComplaints()
    }
  }, [user, activeView, effectiveView])

  useEffect(() => {
    if (user?.role !== 'teacher') return
    async function fetchStats() {
      try {
        const res = await api.get('/teachers/stats')
        if (res.data) setTeacherStats(res.data)
      } catch (err) {
        console.error('Failed to load teacher profile stats:', err)
      }
    }
    fetchStats()
  }, [user])

  const memberSince = teacherStats?.member_since
    ? formatLocalizedDate(teacherStats.member_since, lang, { month: 'long', year: 'numeric' })
    : null

  useEffect(() => {
    if (user) {
      setFirstName(user.first_name || '')
      setLastName(user.last_name || '')
      setEmail(user.email || '')
      setPhone(user.phone || '')
    }
  }, [user])

  useEffect(() => {
    if (!user) return
    try {
      const saved = JSON.parse(localStorage.getItem('educore_saved_accounts') || '[]')
      const others = saved.filter(r => r.user_id !== user.id)
      setSavedAccounts(others)
    } catch (err) {
      console.error('Failed to load accounts in Settings:', err)
    }
  }, [user])

  const handleSwitchProfile = async (targetUserId) => {
    try {
      if (switchAccount) {
        const switched = switchAccount(targetUserId)
        if (switched?.role) {
          navigate(`/${switched.role}/dashboard`, { replace: true })
        }
        return
      }

      const saved = JSON.parse(localStorage.getItem('educore_saved_accounts') || '[]')
      const match = saved.find(r => r.user_id === targetUserId)
      if (!match) return
      const current = saved.filter(r => r.user_id !== user.id)
      const currentSavedUser = {
        user_id: user.id,
        email: user.email,
        phone: user.phone,
        role: user.role,
        first_name: user.first_name,
        last_name: user.last_name,
        full_name: user.full_name,
        avatar: user.avatar,
        org_id: user.org_id ?? null,
        org_name: user.org_name ?? null,
        org_logo_url: user.org_logo_url ?? null,
        preferred_language: user.preferred_language || 'en',
        access_token: localStorage.getItem('access_token'),
        refresh_token: localStorage.getItem('refresh_token'),
        teacher_id: user.teacher_id,
        student_id: user.student_id,
        grade: user.grade,
        section: user.section,
        user_data: user
      }
      current.push(currentSavedUser)
      localStorage.setItem('educore_saved_accounts', JSON.stringify(current))

      localStorage.setItem('access_token', match.access_token)
      localStorage.setItem('refresh_token', match.refresh_token)
      const nextUser = match.user_data && typeof match.user_data === 'object'
        ? {
            ...match.user_data,
            org_id: match.user_data.org_id ?? match.org_id ?? null,
            org_name: match.user_data.org_name ?? match.org_name ?? null,
            org_logo_url: match.user_data.org_logo_url ?? match.org_logo_url ?? null,
            preferred_language: match.user_data.preferred_language ?? match.preferred_language ?? 'en',
          }
        : {
            id: match.user_id,
            email: match.email,
            phone: match.phone,
            role: match.role,
            first_name: match.first_name,
            last_name: match.last_name,
            full_name: match.full_name,
            avatar: match.avatar,
            org_id: match.org_id ?? null,
            org_name: match.org_name ?? null,
            org_logo_url: match.org_logo_url ?? null,
            preferred_language: match.preferred_language ?? 'en',
            teacher_id: match.teacher_id,
            student_id: match.student_id,
            grade: match.grade,
            section: match.section
          }
      localStorage.setItem('user', JSON.stringify(nextUser))

      navigate(`/${match.role}/dashboard`, { replace: true })
    } catch (err) {
      console.error('Failed to switch profile:', err)
    }
  }

  const handleAddNewAccount = () => {
    try {
      if (addAccount) {
        addAccount()
        navigate('/login')
        return
      }

      const saved = JSON.parse(localStorage.getItem('educore_saved_accounts') || '[]')
      const current = saved.filter(r => r.user_id !== user.id)
      current.push({
        user_id: user.id,
        email: user.email,
        phone: user.phone,
        role: user.role,
        first_name: user.first_name,
        last_name: user.last_name,
        full_name: user.full_name,
        avatar: user.avatar,
        org_id: user.org_id ?? null,
        org_name: user.org_name ?? null,
        org_logo_url: user.org_logo_url ?? null,
        preferred_language: user.preferred_language || 'en',
        access_token: localStorage.getItem('access_token'),
        refresh_token: localStorage.getItem('refresh_token'),
        teacher_id: user.teacher_id,
        student_id: user.student_id,
        grade: user.grade,
        section: user.section,
        user_data: user
      })
      localStorage.setItem('educore_saved_accounts', JSON.stringify(current))

      localStorage.removeItem('access_token')
      localStorage.removeItem('refresh_token')
      localStorage.removeItem('user')

      navigate('/login')
    } catch (err) {
      console.error(err)
    }
  }

  const handleLogout = () => {
    if (window.confirm(t('settingsPage.confirmSignOut'))) {
      const nextUser = logout()
      if (nextUser) {
        navigate(`/${nextUser.role}/dashboard`, { replace: true })
      } else {
        navigate('/login')
      }
    }
  }

  const handleSaveProfile = async (e) => {
    e.preventDefault()
    setCredError('')
    setCredSuccess('')

    const trimmedEmail = email.trim()
    const trimmedPhone = phone.trim()
    const existingEmail = (user?.email || '').trim().toLowerCase()
    const existingPhone = (user?.phone || '').trim()

    if (!EMAIL_RE.test(trimmedEmail)) {
      setCredError(t('settingsPage.invalidEmail'))
      return
    }
    if (trimmedPhone.length > 0 && !PHONE_RE.test(trimmedPhone)) {
      setCredError(t('settingsPage.invalidPhone'))
      return
    }
    if (newPassword.length > 0 && newPassword.length < 8) {
      setCredError(t('settingsPage.passwordMinLength'))
      return
    }
    if (newPassword !== confirmPassword) {
      setCredError(t('settingsPage.passwordsDoNotMatch'))
      return
    }

    const emailChanged = trimmedEmail.toLowerCase() !== existingEmail
    const phoneChanged = trimmedPhone !== existingPhone
    const passwordChanged = newPassword.length > 0

    if ((emailChanged || phoneChanged || passwordChanged) && !currentPassword) {
      setCredError(t('settingsPage.currentPasswordRequired'))
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: trimmedEmail,
        phone: trimmedPhone,
      }
      if (currentPassword) payload.current_password = currentPassword
      if (newPassword) payload.new_password = newPassword

      const res = await api.put('/auth/me/credentials', payload)
      if (updateCredentialsSession) {
        updateCredentialsSession(res.data)
      } else if (updateUser) {
        const nextUser = res.data?.user || {
          ...user,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          full_name: `${firstName.trim()} ${lastName.trim()}`.trim(),
          email: trimmedEmail,
          phone: trimmedPhone || null,
        }
        updateUser(nextUser)
      }
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setCredSuccess(t('settingsPage.credentialsSavedSuccess'))
    } catch (err) {
      const detail = err.response?.data?.detail || err.response?.data?.error
      setCredError(detail || t('settingsPage.credentialsSaveFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <DashboardLayout>
      <div className="mt-stack-md pb-24 md:pb-10 max-w-2xl mx-auto md:max-w-none md:mx-0">

        {/* Mobile Top Header (stacked navigation with back button) */}
        <section className="md:hidden flex items-center gap-3 pb-2 border-b border-outline-variant/20 mb-4">
          <button
            onClick={() => {
              if (activeView !== 'menu') {
                setActiveView('menu')
              } else {
                navigate(-1)
              }
            }}
            className="w-10 h-10 flex items-center justify-center rounded-full text-on-surface hover:bg-surface-container-low transition-colors active:scale-95 duration-150"
          >
            <Icon name="arrow_back" />
          </button>
          <div>
            <h2 className="font-headline-lg-mobile text-headline-lg-mobile text-primary font-bold">
              {activeView === 'menu' && t('settingsPage.account')}
              {activeView === 'my-academic-profile' && t('settingsPage.academicProfile')}
              {activeView === 'profile-details' && t('settingsPage.accountCredentials')}
              {activeView === 'preferences' && t('settingsPage.userPreferences')}
              {activeView === 'language' && t('settingsPage.language')}
              {activeView === 'support' && t('settingsPage.helpFaq')}
              {activeView === 'switch-profile' && t('settingsPage.switchAccount')}
              {activeView === 'complaints' && t('settingsPage.teacherRemarksComplaints')}
            </h2>
            <p className="text-on-surface-variant text-[10px] uppercase font-bold mt-0.5 tracking-wider">
              {activeView === 'menu' && (user?.role === 'teacher' ? t('settingsPage.facultyPortal') : t('settingsPage.studentHub'))}
              {activeView === 'my-academic-profile' && t('settingsPage.academicProfileSubtitle')}
              {activeView === 'profile-details' && t('settingsPage.profileDetailsSubtitle')}
              {activeView === 'preferences' && t('settingsPage.preferencesSubtitle')}
              {activeView === 'language' && t('settingsPage.languageSubtitle')}
              {activeView === 'support' && t('settingsPage.supportSubtitle')}
              {activeView === 'switch-profile' && t('settingsPage.switchProfileSubtitle')}
              {activeView === 'complaints' && t('settingsPage.complaintsSubtitle')}
            </p>
          </div>
        </section>

        {/* Desktop Header */}
        <div className="hidden md:block mb-6">
          <h1 className="text-xl font-bold text-on-surface">{t('settingsPage.accountSettings')}</h1>
          <p className="text-on-surface-variant text-[10px] uppercase font-bold mt-1 tracking-wider">
            {user?.role === 'teacher' ? t('settingsPage.facultyPortal') : t('settingsPage.studentHub')}
          </p>
        </div>

        <div className="md:flex md:gap-8 md:items-start">

          <AccountSidebar active={effectiveView} onSelect={setActiveView} />

          <div className="flex-1 min-w-0">

        {/* View 1: Root Menu (mobile only — desktop uses the persistent sidebar) */}
        {activeView === 'menu' && (
          <div className="md:hidden space-y-3.5 animate-fadeIn">

            {user?.role === 'teacher' && (
              <div
                onClick={() => setActiveView('my-academic-profile')}
                className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-3">
                  <Icon name="account_box" className="text-primary text-xl" />
                  <div className="text-left">
                    <h4 className="text-xs font-bold text-on-surface">{t('settingsPage.myProfile')}</h4>
                    <p className="text-[10px] text-outline font-semibold">{t('settingsPage.myProfileDesc')}</p>
                  </div>
                </div>
                <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
              </div>
            )}

            {user?.role === 'student' && (
              <div
                onClick={() => setActiveView('complaints')}
                className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Icon name="report_problem" className="text-lg" />
                  </div>
                  <div className="text-left">
                    <h4 className="text-xs font-bold text-on-surface">{t('settingsPage.teacherRemarksComplaints')}</h4>
                    <p className="text-[10px] text-outline font-semibold">{t('settingsPage.complaintsDesc')}</p>
                  </div>
                </div>
                <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
              </div>
            )}

            {/* Account Settings */}
            <div
              onClick={() => setActiveView('profile-details')}
              className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <Icon name="account_circle" className="text-primary text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-on-surface">{t('settingsPage.accountCredentials')}</h4>
                  <p className="text-[10px] text-outline font-semibold">{t('settingsPage.accountCredentialsDesc')}</p>
                </div>
              </div>
              <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
            </div>

            {/* Preferences */}
            <div
              onClick={() => setActiveView('preferences')}
              className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <Icon name="notifications_active" className="text-secondary text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-on-surface">{t('settingsPage.notificationPreferences')}</h4>
                  <p className="text-[10px] text-outline font-semibold">{t('settingsPage.notificationPreferencesDesc')}</p>
                </div>
              </div>
              <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
            </div>

            {/* Language */}
            <div
              onClick={() => setActiveView('language')}
              className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <Icon name="language" className="text-secondary text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-on-surface">{t('settingsPage.language')}</h4>
                  <p className="text-[10px] text-outline font-semibold">{t('settingsPage.languageDesc')}</p>
                </div>
              </div>
              <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
            </div>

            {/* Switch Account Option */}
            {user?.role === 'teacher' && (
              <div
                onClick={() => setActiveView('switch-profile')}
                className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-3">
                  <Icon name="switch_account" className="text-tertiary text-xl" />
                  <div className="text-left">
                    <h4 className="text-xs font-bold text-on-surface">{t('settingsPage.switchAccount')}</h4>
                    <p className="text-[10px] text-outline font-semibold">{t('settingsPage.switchAccountDesc')}</p>
                  </div>
                </div>
                <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
              </div>
            )}

            {/* Manage Students */}
            {user?.role === 'teacher' && (
              <div
                onClick={() => navigate('/teacher/manage-students')}
                className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-3">
                  <Icon name="group_add" className="text-tertiary text-xl" />
                  <div className="text-left">
                    <h4 className="text-xs font-bold text-on-surface">{t('nav.manageStudents')}</h4>
                    <p className="text-[10px] text-outline font-semibold">{t('settingsPage.manageStudentsDesc')}</p>
                  </div>
                </div>
                <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
              </div>
            )}

            {/* Help & FAQ Support */}
            <div
              onClick={() => setActiveView('support')}
              className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <Icon name="help_center" className="text-primary text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-on-surface">{t('settingsPage.helpSupport')}</h4>
                  <p className="text-[10px] text-outline font-semibold">{t('settingsPage.helpSupportDesc')}</p>
                </div>
              </div>
              <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
            </div>

            {/* Privacy Policy */}
            <a
              href="https://avyamlabs.com/privacy-policy/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group no-underline"
            >
              <div className="flex items-center gap-3">
                <Icon name="shield" className="text-primary text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-on-surface">{t('settingsPage.privacyPolicy')}</h4>
                  <p className="text-[10px] text-outline font-semibold">{t('settingsPage.privacyPolicyDesc')}</p>
                </div>
              </div>
              <Icon name="open_in_new" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
            </a>

            {/* Logout Trigger */}
            <div
              onClick={handleLogout}
              className="flex items-center justify-between p-4 bg-red-50/50 border border-red-100 rounded-2xl hover:bg-red-50 transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <Icon name="logout" className="text-error text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-error">{t('settingsPage.logoutAccount')}</h4>
                  <p className="text-[10px] text-red-400 font-semibold mt-0.5">{t('settingsPage.logoutAccountDesc')}</p>
                </div>
              </div>
              <Icon name="chevron_right" className="text-red-300 group-hover:translate-x-0.5 transition-transform text-lg" />
            </div>

            <DeleteAccountSection />
          </div>
        )}

        {/* View 2: Academic Profile */}
        {activeView === 'my-academic-profile' && user?.role === 'teacher' && (
          <div className="space-y-stack-lg animate-scaleIn text-xs">

            <button
              onClick={() => setActiveView('menu')}
              className="md:hidden flex items-center gap-1.5 text-primary font-bold hover:underline mb-2"
            >
              <Icon name="arrow_back" className="text-sm" />
              <span>{t('settingsPage.backToAccount')}</span>
            </button>

            <section className="bg-surface-container-lowest rounded-[28px] p-6 shadow-sm border border-outline-variant/30 flex flex-col items-center md:flex-row md:gap-8 text-center md:text-left">
              <div className="relative shrink-0">
                <div className="w-28 h-28 rounded-full overflow-hidden border-4 border-primary-fixed ring-4 ring-primary-container/10 bg-surface-container-low flex items-center justify-center">
                  {user?.avatar ? (
                    <img
                      src={user.avatar}
                      alt={user.full_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Icon name="face" className="text-5xl text-primary/40" />
                  )}
                </div>
                <div className="absolute bottom-1 right-1 bg-primary text-white p-1 rounded-full border-2 border-white shadow-md flex items-center justify-center">
                  <Icon name="verified" className="text-[14px]" filled />
                </div>
              </div>
              <div className="mt-4 md:mt-0 flex-1">
                <h3 className="font-headline-lg-mobile text-base text-on-surface font-bold">
                  {user?.full_name || t('teacherProfile.teacherFallback')}
                </h3>
                <p className="text-on-surface-variant text-xs font-semibold flex items-center justify-center md:justify-start gap-1 mt-1">
                  <Icon name="functions" className="text-primary text-[16px]" />
                  <span>{subjects.join(', ') || t('topbar.faculty')}</span>
                </p>
              </div>
            </section>

            {/* Assigned Classes */}
            <section className="space-y-3">
              <h4 className="font-title-lg text-xs text-on-surface font-bold">{t('teacherProfile.assignedClasses')}</h4>
              <div className="flex gap-3 overflow-x-auto hide-scrollbar pb-1">
                {assignedClasses.length === 0 ? (
                  <p className="text-xs text-on-surface-variant font-semibold py-2">{t('teacherProfile.noClassesAssignedYet')}</p>
                ) : assignedClasses.map((cls, idx) => (
                  <div
                    key={cls}
                    onClick={() => navigate('/teacher/attendance/mark')}
                    className="flex-shrink-0 bg-surface-container-lowest border border-outline-variant/30 p-4 rounded-2xl shadow-sm hover:border-primary transition-all cursor-pointer group min-w-[140px]"
                  >
                    <p className="text-on-surface-variant text-[10px] font-bold uppercase tracking-wider">{t('teacherProfile.classLabel', { cls })}</p>
                    <h5 className="font-numeric-bold text-xs font-bold text-on-surface mt-1">
                      {subjects[idx] || subjects[0] || ''}
                    </h5>
                    <div className="mt-2.5 flex items-center gap-1 text-primary group-hover:gap-1.5 transition-all text-[11px] font-bold">
                      <span>{t('teacherProfile.markAttendance')}</span>
                      <Icon name="arrow_forward" className="text-[12px]" />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Stats Row */}
            <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-surface-container-low p-4 rounded-3xl border border-outline-variant/20 shadow-sm flex flex-col justify-between h-28">
                <div className="w-8 h-8 rounded-full bg-primary-container/10 flex items-center justify-center">
                  <Icon name="groups" className="text-primary text-sm" />
                </div>
                <div>
                  <p className="text-on-surface-variant text-[8px] uppercase tracking-wider font-bold">{t('teacherProfile.studentsHandled')}</p>
                  <p className="font-numeric-bold text-base font-bold text-on-surface mt-0.5">{teacherStats?.total_students ?? 0}</p>
                </div>
              </div>
              <div className="bg-surface-container-low p-4 rounded-3xl border border-outline-variant/20 shadow-sm flex flex-col justify-between h-28">
                <div className="w-8 h-8 rounded-full bg-secondary-container/15 flex items-center justify-center">
                  <Icon name="upload_file" className="text-secondary text-sm" />
                </div>
                <div>
                  <p className="text-on-surface-variant text-[8px] uppercase tracking-wider font-bold">{t('teacherProfile.resultsUploaded')}</p>
                  <p className="font-numeric-bold text-base font-bold text-on-surface mt-0.5">{teacherStats?.results_uploaded_count ?? 0}</p>
                </div>
              </div>
              <div className="bg-surface-container-low p-4 rounded-3xl border border-outline-variant/20 shadow-sm flex flex-col justify-between h-28">
                <div className="w-8 h-8 rounded-full bg-tertiary-fixed-dim/20 flex items-center justify-center">
                  <Icon name="description" className="text-tertiary text-sm" />
                </div>
                <div>
                  <p className="text-on-surface-variant text-[8px] uppercase tracking-wider font-bold">{t('teacherProfile.homeworksAssigned')}</p>
                  <p className="font-numeric-bold text-base font-bold text-on-surface mt-0.5">{teacherStats?.homework_assigned_count ?? 0}</p>
                </div>
              </div>
              <div className="bg-surface-container-low p-4 rounded-3xl border border-outline-variant/20 shadow-sm flex flex-col justify-between h-28">
                <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center">
                  <Icon name="event_available" className="text-emerald-700 text-sm" />
                </div>
                <div>
                  <p className="text-on-surface-variant text-[8px] uppercase tracking-wider font-bold">{t('teacherProfile.personalAttendance')}</p>
                  <p className="font-numeric-bold text-base font-bold text-on-surface mt-0.5">{teacherStats?.attendance_rate ?? 0}%</p>
                </div>
              </div>
            </section>

            {/* Subject Performance */}
            <section className="bg-surface-container-lowest border border-outline-variant/40 p-5 rounded-3xl shadow-sm space-y-3">
              <h4 className="font-title-lg text-[10px] text-on-surface font-bold uppercase tracking-wider">{t('teacherProfile.subjectPerformance')}</h4>
              {(!teacherStats?.subject_performance || teacherStats.subject_performance.length === 0) ? (
                <p className="text-xs text-on-surface-variant font-semibold py-4 text-center">{t('teacherProfile.noResultsRecordedYet')}</p>
              ) : (
                <div className="flex items-end gap-3 h-24 pt-2">
                  {teacherStats.subject_performance.map((s, idx) => (
                    <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                      <span className="text-[10px] font-bold text-on-surface-variant">{s.score}%</span>
                      <div className="w-full max-w-[36px] bg-primary rounded-t transition-all" style={{ height: `${s.score}%` }}></div>
                      <span className="text-[9px] font-bold text-on-surface-variant uppercase truncate">{s.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Credentials Panel */}
            <section className="bg-surface-container-lowest border border-outline-variant/30 rounded-3xl overflow-hidden shadow-sm">
              <div className="px-5 py-3 border-b border-outline-variant/20 bg-surface-container-low/40">
                <h4 className="font-title-lg text-[10px] text-on-surface font-bold uppercase tracking-wider">{t('teacherProfile.professionalCredentials')}</h4>
              </div>
              <div className="p-5 grid gap-6 md:grid-cols-2">
                <div className="flex gap-3">
                  <div className="shrink-0 w-10 h-10 bg-surface-container-low rounded-xl flex items-center justify-center">
                    <Icon name="school" className="text-primary" />
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-wider font-bold text-on-surface-variant">{t('teacherProfile.academicQualifications')}</p>
                    <div className="space-y-1 mt-1 text-xs font-semibold text-on-surface">
                      {qualifications.length === 0 ? (
                        <p className="text-on-surface-variant font-semibold">{t('teacherProfile.notProvided')}</p>
                      ) : qualifications.map((q, idx) => (
                        <p key={idx}>{q}</p>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex gap-3">
                  <div className="shrink-0 w-10 h-10 bg-surface-container-low rounded-xl flex items-center justify-center">
                    <Icon name="mail" className="text-primary" />
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-wider font-bold text-on-surface-variant">{t('teacherProfile.contactInformation')}</p>
                    <p className="text-xs font-bold text-on-surface mt-1">{user?.email || t('teacherProfile.notProvided')}</p>
                    <p className="text-xs font-semibold text-on-surface-variant mt-0.5">{user?.phone || t('teacherProfile.notProvided')}</p>
                  </div>
                </div>
                {memberSince && (
                  <div className="flex gap-3">
                    <div className="shrink-0 w-10 h-10 bg-surface-container-low rounded-xl flex items-center justify-center">
                      <Icon name="history" className="text-primary" />
                    </div>
                    <div>
                      <p className="text-[9px] uppercase tracking-wider font-bold text-on-surface-variant">{t('teacherProfile.platformTenure')}</p>
                      <p className="text-xs font-bold text-on-surface mt-1">{t('teacherProfile.memberSince', { date: memberSince })}</p>
                    </div>
                  </div>
                )}
              </div>
            </section>

          </div>
        )}

        {/* View: Student Complaints / Teacher Remarks */}
        {effectiveView === 'complaints' && (
          <section className="bg-surface-container-lowest rounded-[24px] md:rounded-2xl p-6 shadow-sm border border-outline-variant/35 space-y-4 animate-scaleIn text-xs">
            <div className="flex justify-between items-center pb-3 border-b border-outline-variant/15">
              <div>
                <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('settingsPage.teacherRemarksComplaints')}</h3>
                <p className="text-[10px] text-on-surface-variant mt-0.5">{t('settingsPage.complaintsRecordsSubtitle')}</p>
              </div>
              <span className="px-2.5 py-1 bg-amber-50 text-amber-700 font-bold rounded-lg text-[10px]">
                {t('settingsPage.totalCount', { count: complaints.length })}
              </span>
            </div>

            {loadingComplaints ? (
              <div className="py-12 flex justify-center">
                <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
              </div>
            ) : complaints.length === 0 ? (
              <div className="text-center py-12 bg-surface-container-low/50 rounded-2xl border border-dashed border-outline-variant/50 p-6">
                <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-3">
                  <Icon name="verified" className="text-2xl" />
                </div>
                <h4 className="text-xs font-bold text-on-surface">{t('settingsPage.noRemarksOrComplaints')}</h4>
                <p className="text-[11px] text-on-surface-variant mt-1 max-w-sm mx-auto">
                  {t('settingsPage.cleanRecordDesc')}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {complaints.map((item) => (
                  <div key={item.id} className="bg-surface-container-low/60 rounded-2xl p-4 border border-outline-variant/30 space-y-3 hover:border-amber-200 transition-all">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 bg-blue-50 text-blue-700 font-bold text-[10px] rounded-lg">
                          {item.subject || t('userManagement.general')}
                        </span>
                        {item.complaint_type && (
                          <span className="px-2.5 py-1 bg-amber-50 text-amber-800 font-bold text-[10px] rounded-lg border border-amber-200/60">
                            {formatComplaintType(item.complaint_type, isGu)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-on-surface-variant text-[11px] font-semibold">
                        <Icon name="calendar_today" className="text-xs" />
                        <span>{formatLocalizedDate(item.date, lang)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-on-surface-variant text-[11px]">
                      <Icon name="person" className="text-xs text-primary" />
                      <span>{t('settingsPage.markedBy')} <strong className="text-on-surface">{item.teacher_name || t('studentResultReport.teacherFallback')}</strong></span>
                    </div>

                    <div className="pt-2 border-t border-outline-variant/20 space-y-1.5">
                      {(item.complaint_text || '').split('\n').filter(Boolean).map((line, idx) => {
                        const isCustom = line.startsWith('Custom: ')
                        if (isCustom) {
                          return (
                            <div key={idx} className="mt-2 p-3 bg-white rounded-xl border border-outline-variant/30 text-xs">
                              <span className="font-bold text-amber-800 flex items-center gap-1 mb-1">
                                <Icon name="edit_note" className="text-sm" />
                                {t('settingsPage.customTeacherNote')}
                              </span>
                              <p className="text-on-surface font-medium whitespace-pre-wrap">{line.replace('Custom: ', '')}</p>
                            </div>
                          )
                        }
                        return (
                          <div key={idx} className="flex items-start gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500 mt-1.5 shrink-0" />
                            <span className="text-on-surface font-medium leading-relaxed">{formatComplaintLine(line, isGu)}</span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* View 3: Account Credentials */}
        {effectiveView === 'profile-details' && (
          <section className={`bg-surface-container-lowest rounded-[24px] md:rounded-2xl p-6 shadow-sm border border-outline-variant/35 space-y-4 animate-scaleIn ${activeView === 'menu' ? 'hidden md:block' : ''}`}>
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/15">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('settingsPage.accountCredentials')}</h3>
              <button
                onClick={() => setActiveView('menu')}
                className="md:hidden text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
              >
                <Icon name="arrow_back" className="text-[12px]" />
                <span>{t('common.back')}</span>
              </button>
            </div>

            {credError && (
              <div className="p-3 bg-error-container rounded-xl text-error text-xs font-semibold flex items-center gap-2">
                <Icon name="error" className="text-sm shrink-0" />
                <span>{credError}</span>
              </div>
            )}

            {credSuccess && (
              <div className="p-3 bg-green-50 rounded-xl text-green-700 text-xs font-bold flex items-center gap-2 border border-green-200">
                <Icon name="check_circle" className="text-sm shrink-0" />
                <span>{credSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1">
                  <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.firstName')}</label>
                  <input
                    type="text"
                    name="first_name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl border border-outline bg-surface-container-low font-semibold outline-none focus:border-primary"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.lastName')}</label>
                  <input
                    type="text"
                    name="last_name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl border border-outline bg-surface-container-low font-semibold outline-none focus:border-primary"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1">
                  <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.emailAddress')}</label>
                  <input
                    type="email"
                    name="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl border border-outline bg-surface-container-low font-semibold outline-none focus:border-primary"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.phoneNumber')}</label>
                  <input
                    type="text"
                    name="phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t('settingsPage.phoneOptionalPlaceholder')}
                    className="px-3.5 py-2.5 rounded-xl border border-outline bg-surface-container-low font-semibold outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-outline-variant/15 space-y-4">
                <div className="flex flex-col gap-1">
                  <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.currentPassword')}</label>
                  <div className="relative">
                    <input
                      type={showCurrentPass ? 'text' : 'password'}
                      name="current_password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder={t('settingsPage.currentPasswordPlaceholder')}
                      className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-outline bg-surface-container-low font-semibold outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface"
                      aria-label={t('settingsPage.togglePasswordVisibility')}
                    >
                      <Icon name={showCurrentPass ? 'visibility_off' : 'visibility'} className="text-base" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1">
                    <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.newPassword')}</label>
                    <div className="relative">
                      <input
                        type={showNewPass ? 'text' : 'password'}
                        name="new_password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder={t('settingsPage.newPasswordPlaceholder')}
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-outline bg-surface-container-low font-semibold outline-none focus:border-primary"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPass((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface"
                        aria-label={t('settingsPage.togglePasswordVisibility')}
                      >
                        <Icon name={showNewPass ? 'visibility_off' : 'visibility'} className="text-base" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.confirmPassword')}</label>
                    <div className="relative">
                      <input
                        type={showConfirmPass ? 'text' : 'password'}
                        name="confirm_password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder={t('settingsPage.confirmPasswordPlaceholder')}
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-outline bg-surface-container-low font-semibold outline-none focus:border-primary"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPass((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface"
                        aria-label={t('settingsPage.togglePasswordVisibility')}
                      >
                        <Icon name={showConfirmPass ? 'visibility_off' : 'visibility'} className="text-base" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 bg-primary text-on-primary font-bold text-xs rounded-2xl shadow-md hover:bg-opacity-95 cursor-pointer disabled:opacity-50"
              >
                {submitting ? t('settingsPage.savingChanges') : t('settingsPage.saveProfileChanges')}
              </button>
            </form>
          </section>
        )}

        {/* View 4: Preferences */}
        {effectiveView === 'preferences' && (
          <section className={`bg-surface-container-lowest rounded-[24px] md:rounded-2xl p-6 shadow-sm border border-outline-variant/35 space-y-4 animate-scaleIn ${activeView === 'menu' ? 'hidden md:block' : ''}`}>
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/15">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('settingsPage.togglesAndAlerts')}</h3>
              <button
                onClick={() => setActiveView('menu')}
                className="md:hidden text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
              >
                <Icon name="arrow_back" className="text-[12px]" />
                <span>{t('common.back')}</span>
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="flex items-center justify-between p-2">
                <div>
                  <p className="font-bold text-on-surface text-xs">{t('settingsPage.pushNotifications')}</p>
                  <p className="text-[10px] text-on-surface-variant font-medium mt-0.5">{t('settingsPage.pushNotificationsDesc')}</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pushEnabled}
                    onChange={() => setPushEnabled(!pushEnabled)}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-outline-variant rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary animate-fadeIn"></div>
                </label>
              </div>

              <div className="flex items-center justify-between p-2 border-t border-outline-variant/15 pt-4">
                <div>
                  <p className="font-bold text-on-surface text-xs">{t('settingsPage.emailAlerts')}</p>
                  <p className="text-[10px] text-on-surface-variant font-medium mt-0.5">{t('settingsPage.emailAlertsDesc')}</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={() => setEmailEnabled(!emailEnabled)}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-outline-variant rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary animate-fadeIn"></div>
                </label>
              </div>
            </div>
          </section>
        )}

        {/* View 4b: Language */}
        {effectiveView === 'language' && (
          <section className={`bg-surface-container-lowest rounded-[24px] md:rounded-2xl p-6 shadow-sm border border-outline-variant/35 space-y-4 animate-scaleIn ${activeView === 'menu' ? 'hidden md:block' : ''}`}>
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/15">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('settingsPage.language')}</h3>
              <button
                onClick={() => setActiveView('menu')}
                className="md:hidden text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
              >
                <Icon name="arrow_back" className="text-[12px]" />
                <span>{t('common.back')}</span>
              </button>
            </div>

            <LanguageSelector />
          </section>
        )}

        {/* View 5: Switch Profile */}
        {activeView === 'switch-profile' && user?.role === 'teacher' && (
          <section className="bg-surface-container-lowest rounded-[24px] md:rounded-2xl p-6 shadow-sm border border-outline-variant/35 space-y-4 animate-scaleIn text-xs">
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/15">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('settingsPage.savedAccounts')}</h3>
              <button
                onClick={() => setActiveView('menu')}
                className="md:hidden text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
              >
                <Icon name="arrow_back" className="text-[12px]" />
                <span>{t('common.back')}</span>
              </button>
            </div>

            <div className="space-y-3">
              {savedAccounts.length === 0 ? (
                <p className="text-xs text-on-surface-variant font-medium">{t('settingsPage.noOtherSavedAccounts')}</p>
              ) : (
                <div className="space-y-2.5">
                  {savedAccounts.map(acc => (
                    <div
                      key={acc.user_id}
                      onClick={() => handleSwitchProfile(acc.user_id)}
                      className="flex items-center gap-3 p-2.5 rounded-xl border border-outline-variant/30 hover:bg-surface-container-low transition-colors cursor-pointer group"
                    >
                      <div className="w-8 h-8 rounded-lg bg-primary-fixed text-primary flex items-center justify-center font-extrabold text-xs uppercase">
                        {acc.full_name?.[0] || 'U'}
                      </div>
                      <div className="text-left flex-1 min-w-0">
                        <h4 className="text-xs font-bold text-on-surface group-hover:text-primary transition-colors truncate">{acc.full_name}</h4>
                        <p className="text-[9px] text-outline font-semibold uppercase">{t(`roles.${acc.role}`, { defaultValue: acc.role })}</p>
                      </div>
                      <Icon name="chevron_right" className="text-outline text-base group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  ))}
                </div>
              )}

              <button
                onClick={handleAddNewAccount}
                className="w-full flex items-center justify-center gap-1.5 mt-2 py-2.5 border border-dashed border-primary/40 hover:bg-primary/5 rounded-xl transition-colors text-xs font-bold text-primary cursor-pointer"
              >
                <Icon name="person_add" className="text-sm" />
                <span>{t('common.addExistingAccount')}</span>
              </button>
            </div>
          </section>
        )}

        {/* View 6: Help & Support */}
        {activeView === 'support' && (
          <section className="bg-surface-container-lowest rounded-[24px] md:rounded-2xl p-6 shadow-sm border border-outline-variant/35 space-y-4 animate-scaleIn text-xs">
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/15">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('settingsPage.helpDocumentation')}</h3>
              <button
                onClick={() => setActiveView('menu')}
                className="md:hidden text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
              >
                <Icon name="arrow_back" className="text-[12px]" />
                <span>{t('common.back')}</span>
              </button>
            </div>

            <div className="space-y-4">
              <div className="p-3 bg-surface-container-low rounded-xl">
                <h5 className="font-bold text-on-surface">{t('settingsPage.faqSupportCenter')}</h5>
                <p className="text-[10px] text-on-surface-variant mt-1">{t('settingsPage.faqSupportCenterDesc')}</p>
              </div>
              <div className="p-3 bg-surface-container-low rounded-xl">
                <h5 className="font-bold text-on-surface">{t('settingsPage.privacyPolicy')}</h5>
                <p className="text-[10px] text-on-surface-variant mt-1">{t('settingsPage.privacyPolicyShortDesc')}</p>
                <a
                  href="https://avyamlabs.com/privacy-policy/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-primary font-bold text-[11px] hover:underline mt-2"
                >
                  <span>https://avyamlabs.com/privacy-policy/</span>
                  <Icon name="open_in_new" className="text-[12px]" />
                </a>
              </div>
              <div className="p-3 bg-surface-container-low rounded-xl">
                <h5 className="font-bold text-on-surface">{t('settingsPage.systemDetails')}</h5>
                <p className="text-[10px] text-on-surface-variant mt-1">{t('settingsPage.versionLabel')}</p>
              </div>
            </div>
          </section>
        )}

          </div>
        </div>
      </div>
    </DashboardLayout>
  )
}
