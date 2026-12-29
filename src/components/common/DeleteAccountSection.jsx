import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import api from '../../api/axios'
import Icon from './Icon'

export default function DeleteAccountSection() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState(null)
  const [password, setPassword] = useState('')
  const [orgName, setOrgName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const openDialog = async () => {
    setOpen(true)
    setError('')
    setPassword('')
    setOrgName('')
    setInfo(null)
    try {
      const { data } = await api.get('/auth/me/deletion-info')
      setInfo(data)
    } catch (err) {
      setError(err.response?.data?.detail || t('deleteAccount.loadFailed'))
    }
  }

  const finishAndLeave = () => {
    try {
      const me = JSON.parse(localStorage.getItem('user') || '{}')
      const saved = JSON.parse(localStorage.getItem('educore_saved_accounts') || '[]')
      localStorage.setItem('educore_saved_accounts', JSON.stringify(saved.filter((a) => a.user_id !== me.id)))
    } catch { /* ignore */ }
    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('user')
    window.location.href = '/login'
  }

  const handleDelete = async () => {
    setError('')
    if (!password) {
      setError(t('deleteAccount.enterPasswordToConfirm'))
      return
    }
    setLoading(true)
    try {
      await api.delete('/auth/me', { data: { password, confirm_org_name: orgName } })
      finishAndLeave()
    } catch (err) {
      setError(err.response?.data?.detail || t('deleteAccount.deleteFailed'))
      setLoading(false)
    }
  }

  const isOrg = info?.scope === 'organization'

  return (
    <>
      <div
        onClick={openDialog}
        className="flex items-center justify-between p-4 bg-red-50/50 border border-red-100 rounded-2xl hover:bg-red-50 transition-colors cursor-pointer group"
      >
        <div className="flex items-center gap-3">
          <Icon name="delete_forever" className="text-error text-xl" />
          <div className="text-left">
            <h4 className="text-xs font-bold text-error">{t('deleteAccount.title')}</h4>
            <p className="text-[10px] text-red-400 font-semibold mt-0.5">{t('deleteAccount.subtitle')}</p>
          </div>
        </div>
        <Icon name="chevron_right" className="text-red-300 group-hover:translate-x-0.5 transition-transform text-lg" />
      </div>

      {open && (
        <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4" onClick={() => !loading && setOpen(false)}>
          <div className="w-full max-w-md bg-surface-container-lowest rounded-[24px] p-6 shadow-xl space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <Icon name="warning" className="text-error text-2xl" />
              <h3 className="text-base font-black text-on-surface">{t('deleteAccount.confirmHeading')}</h3>
            </div>

            {isOrg ? (
              <p className="text-xs text-on-surface-variant font-semibold leading-relaxed">
                {t('deleteAccount.orgWarning', { orgName: info.org_name })}
              </p>
            ) : (
              <p className="text-xs text-on-surface-variant font-semibold leading-relaxed">
                {t('deleteAccount.userWarning')}
              </p>
            )}

            {isOrg && (
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-on-surface-variant">{t('deleteAccount.typeOrgName')}</label>
                <input
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder={info.org_name}
                  className="w-full px-3 py-3 border border-outline-variant rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            )}

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-on-surface-variant">{t('deleteAccount.enterYourPassword')}</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-3 border border-outline-variant rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            {error && (
              <div className="flex items-center gap-2 p-3 bg-error-container rounded-xl">
                <Icon name="error" className="text-error text-sm" />
                <span className="text-xs font-semibold text-error">{error}</span>
              </div>
            )}

            <div className="flex gap-3 pt-1">
              <button
                onClick={() => setOpen(false)}
                disabled={loading}
                className="flex-1 py-3 rounded-xl border border-outline-variant text-xs font-bold text-on-surface hover:bg-surface-container-low disabled:opacity-60"
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={handleDelete}
                disabled={loading || !info}
                className="flex-1 py-3 rounded-xl bg-error text-white text-xs font-bold hover:opacity-90 disabled:opacity-60"
              >
                {loading ? t('deleteAccount.deleting') : isOrg ? t('deleteAccount.deleteOrganization') : t('deleteAccount.deleteMyAccount')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
