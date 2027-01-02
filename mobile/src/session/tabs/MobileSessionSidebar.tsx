import type { MobileSessionGroups } from '../mobile-session-groups'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type HostInstance,
  type NativeScrollEvent,
  type NativeSyntheticEvent
} from 'react-native'
import Animated, { useAnimatedRef, useSharedValue } from 'react-native-reanimated'
import { moveMobileSessionTab } from './mobile-session-tab-move'
import type { DragReorderMove } from '../../components/reorder/drag-reorder-positions'
import { MotionView } from '../../components/motion/css-transition'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Plus } from 'lucide-react-native'
import { glassSurface } from '../../components/glass/glass-surface'
import { pressFeedbackStyle } from '../../components/controls/press-feedback'
import { DIM_FADE } from '../../components/motion/dim-fade'
import { StatusDot } from '../../components/feedback/StatusDot'
import { TransientToast, useTransientToast } from '../../components/feedback/TransientToast'
import { MobileNextNeedsYouButton } from '../../needs-you/MobileNextNeedsYouButton'
import { usePhoneNeedsYouCount } from '../../needs-you/use-open-next-needs-you'
import { useNow } from '../../hooks/use-now'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import { feedback, radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { mobileNativeChatHoldsUnsent } from '../native-chat/composer/drafts/mobile-native-chat-unsent'
import type { MobileSessionTabSummary } from './mobile-session-tab-rows'
import { MobileSessionOtherWorkspaces } from './MobileSessionOtherWorkspaces'
import {
  MobileSessionSidebarPlaces,
  type MobileSessionSidebarPlacesController
} from './MobileSessionSidebarPlaces'
import { MobileSessionSidebarTabs } from './MobileSessionSidebarTabs'
import { MobileSessionSidebarStatusClient } from './MobileSessionSidebarResurrection'
import {
  useTabSummaries,
  type MobileSessionTabSummaryChannel
} from './use-mobile-session-tab-summaries'
import { keepReturnedFile } from './pending-session-selection'
import { SidebarFade } from './MobileSessionSidebarFade'
import {
  useMobileSessionKeepRunningOnClose,
  useMobileSessionTabStopConfirm,
  type MobileSessionTabStop
} from './MobileSessionTabStopConfirm'
import {
  computeSidebarRevealScrollY,
  isSidebarHeaderScrolled
} from './mobile-session-sidebar-scroll'
import type { MobileSessionSidebar as SidebarState } from './use-mobile-session-sidebar'

const PILL_HEIGHT = 48

export type MobileSessionSidebarController = Pick<
  MobileSessionGroups,
  | 'route'
  | 'connection'
  | 'workspace'
  | 'tabState'
  | 'selection'
  | 'tabSwitching'
  | 'closeActions'
  | 'presentation'
  | 'panelRoutes'
> &
  MobileSessionSidebarPlacesController

/** The sidebar's contents: the workspace, its places, its tabs (in tab bar order), other workspaces. */
export function MobileSessionSidebar({
  controller,
  sidebar,
  summaries,
  place,
  connectionIssue
}: {
  controller: MobileSessionSidebarController
  sidebar: SidebarState
  /** The top bar's tab summaries, read here rather than built twice. */
  summaries: MobileSessionTabSummaryChannel
  /** The branch or project, or what's wrong with the connection. */
  place: string
  connectionIssue: boolean
}) {
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const insets = useSafeAreaInsets()
  const tabs = useTabSummaries(summaries)
  // The sidebar's one clock: the other workspaces' times read it.
  const now = useNow(60_000)
  const { hostId, worktreeId } = controller.route
  const { worktreeName } = controller.workspace
  const { client, connState, presentedConnState } = controller.connection
  const { activeSessionTabId } = controller.tabState
  const { switchSessionTab } = controller.tabSwitching
  const { askAboutUnsavedNote, handleCloseSessionTab } = controller.closeActions
  const { handleOpenNewTab, createTabBusy } = controller.panelRoutes
  const { statusDot } = controller.presentation
  // The session's own toast sits under this pane, so the pane raises its own.
  const nextToast = useTransientToast()
  const needsYouCount = usePhoneNeedsYouCount(sidebar.open, now)
  const stopConfirm = useMobileSessionTabStopConfirm(
    handleCloseSessionTab,
    tabs,
    activeSessionTabId
  )
  const pick = (tab: MobileSessionTabSummary['tab']) => {
    const pending = controller.selection.pendingSelectionRef.current
    // A new tab still opening covers the current one, which then has to come back.
    if (tab.id !== activeSessionTabId || controller.presentation.pendingTabCovers) {
      switchSessionTab(tab, { wakeWslDistro: true })
    } else if (
      (tab.type === 'terminal' || tab.type === 'agent-session') &&
      pending?.kind === 'tab' &&
      pending.tabId === tab.id &&
      pending.fallbackTabId
    ) {
      switchSessionTab(tab, { wakeWslDistro: true })
    } else {
      keepReturnedFile(controller.selection.pendingSelectionRef, tab.id)
    }
    if (!sidebar.docked) {
      sidebar.close()
    }
  }
  // Stable for the memoized tab list; each call runs this render's handlers.
  const handlers = {
    pick,
    ask: stopConfirm.ask,
    askNote: askAboutUnsavedNote
  }
  const latest = useRef(handlers)
  useEffect(() => {
    latest.current = handlers
  })
  const onPick = useCallback((tab: MobileSessionTabSummary['tab']) => latest.current.pick(tab), [])
  const askNote = useCallback<typeof askAboutUnsavedNote>((tab) => latest.current.askNote(tab), [])
  const keepsRunningOnClose = useMobileSessionKeepRunningOnClose(client, tabs)
  const holdsUnsent = useCallback(
    (tab: MobileSessionTabSummary['tab']) =>
      mobileNativeChatHoldsUnsent({ hostId, worktreeId }, tab.id),
    [hostId, worktreeId]
  )
  const onStopTabs = useCallback((stop: MobileSessionTabStop) => latest.current.ask(stop), [])
  const createDisabled = createTabBusy || presentedConnState !== 'connected'
  const pillBottom = insets.bottom + spacing.md
  const reduceMotion = useReduceMotion()
  // Opening on a long list shows the current tab: scrolled to a third of the way down, once.
  const scrollRef = useAnimatedRef<Animated.ScrollView>()
  const scrollOffsetY = useSharedValue(0)
  const scrollContentHeight = useSharedValue(0)
  const [dragging, setDragging] = useState(false)
  const drag = useMemo(
    () => ({ scrollRef, scrollOffsetY, scrollContentHeight, onDragActiveChange: setDragging }),
    [scrollRef, scrollOffsetY, scrollContentHeight]
  )
  const onMoveTab = useCallback(
    async (move: DragReorderMove) =>
      client ? moveMobileSessionTab(client, worktreeId, move).catch(() => false) : false,
    [client, worktreeId]
  )
  const contentRef = useRef<HostInstance>(null)
  const scrolledRef = useRef(false)
  const [scrolled, setScrolled] = useState(false)
  const syncScrolled = useCallback((offsetY: number) => {
    const next = isSidebarHeaderScrolled(offsetY)
    if (next !== scrolledRef.current) {
      scrolledRef.current = next
      setScrolled(next)
    }
  }, [])
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollOffsetY.value = event.nativeEvent.contentOffset.y
      syncScrolled(event.nativeEvent.contentOffset.y)
    },
    [scrollOffsetY, syncScrolled]
  )
  const frame = useRef({ height: 0, covered: 0 })
  frame.current.covered = pillBottom + PILL_HEIGHT + spacing.lg
  const revealed = useRef(false)
  const revealCurrent = useCallback(
    (row: HostInstance) => {
      if (revealed.current) {
        return
      }
      revealed.current = true
      // A frame later, so the folds above it have their heights.
      requestAnimationFrame(() => {
        const content = contentRef.current
        if (content === null) {
          return
        }
        row.measureLayout(content, (_x, y, _width, height) => {
          const { height: viewport, covered } = frame.current
          const targetY = computeSidebarRevealScrollY({
            rowY: y,
            rowHeight: height,
            viewportHeight: viewport,
            coveredBottom: covered
          })
          if (targetY === null) {
            return
          }
          scrollRef.current?.scrollTo({ y: targetY, animated: false })
          syncScrolled(targetY)
        })
      })
    },
    [syncScrolled]
  )
  return (
    <View style={styles.panel}>
      <View
        style={[
          styles.header,
          scrolled && styles.headerScrolled,
          { paddingTop: insets.top + spacing.md }
        ]}
      >
        <View style={styles.headerText}>
          <Text style={styles.titleText} numberOfLines={2} accessibilityRole="header">
            {worktreeName || t('session.header.terminalTitle', 'Terminal')}
          </Text>
          <View style={styles.placeRow}>
            {connectionIssue ? (
              <StatusDot state={statusDot.state} verdict={statusDot.verdict} />
            ) : null}
            <Text style={styles.placeText} numberOfLines={1}>
              {place}
            </Text>
          </View>
        </View>
        <MobileNextNeedsYouButton
          count={needsYouCount}
          onNothingWaiting={nextToast.showToast}
          onOpening={sidebar.docked ? undefined : sidebar.close}
        />
      </View>
      <Animated.ScrollView
        ref={scrollRef}
        scrollEnabled={!dragging}
        onLayout={(event) => {
          frame.current.height = event.nativeEvent.layout.height
        }}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onContentSizeChange={(_width, height) => {
          scrollContentHeight.value = height
        }}
        contentContainerStyle={[
          styles.content,
          {
            paddingBottom: pillBottom + PILL_HEIGHT + spacing.lg
          }
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View ref={contentRef}>
          <MobileSessionSidebarPlaces controller={controller} sidebar={sidebar} />
          <MobileSessionSidebarStatusClient.Provider
            value={connState === 'connected' ? client : null}
          >
            <MobileSessionSidebarTabs
              activeSessionTabId={activeSessionTabId}
              askAboutUnsavedNote={askNote}
              handleCloseSessionTab={handleCloseSessionTab}
              tabs={tabs}
              drag={drag}
              onMoveTab={onMoveTab}
              onPick={onPick}
              onStopTabs={onStopTabs}
              keepsRunningOnClose={keepsRunningOnClose}
              holdsUnsent={holdsUnsent}
              onCurrentLayout={revealCurrent}
            />
          </MobileSessionSidebarStatusClient.Provider>
          <MobileSessionOtherWorkspaces
            hostId={hostId}
            worktreeId={worktreeId}
            now={now}
            sidebar={sidebar}
          />
        </View>
      </Animated.ScrollView>
      <SidebarFade height={pillBottom + PILL_HEIGHT + spacing.xl} />
      <Pressable
        style={[styles.pillAnchor, { bottom: pillBottom }]}
        disabled={createDisabled}
        onPress={() => {
          // The New tab sheet covers everything; the new tab opens onto the session, not the sidebar.
          if (!sidebar.docked) {
            sidebar.close()
          }
          handleOpenNewTab()
        }}
        accessibilityRole="button"
        accessibilityState={{ disabled: createDisabled }}
      >
        {({ pressed }) => (
          <MotionView
            style={[
              styles.pill,
              pressFeedbackStyle('glass', pressed, {
                fill: colors.translucentFill,
                reduceMotion
              }),
              createDisabled && styles.pillDisabled
            ]}
          >
            <Plus size={20} color={colors.textPrimary} strokeWidth={2} />
            <Text style={styles.pillText}>{t('session.sheets.newTab', 'New tab')}</Text>
          </MotionView>
        )}
      </Pressable>
      {stopConfirm.confirm}
      <TransientToast
        message={nextToast.message}
        bottomInset={pillBottom + PILL_HEIGHT + spacing.sm}
      />
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors, scheme) => ({
  panel: {
    flex: 1,
    backgroundColor: scheme === 'dark' ? colors.bgPanel : colors.bgRaised
  },
  // Row fills run 8 pt in from the panel's left and 4 from its right, so marks sit 20 pt in.
  content: { paddingLeft: spacing.sm, paddingRight: spacing.xs },
  // A drawer's title, not a page's: 18 pt on the 20 pt rail, with a hairline only once scrolled.
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingLeft: spacing.sm + spacing.md,
    paddingRight: spacing.xs + spacing.sm,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'transparent'
  },
  headerScrolled: { borderBottomColor: colors.separator },
  headerText: { flex: 1, minWidth: 0, gap: spacing.xxs },
  titleText: { ...type.detailTitle, color: colors.textPrimary },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xsm, minWidth: 0 },
  placeText: { fontSize: 13, lineHeight: 18, flexShrink: 1, color: colors.textMuted },
  pillAnchor: { position: 'absolute', right: spacing.lg },
  // Home's create button, as a labelled pill.
  pill: {
    height: PILL_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.lgx,
    borderRadius: radii.pill,
    ...glassSurface('control', scheme, {
      backgroundColor: colors.sheetGroup,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.composerBorder
    })
  },
  pillDisabled: { opacity: feedback.disabledOpacity, ...DIM_FADE },
  pillText: { ...type.button, color: colors.textPrimary }
}))
