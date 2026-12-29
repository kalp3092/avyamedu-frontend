import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../context/AuthContext'
import Icon from '../common/Icon'

const NAV_ITEMS = [
  { id: 'my-academic-profile', icon: 'account_box', labelKey: 'settingsPage.myProfile', teacherOnly: true },
  { id: 'complaints', icon: 'report_problem', labelKey: 'settingsPage.teacherRemarksComplaints', studentOnly: true },
  { id: 'profile-details', icon: 'account_circle', labelKey: 'settingsPage.accountCredentials' },
  { id: 'preferences', icon: 'notifications_active', labelKey: 'settingsPage.notificationPreferences' },
  { id: 'language', icon: 'language', labelKey: 'settingsPage.language' },
  { id: 'switch-profile', icon: 'switch_account', labelKey: 'settingsPage.switchAccount', teacherOnly: true },
  { id: 'manage-students', icon: 'group_add', labelKey: 'nav.manageStudents', teacherOnly: true, path: '/teacher/manage-students' },
  { id: 'support', icon: 'help_center', labelKey: 'settingsPage.helpSupport' },
  { id: 'privacy-policy', icon: 'shield', labelKey: 'settingsPage.privacyPolicy', externalUrl: 'https://avyamlabs.com/privacy-policy/' },
]

export default function AccountSidebar({ active, onSelect }) {
  const { user, logout, linkedProfiles = [] } = useAuth()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const settingsPath = `/${user?.role || 'student'}/settings`

  const items = NAV_ITEMS.filter((item) => {
    if (item.id === 'switch-profile') {
      return user?.role === 'teacher' || linkedProfiles.length > 0
    }
    return (!item.teacherOnly || user?.role === 'teacher') &&
      (!item.studentOnly || user?.role === 'student')
  })

  const handleSelect = (item) => {
    if (item.externalUrl) {
      window.open(item.externalUrl, '_blank', 'noopener,noreferrer')
      return
    }
    if (item.path) {
      navigate(item.path)
    } else if (onSelect) {
      onSelect(item.id)
    } else {
      navigate(settingsPath, { state: { initialView: item.id } })
    }
  }

  const handleLogout = () => {
    if (!window.confirm(t('settingsPage.confirmSignOut'))) return
    const nextUser = logout()
    navigate(nextUser ? `/${nextUser.role}/dashboard` : '/login', { replace: true })
  }

  return (
    <nav className="hidden md:flex md:flex-col md:w-56 md:shrink-0 gap-1 sticky top-4 self-start">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => handleSelect(item)}
          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold text-left transition-colors cursor-pointer border-none ${
            active === item.id
              ? 'bg-primary-container/15 text-primary'
              : 'bg-transparent text-on-surface-variant hover:bg-surface-container-low'
          }`}
        >
          <Icon name={item.icon} className="text-[18px]" />
          <span>{t(item.labelKey)}</span>
        </button>
      ))}

      <div className="my-2 border-t border-outline-variant/20" />

      <button
        type="button"
        onClick={handleLogout}
        className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold text-left bg-transparent text-error hover:bg-error/10 transition-colors cursor-pointer border-none"
      >
        <Icon name="logout" className="text-[18px]" />
        <span>{t('settingsPage.logoutAccount')}</span>
      </button>
    </nav>
  )
}
