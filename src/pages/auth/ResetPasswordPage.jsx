import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import loginIllustration from '../../assets/login_illustration.png'
import logo from '../../assets/logo.png'
import api from '../../api/axios'
import Icon from '../../components/common/Icon'

export default function ResetPasswordPage() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')

  const navigate = useNavigate()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (!token) {
      setError(t('auth.invalidResetToken'))
      return
    }

    if (newPassword.length < 6) {
      setError(t('auth.passwordMin6'))
      return
    }

    if (newPassword !== confirmPassword) {
      setError(t('settingsPage.passwordsDoNotMatch'))
      return
    }

    setLoading(true)
    try {
      await api.post('/auth/reset-password', {
        token,
        new_password: newPassword
      })
      setSuccess(t('auth.passwordResetSuccess'))
      setTimeout(() => {
        navigate('/login', { replace: true })
      }, 3000)
    } catch (err) {
      setError(err.response?.data?.detail || t('auth.passwordResetFailed'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-soft flex items-center justify-center p-container-padding-mobile md:p-container-padding-desktop">
      <main className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 bg-surface-container-lowest rounded-[32px] overflow-hidden shadow-lg border border-outline-variant/30">

        {/* Illustration — desktop only */}
        <div className="hidden lg:flex flex-col justify-center items-center bg-surface-container-low p-6 relative overflow-hidden">
          <div className="w-full max-w-sm flex flex-col items-center gap-3.5 relative z-10">
            <div className="flex items-center gap-2 mb-1">
              <img src={logo} alt="Avyam Edu" className="h-20 w-20 object-contain" />
            </div>

            <div className="w-full h-64 bg-transparent rounded-3xl flex items-center justify-center overflow-hidden">
              <img
                src={loginIllustration}
                alt="Avyam Edu"
                className="w-full h-full object-contain"
              />
            </div>

            <div className="text-center mt-1">
              <h2 className="text-headline-lg font-semibold text-on-surface">{t('auth.securePasswordReset')}</h2>
              <p className="text-body-md text-on-surface-variant mt-2">{t('auth.restoreAccessHint')}</p>
            </div>
          </div>
          <div className="absolute -bottom-24 -right-24 w-64 h-64 bg-primary/5 rounded-full blur-3xl" />
        </div>

        {/* Form Section */}
        <div className="p-container-padding-mobile md:p-stack-lg lg:p-16 flex flex-col justify-center text-left">
          <div className="lg:hidden flex items-center gap-2 mb-stack-lg">
            <img src={logo} alt="Avyam Edu" className="h-12 w-12 object-contain" />
          </div>

          <div className="mb-stack-lg">
            <h1 className="text-headline-lg font-semibold text-on-surface">{t('auth.resetPasswordTitle')}</h1>
            <p className="text-body-md text-on-surface-variant">{t('auth.resetPasswordSubtitle')}</p>
          </div>

          {!token ? (
            <div className="p-4 bg-error-container rounded-2xl border border-error-variant/20 text-center w-full">
              <Icon name="lock_reset" className="text-4xl text-error" />
              <p className="text-xs text-error font-bold mt-2">{t('auth.missingResetToken')}</p>
              <p className="text-[11px] text-outline font-medium mt-1">{t('auth.requestNewResetLink')}</p>
              <button
                onClick={() => navigate('/forgot-password')}
                className="mt-4 px-5 py-2.5 bg-primary text-on-primary rounded-xl font-bold text-xs shadow-xs border-none cursor-pointer"
              >
                {t('auth.goToForgotPassword')}
              </button>
            </div>
          ) : (
            <form className="space-y-stack-md w-full" onSubmit={handleSubmit}>
              <div className="space-y-base">
                <label className="text-label-md text-on-surface-variant ml-1" htmlFor="newPassword">
                  {t('settingsPage.newPassword')} <span className="text-error">*</span>
                </label>
                <div className="relative group">
                  <Icon name="lock" className="absolute left-4 top-1/2 -translate-y-1/2 text-outline group-focus-within:text-primary transition-colors" />
                  <input
                    id="newPassword"
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full pl-12 pr-12 py-4 bg-transparent border border-outline-variant rounded-xl text-body-md focus:ring-2 focus:ring-primary focus:border-transparent outline-none transition-all placeholder:text-outline/50 font-semibold"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface transition-colors"
                  >
                    <Icon name={showPassword ? 'visibility_off' : 'visibility'} />
                  </button>
                </div>
              </div>

              <div className="space-y-base">
                <label className="text-label-md text-on-surface-variant ml-1" htmlFor="confirmPassword">
                  {t('settingsPage.confirmPassword')} <span className="text-error">*</span>
                </label>
                <div className="relative group">
                  <Icon name="lock" className="absolute left-4 top-1/2 -translate-y-1/2 text-outline group-focus-within:text-primary transition-colors" />
                  <input
                    id="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    className="w-full pl-12 pr-12 py-4 bg-transparent border border-outline-variant rounded-xl text-body-md focus:ring-2 focus:ring-primary focus:border-transparent outline-none transition-all placeholder:text-outline/50 font-semibold"
                  />
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 p-3 bg-error-container rounded-xl">
                  <Icon name="error" className="text-error text-sm" />
                  <span className="text-label-md text-error font-semibold">{error}</span>
                </div>
              )}

              {success && (
                <div className="flex items-center gap-2 p-3 bg-green-50 rounded-xl border border-green-200">
                  <Icon name="check_circle" className="text-green-700 text-sm" />
                  <span className="text-label-md text-green-700 font-bold">{success}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-primary text-on-primary py-4 rounded-xl text-title-lg font-bold shadow-lg hover:bg-primary-container active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {loading ? (
                  <Icon name="progress_activity" className="animate-spin" />
                ) : (
                  <>
                    <span>{t('auth.resetPasswordTitle')}</span>
                    <Icon name="check" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
