import { ArrowRight, ChevronDown, Server, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { NoticeCloseButton } from '@/components/ui/notice-close-button'
import { useTranslate } from '@/i18n/use-translate'

const HEADING_ID = 'fleet-runs-on-intro-heading'
// A made-up host, so the picture never shows a real machine's name.
const PICTURE_HOST = 'build-01'

/** The bot's Fleet group as Bots settings shows it; a click goes there, as it looks usable. */
function SettingsPicture({ onClick }: { onClick: () => void }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      aria-hidden="true"
      onClick={onClick}
      className="cursor-pointer overflow-hidden rounded-t-xl border-b border-(--notice-border) bg-[color-mix(in_srgb,var(--unread)_18%,var(--notice-surface))] px-6 pt-5"
    >
      <div className="rounded-t-[10px] border border-b-0 border-(--notice-border) bg-(--notice-surface) px-3.5 pt-2.5 pb-2 shadow-floating">
        <div className="pb-2 text-xs font-medium text-muted-foreground">
          {t('bots.settingsView.runsOn.group', 'Fleet')}
        </div>
        <div className="flex min-h-9 items-center gap-2.5 border-t border-(--notice-border) text-xs">
          <Server className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">
            {t('bots.settingsView.runsOn.title', 'Runs on')}
          </span>
          <span className="flex items-center gap-1 rounded-md border border-(--notice-border) px-2 py-0.5 font-medium">
            <Server className="size-3 shrink-0 text-muted-foreground" />
            {PICTURE_HOST}
            <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
          </span>
        </div>
        <div className="pl-6 text-[11px] text-muted-foreground">
          {t('fleet.runsOnIntro.choices', 'Or any host, servers or a pool')}
        </div>
      </div>
    </div>
  )
}

/** Tells who has a fleet that a bot's runs can go to one of its hosts. */
export function FleetRunsOnIntroCard({
  onOpenSettings,
  onDismiss
}: {
  onOpenSettings: () => void
  onDismiss: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      data-paints-over-native-views=""
      className="animate-in fade-in-0 motion-safe:slide-in-from-bottom-3"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onDismiss()
        }
      }}
    >
      <Card
        size="notice"
        role="complementary"
        aria-labelledby={HEADING_ID}
        className="relative overflow-visible"
      >
        <NoticeCloseButton
          label={t('featureTips.chatUiHere.dismiss', 'Dismiss')}
          onClick={onDismiss}
        />
        <SettingsPicture onClick={onOpenSettings} />
        <div className="px-[18px] pt-4 pb-4">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-unread">
            <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
            {t('fleet.runsOnIntro.eyebrow', 'New in Fleet')}
          </div>
          <h2 id={HEADING_ID} className="text-[16px] leading-snug font-semibold tracking-[-0.02em]">
            {t('fleet.runsOnIntro.title', 'Bots can work on a chosen host')}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-(--notice-description)">
            {t(
              'fleet.runsOnIntro.body',
              'Pick a host, servers or a pool for each bot, and runs that lose their worker are placed again.'
            )}
          </p>
          <div className="mt-4 flex justify-end">
            <Button size="sm-notice" onClick={onOpenSettings}>
              {t('bots.workIntro.openSettings', 'Open settings')}
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
