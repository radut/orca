import { useRef, useState, type RefObject } from 'react'
import { ActivityIndicator, Keyboard, Pressable, type TextInputInstance } from 'react-native'
import { Plus } from 'lucide-react-native'
import { useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useKeyboardPersistingTaps } from '../../../../platform/keyboard/keyboard-persisting-taps'
import { mobileNativeChatAttachActions } from './mobile-native-chat-attach-actions'
import { MobileNativeChatAddContextSheet } from './MobileNativeChatAddContextSheet'
import {
  MobileNativeChatAddContextRows,
  type MobileNativeChatAddSheet,
  type MobileNativeChatPlanSwitch
} from './MobileNativeChatAddContextRows'
import type {
  AddContextChoice,
  MobileComposerImagePick
} from '../../../../platform/media-picking/media-picker-contract'
import { useMediaPicker } from '../../../../platform/media-picking/media-picker'
import { useRailButtonStyle } from '../../../../components/nav-bar/NavBarButton'
import { NavRailButton } from '../../../../components/nav-bar/NavRailButton'
import {
  COMPOSER_CONTROL_HIT_SLOP,
  composerInputStylesSheet as inputStylesSheet
} from '../../../../components/composer-input/composer-input-styles'

type AttachPressProps = {
  label: string
  isAttaching: boolean
  disabled: boolean
  onPress: () => void
}

function AttachPress({ label, isAttaching, disabled, onPress }: AttachPressProps) {
  const inputStyles = useThemedStyles(inputStylesSheet)
  const colors = useMobileColors()
  const inRail = useRailButtonStyle()
  // The tap itself must not take the focus: what had it is read as the button is pressed.
  const keepsFocus = useKeyboardPersistingTaps('always')
  return (
    <Pressable
      ref={keepsFocus}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [inRail ?? inputStyles.controlButton, pressed && inputStyles.pressed]}
      onPress={onPress}
      disabled={isAttaching || disabled}
      hitSlop={COMPOSER_CONTROL_HIT_SLOP}
    >
      {isAttaching ? (
        <ActivityIndicator size="small" color={colors.textSecondary} />
      ) : (
        <Plus size={inRail ? 22 : 19} color={colors.textPrimary} strokeWidth={2} />
      )}
    </Pressable>
  )
}

/** The composer's + button: opens the Add context sheet (photos, camera, files and, in a structured chat, workspace context). */
export function MobileNativeChatComposerAttachButton({
  onAttachImages,
  onAttachFiles,
  structured,
  isAttaching,
  disabled,
  field,
  menu,
  plan,
  onGoal,
  rail = false
}: {
  onAttachImages: ((pick: MobileComposerImagePick) => void) | undefined
  onAttachFiles: (() => void) | undefined
  structured: boolean
  isAttaching: boolean
  disabled: boolean
  /** The field the add-to-message sheet gives the focus back to, if that had it. */
  field?: { focused: boolean; ref: RefObject<TextInputInstance | null> }
  /** The composer's add-to-message menus; without them the button opens the photo library. */
  menu?: MobileNativeChatAddSheet
  plan?: MobileNativeChatPlanSwitch
  /** Enters goal mode; absent while it is on or where the chat has none. */
  onGoal?: (() => void) | undefined
  /** The button stands in the side strip; its sheet stays here, open while the button moves. */
  rail?: boolean
}): React.JSX.Element | null {
  const t = useMobileTranslation()
  const picker = useMediaPicker()
  const [attachOpen, setAttachOpen] = useState(false)
  const hadFocus = useRef(false)
  // Without a menu (an item comment) the + adds photos only, so it opens the library at once.
  if (!onAttachImages && !(structured && menu)) {
    return null
  }
  const sheet = structured ? menu : undefined
  const run = (choice: AddContextChoice): void => {
    if (choice.choice === 'recent') {
      if (onAttachImages) {
        onAttachImages({ recentPhotos: choice.images, release: choice.release })
      } else {
        choice.release()
      }
    } else if (choice.choice === 'camera' || choice.choice === 'photos') {
      onAttachImages?.(choice.choice === 'camera' ? 'camera' : 'library')
    } else if (choice.choice === 'files') {
      onAttachFiles?.()
    } else if (choice.choice === 'workspaceFile') {
      sheet?.openFileMenu()
    } else if (choice.choice === 'skills' || choice.choice === 'commands') {
      sheet?.openSlashMenu(choice.choice === 'skills' ? 'skill' : 'command')
    } else if (choice.choice === 'planOn' || choice.choice === 'planOff') {
      void plan?.set(choice.choice === 'planOn')
    } else if (choice.choice === 'goal') {
      onGoal?.()
    }
  }
  // On the served page the shell draws the sheet, so the photo library never reaches the page.
  const { openAddContext, recentPhotos: library } = picker
  const openSheet = openAddContext
    ? () => {
        const options = {
          images: onAttachImages !== undefined,
          files: onAttachFiles !== undefined,
          structured: sheet !== undefined,
          skillCount: sheet?.skillCount ?? 0,
          ...(plan && !plan.disabled ? { plan: plan.on } : {}),
          ...(onGoal ? { goal: true } : {})
        }
        openAddContext(options).then(run, (error: unknown) => {
          console.warn('[add-context] the shell sheet failed; drawing it in the page', error)
          setAttachOpen(true)
        })
      }
    : () => setAttachOpen(true)
  const open = menu ? openSheet : () => onAttachImages?.('library')
  const attachPress = () => {
    hadFocus.current = field?.focused === true
    Keyboard.dismiss()
    open()
  }
  const button = (
    <AttachPress
      label={
        menu
          ? t('chat.composer.addToMessage', 'Add to message')
          : t('chat.composer.attachImage', 'Attach image')
      }
      isAttaching={isAttaching}
      disabled={disabled}
      onPress={attachPress}
    />
  )
  return (
    <>
      {rail ? <NavRailButton slot="add">{button}</NavRailButton> : button}
      {menu ? (
        <MobileNativeChatAddContextSheet
          visible={attachOpen}
          onClose={() => setAttachOpen(false)}
          onDismissed={() => {
            if (hadFocus.current) {
              field?.ref.current?.focus()
            }
          }}
          onPhotos={onAttachImages && (() => onAttachImages('library'))}
          onCamera={onAttachImages && (() => onAttachImages('camera'))}
          library={library}
          onRecentPhotos={
            onAttachImages && library
              ? (ids) => onAttachImages({ recentPhotos: library.pick(ids), release: () => {} })
              : undefined
          }
          actions={mobileNativeChatAttachActions({ onFiles: onAttachFiles, t })}
        >
          {(closeThen) => (
            <MobileNativeChatAddContextRows {...{ sheet, plan, onGoal, closeThen }} />
          )}
        </MobileNativeChatAddContextSheet>
      ) : null}
    </>
  )
}
