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
import { pressFeedbackStyle } from '../../components/controls/press-feedback'
import { StatusDot } from '../../components/feedback/StatusDot'
import { useNow } from '../../hooks/use-now'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { triggerSelection } from '../../platform/haptics/haptics'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import { feedback, radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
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
  const { client, connState } = controller.connection
  const { activeSessionTabId } = controller.tabState
  const { switchSessionTab } = controller.tabSwitching
  const { handleCloseSessionTab } = controller.closeActions
  const { handleOpenNewTab, createTabBusy } = controller.panelRoutes
  const { statusDot } = controller.presentation
  const stopConfirm = useMobileSessionTabStopConfirm(
    handleCloseSessionTab,
    tabs,
    activeSessionTabId
  )
  const pick = (tab: MobileSessionTabSummary['tab']) => {
    const pending = controller.selection.pendingSelectionRef.current
    if (tab.id !== activeSessionTabId) {
      // The one tab switch that buzzes: the user picked it. Landing tabs, splits and links stay quiet.
      triggerSelection()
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
  const latest = useRef({ pick, ask: stopConfirm.ask, close: handleCloseSessionTab })
  useEffect(() => {
    latest.current = { pick, ask: stopConfirm.ask, close: handleCloseSessionTab }
  })
  const onPick = useCallback((tab: MobileSessionTabSummary['tab']) => latest.current.pick(tab), [])
  const closeTab = useCallback<typeof handleCloseSessionTab>(
    (tab, closingTogether) => latest.current.close(tab, closingTogether),
    []
  )
  const keepsRunningOnClose = useMobileSessionKeepRunningOnClose(client, tabs)
  const onStopTabs = useCallback((stop: MobileSessionTabStop) => latest.current.ask(stop), [])
  const createDisabled = createTabBusy || connState !== 'connected'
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
              handleCloseSessionTab={closeTab}
              tabs={tabs}
              drag={drag}
              onMoveTab={onMoveTab}
              onPick={onPick}
              onStopTabs={onStopTabs}
              keepsRunningOnClose={keepsRunningOnClose}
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
              pressFeedbackStyle('surface', pressed, {
                fill: colors.translucentFill,
                reduceMotion
              }),
              createDisabled && styles.pillDisabled
            ]}
          >
            <Plus size={18} color={colors.onCreateActionFill} strokeWidth={2.4} />
            <Text style={styles.pillText}>{t('session.sheets.newTab', 'New tab')}</Text>
          </MotionView>
        )}
      </Pressable>
      {stopConfirm.confirm}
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
    paddingLeft: spacing.sm + spacing.md,
    paddingRight: spacing.xs + spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.xxs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'transparent'
  },
  headerScrolled: { borderBottomColor: colors.separator },
  titleText: { ...type.detailTitle, color: colors.textPrimary },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xsm, minWidth: 0 },
  placeText: { fontSize: 13, lineHeight: 18, flexShrink: 1, color: colors.textMuted },
  pillAnchor: { position: 'absolute', right: spacing.lg },
  // Home's create button, as a labelled pill: the app's one create colour.
  pill: {
    height: PILL_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.lgx,
    borderRadius: radii.pill,
    backgroundColor: colors.createActionFill,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6
  },
  pillDisabled: { opacity: feedback.disabledOpacity },
  pillText: { ...type.button, color: colors.onCreateActionFill }
}))
