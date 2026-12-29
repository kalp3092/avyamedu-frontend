import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../context/AuthContext'
import DashboardLayout from '../../components/layout/DashboardLayout'
import api from '../../api/axios'
import Icon from '../../components/common/Icon'
import LanguageSelector from '../../components/common/LanguageSelector'

const PHONE_RE = /^[+\d][\d\s-]{6,18}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export default function SuperAdminSettings() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { user, logout, updateUser, updateCredentialsSession } = useAuth()

  // Own profile form state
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
  const [isEditingSelf, setIsEditingSelf] = useState(false)
  const [selfSubmitting, setSelfSubmitting] = useState(false)
  const [selfError, setSelfError] = useState('')
  const [selfSuccess, setSelfSuccess] = useState('')

  useEffect(() => {
    if (user) {
      setFirstName(user.first_name || '')
      setLastName(user.last_name || '')
      setEmail(user.email || '')
      setPhone(user.phone || '')
    }
  }, [user])

  // Admins management state
  const [admins, setAdmins] = useState([])
  const [selectedAdminId, setSelectedAdminId] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPhone, setAdminPhone] = useState('')
  const [adminPassword, setAdminPassword] = useState('')
  const [adminSubmitting, setAdminSubmitting] = useState(false)
  const [adminError, setAdminError] = useState('')
  const [adminSuccess, setAdminSuccess] = useState('')

  const fetchAdmins = async () => {
    try {
      const { data } = await api.get('/superadmin/admins')
      setAdmins(data)
    } catch (err) {
      console.error('Failed to load administrators', err)
    }
  }

  useEffect(() => {
    fetchAdmins()
  }, [])

  const handleSelectAdmin = (e) => {
    const id = e.target.value
    setSelectedAdminId(id)
    const selected = admins.find(a => a.id === id)
    if (selected) {
      setAdminEmail(selected.email)
      setAdminPhone(selected.phone)
    } else {
      setAdminEmail('')
      setAdminPhone('')
    }
    setAdminPassword('')
    setAdminSuccess('')
    setAdminError('')
  }

  const handleSaveSelf = async (e) => {
    e.preventDefault()
    setSelfError('')
    setSelfSuccess('')

    const trimmedEmail = email.trim()
    const trimmedPhone = phone.trim()
    const existingEmail = (user?.email || '').trim().toLowerCase()
    const existingPhone = (user?.phone || '').trim()

    if (!EMAIL_RE.test(trimmedEmail)) {
      setSelfError(t('settingsPage.invalidEmail'))
      return
    }
    if (trimmedPhone.length > 0 && !PHONE_RE.test(trimmedPhone)) {
      setSelfError(t('settingsPage.invalidPhone'))
      return
    }
    if (password.length > 0 && password.length < 8) {
      setSelfError(t('settingsPage.passwordMinLength'))
      return
    }
    if (password !== confirmPassword) {
      setSelfError(t('settingsPage.passwordsDoNotMatch'))
      return
    }

    const emailChanged = trimmedEmail.toLowerCase() !== existingEmail
    const phoneChanged = trimmedPhone !== existingPhone
    const passwordChanged = password.length > 0

    if ((emailChanged || phoneChanged || passwordChanged) && !currentPassword) {
      setSelfError(t('settingsPage.currentPasswordRequired'))
      return
    }

    setSelfSubmitting(true)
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
      setSelfSuccess(t('settingsPage.credentialsSavedSuccess'))
      setIsEditingSelf(false)
      setCurrentPassword('')
      setPassword('')
      setConfirmPassword('')
    } catch (err) {
      setSelfError(err.response?.data?.detail || err.response?.data?.error || t('settingsPage.credentialsSaveFailed'))
    } finally {
      setSelfSubmitting(false)
    }
  }

  const handleSaveAdmin = async (e) => {
    e.preventDefault()
    if (!selectedAdminId) return
    setAdminError('')
    setAdminSuccess('')
    setAdminSubmitting(true)
    try {
      const payload = { email: adminEmail, phone: adminPhone }
      if (adminPassword) payload.password = adminPassword

      await api.put(`/superadmin/users/${selectedAdminId}/credentials`, payload)
      setAdminSuccess(t('superAdminSettings.adminCredsUpdated'))
      setAdminPassword('')
      fetchAdmins()
    } catch (err) {
      setAdminError(err.response?.data?.detail || t('superAdminSettings.adminCredsFailed'))
    } finally {
      setAdminSubmitting(false)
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

  return (
    <DashboardLayout>
      <div className="space-y-stack-lg mt-stack-md pb-24 max-w-2xl mx-auto">

        {/* Top Header */}
        <section className="flex items-center gap-stack-md pb-2 border-b border-outline-variant/20">
          <button
            onClick={() => navigate(-1)}
            className="w-10 h-10 flex items-center justify-center rounded-full text-on-surface hover:bg-surface-container-low transition-colors active:scale-95 duration-150"
          >
            <Icon name="arrow_back" />
          </button>
          <h2 className="font-headline-lg-mobile text-headline-lg-mobile text-primary font-bold">{t('superAdminSettings.title')}</h2>
        </section>

        {/* Section 1: Super Admin Profile Settings */}
        <section className="bg-surface-container-lowest rounded-2xl p-stack-md shadow-sm border border-outline-variant/35">
          <div className="flex items-center justify-between mb-4 border-b border-outline-variant/15 pb-2">
            <h3 className="font-title-lg text-sm text-on-surface font-bold">{t('superAdminSettings.myCredentials')}</h3>
            {!isEditingSelf && (
              <button
                onClick={() => setIsEditingSelf(true)}
                className="flex items-center gap-1 text-primary font-bold text-xs hover:underline cursor-pointer"
              >
                <Icon name="edit" className="text-[16px]" />
                <span>{t('superAdminSettings.editProfile')}</span>
              </button>
            )}
          </div>

          {selfError && (
            <div className="p-3 bg-error-container rounded-xl text-error text-xs font-semibold mb-3 flex items-center gap-2">
              <Icon name="error" className="text-xs" />
              <span>{selfError}</span>
            </div>
          )}

          {selfSuccess && (
            <div className="p-3 bg-green-50 rounded-xl text-green-700 text-xs font-bold mb-3 flex items-center gap-2 border border-green-200">
              <Icon name="check_circle" className="text-xs" />
              <span>{selfSuccess}</span>
            </div>
          )}

          {isEditingSelf ? (
            <form onSubmit={handleSaveSelf} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-bold text-on-surface-variant uppercase">{t('settingsPage.firstName')}</label>
                  <input
                    type="text"
                    name="first_name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-outline-variant bg-transparent text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-bold text-on-surface-variant uppercase">{t('settingsPage.lastName')}</label>
                  <input
                    type="text"
                    name="last_name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-outline-variant bg-transparent text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                    required
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-bold text-on-surface-variant uppercase">{t('settingsPage.emailAddress')}</label>
                  <input
                    type="email"
                    name="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-outline-variant bg-transparent text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-bold text-on-surface-variant uppercase">{t('settingsPage.phoneNumber')}</label>
                  <input
                    type="text"
                    name="phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t('settingsPage.phoneOptionalPlaceholder')}
                    className="px-3 py-2 rounded-xl border border-outline-variant bg-transparent text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-bold text-on-surface-variant uppercase">{t('settingsPage.currentPassword')}</label>
                <div className="relative">
                  <input
                    type={showCurrentPass ? 'text' : 'password'}
                    name="current_password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder={t('settingsPage.currentPasswordPlaceholder')}
                    className="w-full px-3 py-2 pr-9 rounded-xl border border-outline-variant bg-transparent text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface"
                  >
                    <Icon name={showCurrentPass ? 'visibility_off' : 'visibility'} className="text-base" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-bold text-on-surface-variant uppercase">{t('settingsPage.newPassword')}</label>
                  <div className="relative">
                    <input
                      type={showNewPass ? 'text' : 'password'}
                      name="new_password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t('settingsPage.newPasswordPlaceholder')}
                      className="w-full px-3 py-2 pr-9 rounded-xl border border-outline-variant bg-transparent text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface"
                    >
                      <Icon name={showNewPass ? 'visibility_off' : 'visibility'} className="text-base" />
                    </button>
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-bold text-on-surface-variant uppercase">{t('settingsPage.confirmPassword')}</label>
                  <div className="relative">
                    <input
                      type={showConfirmPass ? 'text' : 'password'}
                      name="confirm_password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={t('settingsPage.confirmPasswordPlaceholder')}
                      className="w-full px-3 py-2 pr-9 rounded-xl border border-outline-variant bg-transparent text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface"
                    >
                      <Icon name={showConfirmPass ? 'visibility_off' : 'visibility'} className="text-base" />
                    </button>
                  </div>
                </div>
              </div>
              <div className="flex gap-2 justify-end pt-2 border-t border-outline-variant/15">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingSelf(false)
                    setFirstName(user?.first_name || '')
                    setLastName(user?.last_name || '')
                    setEmail(user?.email || '')
                    setPhone(user?.phone || '')
                    setCurrentPassword('')
                    setPassword('')
                    setConfirmPassword('')
                    setSelfError('')
                  }}
                  className="px-4 py-2 border border-outline text-xs text-on-surface-variant rounded-xl cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={selfSubmitting}
                  className="px-5 py-2 bg-primary text-on-primary text-xs rounded-xl font-bold hover:shadow-md cursor-pointer"
                >
                  {selfSubmitting ? t('common.saving') : t('userManagement.saveSettings')}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-primary-fixed border border-outline-variant flex items-center justify-center font-bold text-primary text-xl">
                {user?.first_name?.[0] || 'S'}{user?.last_name?.[0] || 'A'}
              </div>
              <div>
                <h4 className="font-bold text-base text-on-surface">
                  {user?.full_name || t('superAdminSettings.superAdminFallback')}
                </h4>
                <p className="text-xs text-on-surface-variant font-medium">{t('superAdminSettings.platformSuperAdmin')}</p>
                <p className="text-[11px] text-outline font-semibold mt-0.5">{user?.email || 'superadmin@avyamedu.app'}</p>
                <p className="text-[11px] text-outline font-semibold">{user?.phone || t('studentProfile.notProvided')}</p>
              </div>
            </div>
          )}
        </section>

        {/* Section 1b: Language */}
        <section className="bg-surface-container-lowest rounded-2xl p-stack-md shadow-sm border border-outline-variant/35">
          <div className="flex items-center justify-between mb-4 border-b border-outline-variant/15 pb-2">
            <h3 className="font-title-lg text-sm text-on-surface font-bold">{t('settingsPage.language')}</h3>
          </div>
          <LanguageSelector />
        </section>

        {/* Section 2: Manage Admin Credentials */}
        <section className="bg-surface-container-lowest rounded-2xl p-stack-md shadow-sm border border-outline-variant/35">
          <div className="flex items-center justify-between mb-4 border-b border-outline-variant/15 pb-2">
            <h3 className="font-title-lg text-sm text-on-surface font-bold">{t('superAdminSettings.adminCredentials')}</h3>
          </div>

          {adminError && (
            <div className="p-3 bg-error-container rounded-xl text-error text-xs font-semibold mb-3 flex items-center gap-2">
              <Icon name="error" className="text-xs" />
              <span>{adminError}</span>
            </div>
          )}

          {adminSuccess && (
            <div className="p-3 bg-green-50 rounded-xl text-green-700 text-xs font-bold mb-3 flex items-center gap-2 border border-green-200">
              <Icon name="check_circle" className="text-xs" />
              <span>{adminSuccess}</span>
            </div>
          )}

          <div className="flex flex-col gap-3 mb-4">
            <label className="text-[10px] font-bold text-on-surface-variant uppercase">{t('superAdminSettings.selectAdminAccount')}</label>
            <select
              value={selectedAdminId}
              onChange={handleSelectAdmin}
              className="w-full px-3 py-2 border border-outline-variant rounded-xl bg-surface-container-lowest text-xs outline-none focus:border-primary cursor-pointer"
            >
              <option value="">{t('superAdminSettings.chooseAdmin')}</option>
              {admins.map(admin => (
                <option key={admin.id} value={admin.id}>{admin.full_name} ({admin.email})</option>
              ))}
            </select>
          </div>

          {selectedAdminId && (
            <form onSubmit={handleSaveAdmin} className="space-y-4 pt-3 border-t border-outline-variant/15">
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-bold text-on-surface-variant uppercase">{t('superAdminSettings.adminEmailAddress')}</label>
                <input
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-outline-variant bg-transparent text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                  required
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-bold text-on-surface-variant uppercase">{t('superAdminSettings.adminPhoneNumber')}</label>
                <input
                  type="text"
                  value={adminPhone}
                  onChange={(e) => setAdminPhone(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-outline-variant bg-transparent text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                  required
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-bold text-on-surface-variant uppercase">{t('superAdminSettings.updatePasswordOptional')}</label>
                <input
                  type="password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder={t('superAdminSettings.enterNewPassword')}
                  className="px-3 py-2 rounded-xl border border-outline-variant bg-transparent text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="submit"
                  disabled={adminSubmitting}
                  className="px-5 py-2 bg-primary text-on-primary text-xs rounded-xl font-bold hover:shadow-md cursor-pointer"
                >
                  {adminSubmitting ? t('userManagement.updating') : t('superAdminSettings.updateAdminCreds')}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Privacy Policy Section */}
        <section className="bg-surface-container-lowest rounded-2xl p-stack-md shadow-sm border border-outline-variant/35 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Icon name="shield" className="text-primary text-xl" />
            <div>
              <h4 className="text-xs font-bold text-on-surface">{t('settingsPage.privacyPolicy')}</h4>
              <p className="text-[10px] text-outline font-semibold">{t('superAdminSettings.privacyPolicyDesc')}</p>
            </div>
          </div>
          <a
            href="https://avyamlabs.com/privacy-policy/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 text-primary text-xs font-bold hover:bg-primary/20 transition-colors no-underline"
          >
            <span>{t('superAdminSettings.viewPolicy')}</span>
            <Icon name="open_in_new" className="text-xs" />
          </a>
        </section>

        {/* Logout Section */}
        <section className="pt-2">
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 bg-error text-on-error py-3.5 rounded-2xl shadow-md hover:bg-opacity-90 transition-all active:scale-95 font-bold text-sm"
          >
            <Icon name="logout" className="text-base" />
            <span>{t('settingsPage.logoutAccount')}</span>
          </button>
        </section>

      </div>
    </DashboardLayout>
  )
}
