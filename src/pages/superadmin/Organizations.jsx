import { useState, useEffect, useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import DashboardLayout from '../../components/layout/DashboardLayout'
import api from '../../api/axios'
import Icon from '../../components/common/Icon'
import { formatLocalizedDate } from '../../utils/dateFormat'

const STATUS_STYLE = {
  pending_verification: 'bg-amber-50 text-amber-700',
  under_review: 'bg-amber-50 text-amber-700',
  active: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-red-50 text-red-700',
  suspended: 'bg-slate-100 text-slate-600',
}

function Stat({ label, value, icon, tone }) {
  return (
    <div className="flex items-center gap-3 p-4 bg-surface-container-low rounded-2xl">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${tone}`}>
        <Icon name={icon} className="text-xl" />
      </div>
      <div>
        <p className="text-2xl font-black text-on-surface leading-none">{value ?? 0}</p>
        <p className="text-[11px] font-bold text-on-surface-variant mt-1">{label}</p>
      </div>
    </div>
  )
}

function Row({ label, children }) {
  return (
    <div className="grid grid-cols-3 gap-3 py-2 border-b border-outline-variant/15 text-xs">
      <span className="font-bold text-on-surface-variant">{label}</span>
      <span className="col-span-2 font-semibold text-on-surface break-words">{children || '—'}</span>
    </div>
  )
}

export default function Organizations() {
  const { t, i18n } = useTranslation()
  const tRef = useRef(t)
  tRef.current = t
  const lang = i18n?.language || 'en'
  const fmt = (d) => (d ? formatLocalizedDate(d, lang, { dateStyle: 'medium' }) : '—')

  const STATUS_LABEL = {
    pending_verification: t('common.statusPending'),
    under_review: t('common.statusPending'),
    active: t('common.statusApproved'),
    rejected: t('applications.declined'),
    suspended: t('applications.suspended'),
  }

  const [orgs, setOrgs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [showAdd, setShowAdd] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [form, setForm] = useState({
    name: '',
    plan: 'standard',
    owner_name: '',
    admin_email: '',
    contact_phone: '',
    admin_password: '',
    city: '',
    state: '',
    website_url: '',
  })

  const genPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%'
    let out = ''
    const arr = new Uint32Array(12)
    crypto.getRandomValues(arr)
    for (let i = 0; i < arr.length; i++) out += chars[arr[i] % chars.length]
    setForm((f) => ({ ...f, admin_password: out }))
    setShowPass(true)
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get('/superadmin/organizations')
      setOrgs(data.organizations || [])
    } catch (err) {
      setError(err.response?.data?.error || tRef.current('organizations.loadFailed'))
    } finally {
      setLoading(false)
    }
  }, [])

  const handleCreate = async (e) => {
    e.preventDefault()
    setCreateError('')
    if (form.name.trim().length < 2) return setCreateError(t('organizations.nameMinLength'))
    if (!form.admin_email.trim()) return setCreateError(t('organizations.adminEmailRequired'))
    if (form.admin_password.length < 8) return setCreateError(t('settingsPage.passwordMinLength'))
    setCreating(true)
    try {
      await api.post('/superadmin/organizations', form)
      setShowAdd(false)
      setForm({ name: '', plan: 'standard', owner_name: '', admin_email: '', contact_phone: '', admin_password: '', city: '', state: '', website_url: '' })
      await load()
    } catch (err) {
      setCreateError(err.response?.data?.detail || err.response?.data?.error || t('organizations.createFailed'))
    } finally {
      setCreating(false)
    }
  }

  useEffect(() => { load() }, [load])

  const open = async (org) => {
    setSelected(org)
    setDetail(null)
    setDetailLoading(true)
    try {
      const { data } = await api.get(`/superadmin/organizations/${org.id}`)
      setDetail(data)
    } catch {
      setDetail(null)
    } finally {
      setDetailLoading(false)
    }
  }

  const q = search.trim().toLowerCase()
  const visible = orgs.filter((o) =>
    !q || [o.name, o.owner_name, o.contact_email, o.admin_email, o.city, o.state].some((v) => String(v || '').toLowerCase().includes(q))
  )
  const org = detail?.organization || selected
  const stats = detail?.stats

  return (
    <DashboardLayout>
      <div className="space-y-stack-lg">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-headline-lg font-semibold text-on-surface">{t('nav.organizations')}</h1>
            <p className="text-body-md text-on-surface-variant">{t('organizations.subtitle')}</p>
          </div>
          <button
            onClick={() => { setCreateError(''); setShowAdd(true) }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-on-primary rounded-xl text-xs font-bold shadow-sm hover:opacity-95 transition-all cursor-pointer border-none shrink-0"
          >
            <Icon name="add_business" className="text-base" />
            <span>{t('organizations.addOrg')}</span>
          </button>
        </div>

        <div className="relative w-full md:w-80">
          <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-outline text-lg" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('organizations.searchPlaceholder')}
            className="w-full pl-10 pr-3 py-2.5 bg-surface-container-lowest border border-outline-variant/40 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        {error && <div className="p-3 bg-error-container text-error text-xs font-semibold rounded-xl">{error}</div>}

        {loading ? (
          <div className="flex justify-center py-16"><Icon name="progress_activity" className="animate-spin text-primary text-3xl" /></div>
        ) : visible.length === 0 ? (
          <div className="p-10 text-center bg-surface-container-lowest rounded-[24px] border border-outline-variant/35 text-xs font-semibold text-on-surface-variant">
            {t('organizations.noneFound')}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {visible.map((o) => (
              <button
                key={o.id}
                onClick={() => open(o)}
                className="text-left p-4 bg-surface-container-lowest rounded-2xl border border-outline-variant/35 hover:border-primary/40 hover:shadow-sm transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-on-surface truncate">{o.name}</h3>
                    <p className="text-[11px] font-semibold text-on-surface-variant truncate">{o.contact_email || o.admin_email || '—'}</p>
                  </div>
                  <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-black ${STATUS_STYLE[o.status] || 'bg-slate-100 text-slate-600'}`}>
                    {STATUS_LABEL[o.status] || o.status}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 mt-3 text-center">
                  {[
                    [t('statistics.students'), o.students_count, 'text-emerald-600'],
                    [t('newAnnouncement.teachers'), o.teachers_count, 'text-blue-600'],
                    [t('organizations.classes'), o.classes_count, 'text-amber-600'],
                    [t('nav.admins'), o.admins_count, 'text-primary'],
                  ].map(([label, n, tone]) => (
                    <div key={label}>
                      <p className={`text-lg font-black ${tone}`}>{n ?? 0}</p>
                      <p className="text-[9.5px] font-bold text-on-surface-variant">{label}</p>
                    </div>
                  ))}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4" onClick={() => !creating && setShowAdd(false)}>
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface-container-lowest rounded-[24px] p-6 shadow-xl space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-on-surface">{t('organizations.addOrg')}</h2>
                <p className="text-[11px] font-semibold text-on-surface-variant">{t('organizations.addOrgSubtitle')}</p>
              </div>
              <button onClick={() => !creating && setShowAdd(false)} className="text-outline hover:text-on-surface"><Icon name="close" /></button>
            </div>

            {createError && <div className="p-3 bg-error-container text-error text-xs font-semibold rounded-xl">{createError}</div>}

            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">{t('organizations.orgNameLabel')} *</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={t('organizations.orgNamePlaceholder')}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">{t('organizations.adminEmail')} *</label>
                  <input
                    type="email"
                    required
                    value={form.admin_email}
                    onChange={(e) => setForm({ ...form, admin_email: e.target.value })}
                    placeholder="admin@school.com"
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">{t('organizations.ownerAdminName')}</label>
                  <input
                    value={form.owner_name}
                    onChange={(e) => setForm({ ...form, owner_name: e.target.value })}
                    placeholder={t('organizations.fullNamePlaceholder')}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">{t('adminManagement.phone')}</label>
                  <input
                    value={form.contact_phone}
                    onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                    placeholder={t('organizations.phonePlaceholder')}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">{t('organizations.plan')}</label>
                  <select
                    value={form.plan}
                    onChange={(e) => setForm({ ...form, plan: e.target.value })}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option value="standard">{t('organizations.planStandard')}</option>
                    <option value="free">{t('organizations.planFree')}</option>
                    <option value="enterprise">{t('organizations.planEnterprise')}</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-on-surface-variant">{t('organizations.adminPasswordMin8')} *</label>
                    <button type="button" onClick={genPassword} className="text-[11px] font-bold text-primary hover:underline">{t('organizations.generateStrongPassword')}</button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={form.admin_password}
                      onChange={(e) => setForm({ ...form, admin_password: e.target.value })}
                      placeholder={t('organizations.initialAdminPasswordPlaceholder')}
                      className="w-full pl-3 pr-10 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary"
                    />
                    <button type="button" onClick={() => setShowPass((s) => !s)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface">
                      <Icon name={showPass ? 'visibility_off' : 'visibility'} className="text-base" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">{t('organizations.city')}</label>
                  <input
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder={t('organizations.city')}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">{t('organizations.state')}</label>
                  <input
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    placeholder={t('organizations.state')}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-on-surface-variant mb-1">{t('organizations.websiteUrl')}</label>
                  <input
                    value={form.website_url}
                    onChange={(e) => setForm({ ...form, website_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/40 rounded-xl text-xs outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-on-surface-variant bg-surface-container-low hover:bg-surface-container cursor-pointer border-none"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-on-primary bg-primary shadow-sm hover:opacity-95 disabled:opacity-60 cursor-pointer border-none"
                >
                  {creating ? t('organizations.creating') : t('organizations.createOrg')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4" onClick={() => setSelected(null)}>
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-surface-container-lowest rounded-[24px] p-6 shadow-xl space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-on-surface">{org.name}</h2>
                <span className={`inline-block mt-1 px-2.5 py-1 rounded-full text-[10px] font-black ${STATUS_STYLE[org.status] || ''}`}>
                  {STATUS_LABEL[org.status] || org.status}
                </span>
              </div>
              <button onClick={() => setSelected(null)} className="text-outline hover:text-on-surface"><Icon name="close" /></button>
            </div>

            {detailLoading ? (
              <div className="flex justify-center py-8"><Icon name="progress_activity" className="animate-spin text-primary text-2xl" /></div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Stat label={t('statistics.students')} value={stats?.students} icon="school" tone="bg-emerald-50 text-emerald-600" />
                  <Stat label={t('newAnnouncement.teachers')} value={stats?.teachers} icon="badge" tone="bg-blue-50 text-blue-600" />
                  <Stat label={t('organizations.classes')} value={stats?.classes} icon="class" tone="bg-amber-50 text-amber-600" />
                  <Stat label={t('nav.admins')} value={stats?.admins} icon="shield" tone="bg-primary/10 text-primary" />
                </div>

                <div>
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-on-surface-variant mb-1">{t('organizations.orgDetails')}</h4>
                  <Row label={t('applications.owner')}>{org.owner_name}</Row>
                  <Row label={t('userManagement.email')}>{org.contact_email}</Row>
                  <Row label={t('adminManagement.phone')}>{org.owner_phone || org.contact_phone}</Row>
                  <Row label={t('applications.website')}>
                    {org.website_url ? <a href={org.website_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{org.website_url}</a> : null}
                  </Row>
                  <Row label={t('applications.address')}>{org.address}</Row>
                  <Row label={t('applications.cityState')}>{[org.city, org.state].filter(Boolean).join(', ')}</Row>
                  <Row label={t('organizations.plan')}>{org.plan}</Row>
                  <Row label={t('organizations.created')}>{fmt(org.created_at)}</Row>
                  <Row label={t('applications.reference')}>{org.id?.slice(-8).toUpperCase()}</Row>
                  {org.status === 'rejected' && <Row label={t('applications.declineReason')}>{org.rejection_reason}</Row>}
                </div>

                <div>
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-on-surface-variant mb-1">{t('organizations.administrators')}</h4>
                  {(detail?.admins || []).length === 0 ? (
                    <p className="text-xs text-on-surface-variant font-semibold">{t('organizations.noAdmins')}</p>
                  ) : (
                    <ul className="space-y-2 list-none p-0 m-0">
                      {detail.admins.map((a) => (
                        <li key={a.id} className="flex items-center justify-between gap-3 p-3 bg-surface-container-low rounded-xl">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-on-surface truncate">{a.full_name}</p>
                            <p className="text-[11px] text-on-surface-variant font-semibold truncate">{a.email}{a.phone ? ` • ${a.phone}` : ''}</p>
                          </div>
                          {!a.is_active && <span className="text-[10px] font-black text-error">{t('organizations.inactive')}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </DashboardLayout>
  )
}
