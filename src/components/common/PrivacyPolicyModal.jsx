import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from './Icon'

export const PRIVACY_POLICY_URL = 'https://avyamlabs.com/privacy-policy/'

function H({ children }) {
  return <h3 className="text-sm font-black text-on-surface mt-5 mb-1.5">{children}</h3>
}
function P({ children }) {
  return <p className="text-xs leading-relaxed text-on-surface-variant font-medium mb-2">{children}</p>
}
function UL({ items }) {
  return (
    <ul className="list-disc pl-5 space-y-1 mb-2">
      {items.map((item) => (
        <li key={item} className="text-xs leading-relaxed text-on-surface-variant font-medium">{item}</li>
      ))}
    </ul>
  )
}

export default function PrivacyPolicyModal({ open, onClose }) {
  const { t } = useTranslation()

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const dataRows = [
    [t('privacyPolicy.rowStudentsWho'), t('privacyPolicy.rowStudentsWhat')],
    [t('privacyPolicy.rowParentsWho'), t('privacyPolicy.rowParentsWhat')],
    [t('privacyPolicy.rowTeachersWho'), t('privacyPolicy.rowTeachersWhat')],
    [t('privacyPolicy.rowTechnicalWho'), t('privacyPolicy.rowTechnicalWhat')],
  ]

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('settingsPage.privacyPolicy')}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-surface-container-lowest rounded-[24px] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3 border-b border-outline-variant/20">
          <div>
            <h2 className="text-base font-black text-on-surface">{t('settingsPage.privacyPolicy')}</h2>
            <p className="text-[11px] font-semibold text-outline">{t('privacyPolicy.subtitle')}</p>
          </div>
          <button type="button" onClick={onClose} className="text-outline hover:text-on-surface" aria-label={t('common.close')}>
            <Icon name="close" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-4">
          <P>{t('privacyPolicy.intro')}</P>

          <H>{t('privacyPolicy.s1Title')}</H>
          <P>{t('privacyPolicy.s1Body')}</P>

          <H>{t('privacyPolicy.s2Title')}</H>
          <div className="rounded-xl border border-outline-variant/30 overflow-hidden mb-2">
            {dataRows.map(([who, what]) => (
              <div key={who} className="grid grid-cols-3 gap-3 px-3 py-2 border-b last:border-b-0 border-outline-variant/20 text-xs">
                <span className="font-bold text-on-surface">{who}</span>
                <span className="col-span-2 text-on-surface-variant font-medium leading-relaxed">{what}</span>
              </div>
            ))}
          </div>
          <P>{t('privacyPolicy.s2Footer')}</P>

          <H>{t('privacyPolicy.s3Title')}</H>
          <UL
            items={[
              t('privacyPolicy.s3Item1'),
              t('privacyPolicy.s3Item2'),
              t('privacyPolicy.s3Item3'),
              t('privacyPolicy.s3Item4'),
              t('privacyPolicy.s3Item5'),
            ]}
          />
          <P>{t('privacyPolicy.s3Footer')}</P>

          <H>{t('privacyPolicy.s4Title')}</H>
          <UL
            items={[
              t('privacyPolicy.s4Item1'),
              t('privacyPolicy.s4Item2'),
              t('privacyPolicy.s4Item3'),
              t('privacyPolicy.s4Item4'),
              t('privacyPolicy.s4Item5'),
            ]}
          />

          <H>{t('privacyPolicy.s5Title')}</H>
          <P>{t('privacyPolicy.s5Body')}</P>

          <H>{t('privacyPolicy.s6Title')}</H>
          <P>{t('privacyPolicy.s6Intro')}</P>
          <UL
            items={[
              t('privacyPolicy.s6Item1'),
              t('privacyPolicy.s6Item2'),
              t('privacyPolicy.s6Item3'),
            ]}
          />
          <P>{t('privacyPolicy.s6Footer')}</P>

          <H>{t('privacyPolicy.s7Title')}</H>
          <P>{t('privacyPolicy.s7Body')}</P>

          <H>{t('privacyPolicy.s8Title')}</H>
          <P>{t('privacyPolicy.s8Body')}</P>

          <H>{t('privacyPolicy.s9Title')}</H>
          <P>{t('privacyPolicy.s9Intro')}</P>
          <UL
            items={[
              t('privacyPolicy.s9Item1'),
              t('privacyPolicy.s9Item2'),
            ]}
          />
          <P>{t('privacyPolicy.s9Footer')}</P>

          <H>{t('privacyPolicy.s10Title')}</H>
          <P>
            {t('privacyPolicy.s10Name')}<br />
            {t('privacyPolicy.s10Email')}<br />
            {t('privacyPolicy.s10Address')}<br />
            {t('privacyPolicy.s10Resolution')}
          </P>

          <H>{t('privacyPolicy.s11Title')}</H>
          <P>{t('privacyPolicy.s11Body')}</P>

          <H>{t('privacyPolicy.s12Title')}</H>
          <P>
            {t('privacyPolicy.s12Org')}<br />
            {t('privacyPolicy.s12Email')}<br />
            {t('privacyPolicy.s12Address')}
          </P>
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-3 border-t border-outline-variant/20">
          <a
            href={PRIVACY_POLICY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-bold text-primary hover:underline"
          >
            {t('privacyPolicy.openFullPage')}
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-primary text-white text-xs font-bold hover:opacity-90"
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  )
}
