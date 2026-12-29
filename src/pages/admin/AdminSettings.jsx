import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../context/AuthContext'
import api from '../../api/axios'
import DashboardLayout from '../../components/layout/DashboardLayout'
import Icon from '../../components/common/Icon'
import LanguageSelector from '../../components/common/LanguageSelector'
import DeleteAccountSection from '../../components/common/DeleteAccountSection'
import defaultLogo from '../../assets/logo.png'

const PHONE_RE = /^[+\d][\d\s-]{6,18}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export default function AdminSettings() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { user, logout, refreshUser, switchAccount, addAccount, updateUser, updateCredentialsSession } = useAuth()

  // activeView: 'menu' | 'org-branding' | 'my-profile' | 'teachers' | 'students' | 'language' | 'switch-profile'
  const [activeView, setActiveView] = useState('menu')

  // Organization Branding State
  const [orgName, setOrgName] = useState(user?.org_name || '')
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [savingOrgName, setSavingOrgName] = useState(false)

  useEffect(() => {
    if (user?.org_name) setOrgName(user.org_name)
  }, [user?.org_name])

  const [savedAccounts, setSavedAccounts] = useState([])
  useEffect(() => {
    if (!user) return
    try {
      const saved = JSON.parse(localStorage.getItem('educore_saved_accounts') || '[]')
      const others = saved.filter(r => r.user_id !== user.id)
      setSavedAccounts(others)
    } catch (err) {
      console.error('Failed to load accounts in AdminSettings:', err)
    }
  }, [user])
  const [message, setMessage] = useState('')
  const [messageIsError, setMessageIsError] = useState(false)

  // Own Profile state
  const [firstName, setFirstName] = useState(user?.first_name || '')
  const [lastName, setLastName] = useState(user?.last_name || '')
  const [email, setEmail] = useState(user?.email || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [currentPassword, setCurrentPassword] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrentPass, setShowCurrentPass] = useState(false)
  const [showNewPass, setShowNewPass] = useState(false)
  const [showConfirmPass, setShowConfirmPass] = useState(false)
  const [submittingSelf, setSubmittingSelf] = useState(false)

  useEffect(() => {
    if (user) {
      setFirstName(user.first_name || '')
      setLastName(user.last_name || '')
      setEmail(user.email || '')
      setPhone(user.phone || '')
    }
  }, [user])

  // Teachers State
  const [teachers, setTeachers] = useState([])
  const [selectedTeacherId, setSelectedTeacherId] = useState('')
  const [teacherEmail, setTeacherEmail] = useState('')
  const [teacherPhone, setTeacherPhone] = useState('')
  const [teacherPassword, setTeacherPassword] = useState('')
  const [submittingTeacher, setSubmittingTeacher] = useState(false)

  // Students State
  const [students, setStudents] = useState([])
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [studentEmail, setStudentEmail] = useState('')
  const [studentPhone, setStudentPhone] = useState('')
  const [studentPassword, setStudentPassword] = useState('')
  const [submittingStudent, setSubmittingStudent] = useState(false)

  // Fetch Lists
  const loadFacultyAndStudents = async () => {
    try {
      const [teachersRes, studentsRes] = await Promise.all([
        api.get('/teachers'),
        api.get('/students')
      ])
      setTeachers(teachersRes.data || [])
      setStudents(studentsRes.data || [])
    } catch (err) {
      console.error('Failed to load faculty and students:', err)
    }
  }

  useEffect(() => {
    loadFacultyAndStudents()
  }, [])

  const showMsg = (text, isErr = false) => {
    setMessage(text)
    setMessageIsError(isErr)
  }

  // Handle Teacher Select Change
  const handleTeacherChange = (e) => {
    const id = e.target.value
    setSelectedTeacherId(id)
    const selected = teachers.find(tItem => tItem.id === id)
    if (selected) {
      setTeacherEmail(selected.email || '')
      setTeacherPhone(selected.phone || '')
    } else {
      setTeacherEmail('')
      setTeacherPhone('')
    }
    setTeacherPassword('')
  }

  // Handle Student Select Change
  const handleStudentChange = (e) => {
    const id = e.target.value
    setSelectedStudentId(id)
    const selected = students.find(s => s.id === id)
    if (selected) {
      setStudentEmail(selected.email || '')
      setStudentPhone(selected.phone || '')
    } else {
      setStudentEmail('')
      setStudentPhone('')
    }
    setStudentPassword('')
  }

  const handleOrgLogoUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      showMsg(t('adminSettings.logoSizeLimit'), true)
      return
    }
    setUploadingLogo(true)
    showMsg('')
    try {
      const formData = new FormData()
      formData.append('file', file)
      await api.post('/organizations/me/logo', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      await refreshUser()
      showMsg(t('adminSettings.orgLogoUpdated'))
    } catch (err) {
      console.error(err)
      showMsg(err.response?.data?.error || t('adminSettings.orgLogoUploadFailed'), true)
    } finally {
      setUploadingLogo(false)
      e.target.value = ''
    }
  }

  const handleRemoveOrgLogo = async () => {
    setUploadingLogo(true)
    showMsg('')
    try {
      await api.delete('/organizations/me/logo')
      const refreshed = await refreshUser()
      if (!refreshed && user && updateUser) {
        updateUser({ ...user, org_logo_url: null })
      }
      showMsg(t('adminSettings.orgLogoRemoved'))
    } catch (err) {
      console.error(err)
      showMsg(err.response?.data?.error || t('adminSettings.orgLogoRemoveFailed'), true)
    } finally {
      setUploadingLogo(false)
    }
  }

  const handleSaveOrgName = async (e) => {
    e.preventDefault()
    const trimmed = orgName.trim()
    if (!trimmed) {
      showMsg(t('adminSettings.orgNameEmpty'), true)
      return
    }
    setSavingOrgName(true)
    showMsg('')
    try {
      const res = await api.patch('/organizations/me/branding', { name: trimmed })
      const refreshed = await refreshUser()
      if (!refreshed && user && updateUser) {
        updateUser({ ...user, org_name: res?.data?.name ?? trimmed })
      }
      showMsg(t('adminSettings.orgNameUpdated'))
    } catch (err) {
      console.error(err)
      showMsg(err.response?.data?.error || t('adminSettings.orgNameUpdateFailed'), true)
    } finally {
      setSavingOrgName(false)
    }
  }

  // Save Self via PUT /auth/me/credentials
  const handleSaveSelf = async (e) => {
    e.preventDefault()
    showMsg('')

    const trimmedEmail = email.trim()
    const trimmedPhone = phone.trim()
    const existingEmail = (user?.email || '').trim().toLowerCase()
    const existingPhone = (user?.phone || '').trim()

    if (!EMAIL_RE.test(trimmedEmail)) {
      showMsg(t('settingsPage.invalidEmail'), true)
      return
    }
    if (trimmedPhone.length > 0 && !PHONE_RE.test(trimmedPhone)) {
      showMsg(t('settingsPage.invalidPhone'), true)
      return
    }
    if (password.length > 0 && password.length < 8) {
      showMsg(t('settingsPage.passwordMinLength'), true)
      return
    }
    if (password !== confirmPassword) {
      showMsg(t('settingsPage.passwordsDoNotMatch'), true)
      return
    }

    const emailChanged = trimmedEmail.toLowerCase() !== existingEmail
    const phoneChanged = trimmedPhone !== existingPhone
    const passwordChanged = password.length > 0

    if ((emailChanged || phoneChanged || passwordChanged) && !currentPassword) {
      showMsg(t('settingsPage.currentPasswordRequired'), true)
      return
    }

    setSubmittingSelf(true)
    try {
      const payload = {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: trimmedEmail,
        phone: trimmedPhone,
      }
      if (currentPassword) payload.current_password = currentPassword
      if (password) payload.new_password = password

      const res = await api.put('/auth/me/credentials', payload)
      if (updateCredentialsSession) {
        updateCredentialsSession(res.data)
      } else if (updateUser) {
        const updatedUser = res.data?.user || {
          ...user,
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          full_name: `${firstName.trim()} ${lastName.trim()}`.trim(),
          email: trimmedEmail,
          phone: trimmedPhone || null,
        }
        updateUser(updatedUser)
      }
      showMsg(t('adminSettings.profileUpdated'))
      setCurrentPassword('')
      setPassword('')
      setConfirmPassword('')
    } catch (err) {
      console.error(err)
      showMsg(err.response?.data?.detail || err.response?.data?.error || t('adminSettings.saveSettingsFailed'), true)
    } finally {
      setSubmittingSelf(false)
    }
  }

  // Save Teacher credentials
  const handleSaveTeacherCreds = async (e) => {
    e.preventDefault()
    if (!selectedTeacherId) return
    const selected = teachers.find(tItem => tItem.id === selectedTeacherId)
    if (!selected) return

    setSubmittingTeacher(true)
    showMsg('')
    try {
      const payload = { email: teacherEmail, phone: teacherPhone }
      if (teacherPassword) payload.password = teacherPassword

      await api.put(`/admin/users/${selected.user_id}/credentials`, payload)
      showMsg(t('adminSettings.teacherCredsUpdated'))
      setTeacherPassword('')
      loadFacultyAndStudents()
      setTimeout(() => showMsg(''), 4000)
    } catch (err) {
      console.error(err)
      showMsg(err.response?.data?.detail || t('adminSettings.teacherCredsFailed'), true)
    } finally {
      setSubmittingTeacher(false)
    }
  }

  // Save Student credentials
  const handleSaveStudentCreds = async (e) => {
    e.preventDefault()
    if (!selectedStudentId) return
    const selected = students.find(s => s.id === selectedStudentId)
    if (!selected) return

    setSubmittingStudent(true)
    showMsg('')
    try {
      const payload = { email: studentEmail, phone: studentPhone }
      if (studentPassword) payload.password = studentPassword

      await api.put(`/admin/users/${selected.user_id}/credentials`, payload)
      showMsg(t('adminSettings.studentCredsUpdated'))
      setStudentPassword('')
      loadFacultyAndStudents()
      setTimeout(() => showMsg(''), 4000)
    } catch (err) {
      console.error(err)
      showMsg(err.response?.data?.detail || t('adminSettings.studentCredsFailed'), true)
    } finally {
      setSubmittingStudent(false)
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
        user_data: user,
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
        user_data: user,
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

  return (
    <DashboardLayout>
      <div className="space-y-stack-lg mt-stack-md pb-24 max-w-xl mx-auto">

        {/* Header */}
        <section className="flex items-center justify-between pb-2 border-b border-outline-variant/20 mb-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                if (activeView !== 'menu') {
                  setActiveView('menu')
                  showMsg('')
                } else {
                  navigate('/admin/dashboard')
                }
              }}
              className="text-primary hover:bg-surface-container-high p-2 rounded-full transition-colors active:scale-95 duration-200"
            >
              <Icon name="arrow_back" />
            </button>
            <div>
              <h2 className="font-headline-lg-mobile md:font-headline-lg text-headline-lg-mobile md:text-headline-lg text-primary font-bold">
                {activeView === 'menu' && t('settingsPage.account')}
                {activeView === 'org-branding' && t('adminSettings.orgSettings')}
                {activeView === 'my-profile' && t('settingsPage.accountCredentials')}
                {activeView === 'teachers' && t('adminSettings.facultyAccessControl')}
                {activeView === 'students' && t('adminSettings.studentAccessControl')}
                {activeView === 'language' && t('settingsPage.language')}
                {activeView === 'switch-profile' && t('settingsPage.switchAccount')}
              </h2>
              <p className="text-on-surface-variant text-xs font-semibold mt-0.5">
                {activeView === 'menu' && t('adminSettings.menuSubtitle')}
                {activeView === 'org-branding' && t('adminSettings.orgSettingsSubtitle')}
                {activeView === 'my-profile' && t('adminSettings.myProfileSubtitle')}
                {activeView === 'teachers' && t('adminSettings.facultySubtitle')}
                {activeView === 'students' && t('adminSettings.studentSubtitle')}
                {activeView === 'language' && t('settingsPage.languageSubtitle')}
              </p>
            </div>
          </div>
        </section>

        {message && (
          <div className={`p-3 rounded-xl text-center text-xs font-bold mb-4 ${
            messageIsError
              ? 'bg-error-container text-error border border-error/20'
              : 'bg-green-50 text-green-700 border border-green-200'
          }`}>
            {message}
          </div>
        )}

        {/* View 1: Root Menu */}
        {activeView === 'menu' && (
          <div className="space-y-3.5 animate-fadeIn">
            <div
              onClick={() => setActiveView('org-branding')}
              className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <Icon name="apartment" className="text-primary text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-on-surface">{t('adminSettings.orgSettings')}</h4>
                  <p className="text-[10px] text-outline font-semibold">{t('adminSettings.orgSettingsDesc')}</p>
                </div>
              </div>
              <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
            </div>

            <div
              onClick={() => setActiveView('my-profile')}
              className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <Icon name="account_circle" className="text-primary text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-on-surface">{t('adminSettings.accountSettings')}</h4>
                  <p className="text-[10px] text-outline font-semibold">{t('adminSettings.accountSettingsDesc')}</p>
                </div>
              </div>
              <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
            </div>

            <div
              onClick={() => setActiveView('teachers')}
              className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <Icon name="school" className="text-secondary text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-on-surface">{t('adminSettings.facultyAccessControl')}</h4>
                  <p className="text-[10px] text-outline font-semibold">{t('adminSettings.facultyAccessControlDesc')}</p>
                </div>
              </div>
              <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
            </div>

            <div
              onClick={() => setActiveView('students')}
              className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <Icon name="groups" className="text-tertiary text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-on-surface">{t('adminSettings.studentAccessControl')}</h4>
                  <p className="text-[10px] text-outline font-semibold">{t('adminSettings.studentAccessControlDesc')}</p>
                </div>
              </div>
              <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
            </div>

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

            <div
              onClick={() => setActiveView('switch-profile')}
              className="flex items-center justify-between p-4 bg-surface-container-lowest border border-outline-variant/35 rounded-2xl hover:bg-surface-container-low transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <Icon name="switch_account" className="text-primary text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-on-surface">{t('settingsPage.switchAccount')}</h4>
                  <p className="text-[10px] text-outline font-semibold">{t('adminSettings.switchAccountDesc')}</p>
                </div>
              </div>
              <Icon name="chevron_right" className="text-outline group-hover:translate-x-0.5 transition-transform text-lg" />
            </div>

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

            <div
              onClick={handleLogout}
              className="flex items-center justify-between p-4 bg-red-50/50 border border-red-100 rounded-2xl hover:bg-red-50 transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <Icon name="logout" className="text-error text-xl" />
                <div className="text-left">
                  <h4 className="text-xs font-bold text-error">{t('common.signOut')}</h4>
                  <p className="text-[10px] text-red-400 font-semibold mt-0.5">{t('adminSettings.signOutDesc')}</p>
                </div>
              </div>
              <Icon name="chevron_right" className="text-red-300 group-hover:translate-x-0.5 transition-transform text-lg" />
            </div>

            <DeleteAccountSection />
          </div>
        )}

        {/* View: Organization Branding */}
        {activeView === 'org-branding' && (
          <section className="bg-surface-container-lowest rounded-[24px] p-6 shadow-sm border border-outline-variant/35 space-y-6 animate-scaleIn">
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/15">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('adminSettings.orgSettings')}</h3>
              <button
                onClick={() => setActiveView('menu')}
                className="text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
              >
                <Icon name="arrow_back" className="text-[12px]" />
                <span>{t('adminSettings.settingsList')}</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-surface-container-low/50 border border-outline-variant/25">
              <div className="w-20 h-20 rounded-2xl bg-white border border-outline-variant/30 shadow-sm overflow-hidden flex items-center justify-center shrink-0">
                <img
                  src={user?.org_logo_url || defaultLogo}
                  alt={user?.org_name || t('adminSettings.orgLogoAlt')}
                  onError={(e) => { e.currentTarget.src = defaultLogo }}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 text-center sm:text-left space-y-2">
                <div>
                  <h4 className="text-xs font-bold text-on-surface">{t('adminSettings.orgPhotoLogo')}</h4>
                  <p className="text-[10px] text-outline font-semibold mt-0.5">
                    {t('adminSettings.orgPhotoLogoDesc')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                  <label className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-bold text-white bg-primary hover:opacity-95 cursor-pointer transition-opacity ${uploadingLogo ? 'opacity-60 pointer-events-none' : ''}`}>
                    <Icon name="upload" className="text-[14px]" />
                    <span>{uploadingLogo ? t('userManagement.uploading') : (user?.org_logo_url ? t('adminSettings.changeLogo') : t('adminSettings.uploadLogo'))}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleOrgLogoUpload}
                      disabled={uploadingLogo}
                      className="hidden"
                    />
                  </label>
                  {user?.org_logo_url && (
                    <button
                      type="button"
                      onClick={handleRemoveOrgLogo}
                      disabled={uploadingLogo}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold text-error bg-red-50 hover:bg-red-100 border border-red-200 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Icon name="delete" className="text-[14px]" />
                      <span>{t('adminSettings.remove')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveOrgName} className="space-y-4 text-xs">
              <div className="flex flex-col gap-1">
                <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('adminSettings.orgDisplayName')}</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={orgName}
                  onChange={e => setOrgName(e.target.value)}
                  placeholder={t('adminSettings.orgDisplayNamePlaceholder')}
                  className="bg-surface-container-low/50 border border-outline-variant/40 rounded-xl px-4 py-2.5 text-xs text-on-surface font-semibold focus:outline-none focus:border-primary"
                />
              </div>

              <button
                type="submit"
                disabled={savingOrgName}
                className="w-full py-3 bg-gradient-to-r from-[#6351E0] to-[#DD62F2] text-white font-bold text-xs rounded-xl shadow-md hover:opacity-95 active:scale-98 transition-all disabled:opacity-50"
              >
                {savingOrgName ? t('common.saving') : t('adminManagement.saveChanges')}
              </button>
            </form>
          </section>
        )}

        {/* View 2: My Profile */}
        {activeView === 'my-profile' && (
          <section className="bg-surface-container-lowest rounded-[24px] p-6 shadow-sm border border-outline-variant/35 space-y-4 animate-scaleIn">
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/15">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('adminSettings.editCredentials')}</h3>
              <button
                onClick={() => setActiveView('menu')}
                className="text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
              >
                <Icon name="arrow_back" className="text-[12px]" />
                <span>{t('adminSettings.settingsList')}</span>
              </button>
            </div>

            <form onSubmit={handleSaveSelf} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1">
                  <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.firstName')}</label>
                  <input
                    type="text"
                    name="first_name"
                    value={firstName}
                    onChange={e => setFirstName(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.lastName')}</label>
                  <input
                    type="text"
                    name="last_name"
                    value={lastName}
                    onChange={e => setLastName(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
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
                    onChange={e => setEmail(e.target.value)}
                    className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.phoneNumber')}</label>
                  <input
                    type="text"
                    name="phone"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder={t('settingsPage.phoneOptionalPlaceholder')}
                    className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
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
                      placeholder={t('settingsPage.currentPasswordPlaceholder')}
                      value={currentPassword}
                      onChange={e => setCurrentPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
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
                        placeholder={t('settingsPage.newPasswordPlaceholder')}
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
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
                        placeholder={t('settingsPage.confirmPasswordPlaceholder')}
                        value={confirmPassword}
                        onChange={e => setConfirmPassword(e.target.value)}
                        className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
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
                disabled={submittingSelf}
                className="w-full py-3 bg-primary text-on-primary font-bold text-xs rounded-2xl shadow-md hover:bg-opacity-95 cursor-pointer disabled:opacity-50"
              >
                {submittingSelf ? t('adminSettings.savingCredentials') : t('settingsPage.saveProfileChanges')}
              </button>
            </form>
          </section>
        )}

        {/* View 2b: Language */}
        {activeView === 'language' && (
          <section className="bg-surface-container-lowest rounded-[24px] p-6 shadow-sm border border-outline-variant/35 space-y-4 animate-scaleIn">
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/15">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('settingsPage.language')}</h3>
              <button
                onClick={() => setActiveView('menu')}
                className="text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
              >
                <Icon name="arrow_back" className="text-[12px]" />
                <span>{t('adminSettings.settingsList')}</span>
              </button>
            </div>

            <LanguageSelector />
          </section>
        )}

        {/* View 3: Teachers */}
        {activeView === 'teachers' && (
          <section className="bg-surface-container-lowest rounded-[24px] p-6 shadow-sm border border-outline-variant/35 space-y-4 animate-scaleIn">
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/15">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('adminSettings.facultyLoginAdmin')}</h3>
              <button
                onClick={() => setActiveView('menu')}
                className="text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
              >
                <Icon name="arrow_back" className="text-[12px]" />
                <span>{t('adminSettings.settingsList')}</span>
              </button>
            </div>

            <form onSubmit={handleSaveTeacherCreds} className="space-y-4 text-xs">
              <div className="flex flex-col gap-1">
                <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('adminSettings.selectFacultyMember')}</label>
                <select
                  value={selectedTeacherId}
                  onChange={handleTeacherChange}
                  className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary cursor-pointer font-semibold"
                >
                  <option value="">{t('adminSettings.chooseTeacher')}</option>
                  {teachers.map(tItem => (
                    <option key={tItem.id} value={tItem.id}>{tItem.full_name}{tItem.subjects?.length ? ` (${tItem.subjects.join(', ')})` : ''}</option>
                  ))}
                </select>
              </div>

              {selectedTeacherId && (
                <div className="space-y-4 animate-fadeIn">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('adminSettings.teacherEmail')}</label>
                      <input
                        type="email"
                        value={teacherEmail}
                        onChange={e => setTeacherEmail(e.target.value)}
                        className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
                        required
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('adminSettings.teacherPhone')}</label>
                      <input
                        type="text"
                        value={teacherPhone}
                        onChange={e => setTeacherPhone(e.target.value)}
                        className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.newPassword')}</label>
                    <input
                      type="password"
                      placeholder={t('adminSettings.leaveBlankToKeep')}
                      value={teacherPassword}
                      onChange={e => setTeacherPassword(e.target.value)}
                      className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submittingTeacher}
                    className="w-full py-3 bg-secondary text-on-secondary font-bold text-xs rounded-2xl shadow-md hover:bg-opacity-95 cursor-pointer disabled:opacity-50"
                  >
                    {submittingTeacher ? t('common.saving') : t('adminSettings.updateFacultyCreds')}
                  </button>
                </div>
              )}
            </form>
          </section>
        )}

        {/* View 4: Students */}
        {activeView === 'students' && (
          <section className="bg-surface-container-lowest rounded-[24px] p-6 shadow-sm border border-outline-variant/35 space-y-4 animate-scaleIn">
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/15">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('adminSettings.studentLoginAdmin')}</h3>
              <button
                onClick={() => setActiveView('menu')}
                className="text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
              >
                <Icon name="arrow_back" className="text-[12px]" />
                <span>{t('adminSettings.settingsList')}</span>
              </button>
            </div>

            <form onSubmit={handleSaveStudentCreds} className="space-y-4 text-xs">
              <div className="flex flex-col gap-1">
                <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('adminSettings.selectStudent')}</label>
                <select
                  value={selectedStudentId}
                  onChange={handleStudentChange}
                  className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary cursor-pointer font-semibold"
                >
                  <option value="">{t('adminSettings.chooseStudent')}</option>
                  {students.map(s => (
                    <option key={s.id} value={s.id}>{t('adminReports.studentClassOption', { name: s.full_name, grade: s.grade, section: s.section })}</option>
                  ))}
                </select>
              </div>

              {selectedStudentId && (
                <div className="space-y-4 animate-fadeIn">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('adminSettings.studentEmail')}</label>
                      <input
                        type="email"
                        value={studentEmail}
                        onChange={e => setStudentEmail(e.target.value)}
                        className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
                        required
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('adminSettings.studentPhone')}</label>
                      <input
                        type="text"
                        value={studentPhone}
                        onChange={e => setStudentPhone(e.target.value)}
                        className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="font-bold text-[10px] text-on-surface-variant uppercase">{t('settingsPage.newPassword')}</label>
                    <input
                      type="password"
                      placeholder={t('adminSettings.leaveBlankToKeep')}
                      value={studentPassword}
                      onChange={e => setStudentPassword(e.target.value)}
                      className="px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface-container-low outline-none focus:border-primary font-semibold"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submittingStudent}
                    className="w-full py-3 bg-secondary text-on-secondary font-bold text-xs rounded-2xl shadow-md hover:bg-opacity-95 cursor-pointer disabled:opacity-50"
                  >
                    {submittingStudent ? t('common.saving') : t('adminSettings.updateStudentCreds')}
                  </button>
                </div>
              )}
            </form>
          </section>
        )}

        {/* View 5: Switch Profile */}
        {activeView === 'switch-profile' && (
          <section className="bg-surface-container-lowest rounded-[24px] p-6 shadow-sm border border-outline-variant/35 space-y-4 animate-scaleIn text-xs">
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/15">
              <h3 className="text-xs font-black text-on-surface uppercase tracking-wider">{t('settingsPage.savedAccounts')}</h3>
              <button
                onClick={() => setActiveView('menu')}
                className="text-[10px] font-bold text-primary hover:underline flex items-center gap-0.5"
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

      </div>
    </DashboardLayout>
  )
}
