import { useTranslation } from 'react-i18next'
import Icon from './Icon'

export default function EmptyState({ icon = 'inbox', title, description = '', action }) {
  const { t } = useTranslation()
  const resolvedTitle = title || t('common.nothingHere')

  return (
    <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
      <div className="w-16 h-16 bg-surface-container rounded-full flex items-center justify-center">
        <Icon name={icon} className="text-outline text-3xl" />
      </div>
      <p className="text-title-lg font-semibold text-on-surface">{resolvedTitle}</p>
      {description && <p className="text-label-md text-on-surface-variant max-w-xs">{description}</p>}
      {action}
    </div>
  )
}
