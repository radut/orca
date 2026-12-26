import { useMemo } from 'react'
import { translate } from '@/i18n/i18n'
import { FilenameFirstPath } from '@/components/file-actions/file-path-cursor-tooltip'
import { FileTypeIcon, FolderIcon } from '@/components/icons/FileTypeIcon'
import { isFolderPath } from '../../../../shared/quick-open/quick-open-folder-paths'
import { cn } from '@/lib/class-names'
import type {
  NativeChatMentionHit,
  NativeChatRoomMemberMatch
} from '../../../../shared/native-chat/input/native-chat-room-mentions'
import {
  nativeChatMentionValue,
  type NativeChatRoomMention
} from './composer/native-chat-composer-types'

function Highlighted({
  text,
  hits,
  muted = false
}: {
  text: string
  hits: readonly NativeChatMentionHit[] | undefined
  /** A paused row's hit stays muted, so only pickable rows read as active. */
  muted?: boolean
}): React.JSX.Element {
  if (!hits || hits.length === 0) {
    return <>{text}</>
  }
  const parts: React.ReactNode[] = []
  let at = 0
  for (const hit of [...hits].sort((a, b) => a.start - b.start)) {
    if (hit.start < at) {
      continue
    }
    parts.push(text.slice(at, hit.start))
    parts.push(
      <strong key={hit.start} className={cn('font-semibold', !muted && 'text-foreground')}>
        {text.slice(hit.start, hit.start + hit.length)}
      </strong>
    )
    at = hit.start + hit.length
  }
  parts.push(text.slice(at))
  return <>{parts}</>
}

/** One `@` menu row: a room member (a bot) by name, or else a workspace file or folder. A paused
 *  member is muted, never faded, so its name stays readable. */
export function NativeChatMentionOption({
  value,
  member,
  match
}: {
  value: string
  member: NativeChatRoomMention | undefined
  match?: NativeChatRoomMemberMatch
}): React.JSX.Element {
  if (member) {
    const paused = Boolean(member.unavailable)
    return (
      <>
        {member.icon}
        <span
          className={cn(
            'flex min-w-0 flex-1 items-baseline gap-1.5',
            (member.unavailable || member.dimmed) && 'opacity-50'
          )}
        >
          <span
            className={cn(
              'min-w-0 truncate',
              (member.host || member.noteIcon || member.note) && 'max-w-[60%]'
            )}
          >
            <Highlighted text={member.name} hits={match?.nameHits} muted={paused} />
          </span>
          {member.host ? (
            <span className="flex max-w-[55%] min-w-0 shrink-0 self-center">{member.host}</span>
          ) : null}
          {member.noteIcon ? (
            <span className="flex shrink-0 self-center">{member.noteIcon}</span>
          ) : null}
          {member.note ? (
            <span
              title={member.note}
              className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
            >
              {member.note}
            </span>
          ) : null}
        </span>
        {member.unavailable ? (
          <span className="shrink-0 text-2xs text-muted-foreground">{member.unavailable}</span>
        ) : null}
      </>
    )
  }
  const iconClass = 'mt-0.5 size-3.5 shrink-0 text-muted-foreground'
  return (
    <>
      {isFolderPath(value) ? (
        <FolderIcon folderPath={value.slice(0, -1)} open={false} className={iconClass} />
      ) : (
        <FileTypeIcon filePath={value} className={iconClass} />
      )}
      <FilenameFirstPath path={value} />
    </>
  )
}

/** Matching members `@` shows but can't pick (a paused bot), after the pickable ones. */
export function NativeChatUnavailableMentions({
  room
}: {
  room: {
    mentions: readonly NativeChatRoomMention[]
    unavailable: readonly string[]
    matches?: readonly NativeChatRoomMemberMatch[]
  } | null
}): React.JSX.Element | null {
  if (!room) {
    return null
  }
  return (
    <>
      {room.unavailable.map((value) => (
        <div
          key={value}
          role="option"
          aria-selected={false}
          title={nativeChatMentionTitle(value, room.mentions)}
          aria-disabled
          className="flex w-full items-center gap-2 px-2 py-1.5 text-sm"
        >
          <NativeChatMentionOption
            value={value}
            member={room.mentions.find((mention) => nativeChatMentionValue(mention) === value)}
            match={room.matches?.find((match) => match.value === value)}
          />
        </div>
      ))}
    </>
  )
}

/** A row's hover title: its full name, and what it is for, which the row itself leaves out. */
export function nativeChatMentionTitle(
  value: string,
  mentions: readonly NativeChatRoomMention[] | undefined
): string {
  const member = mentions?.find((mention) => nativeChatMentionValue(mention) === value)
  return member?.detail ? `${member.name} — ${member.detail}` : (member?.name ?? value)
}

/** The `@` menu's line when nothing matches: in a room, the query no bot matched. */
export function nativeChatMentionEmptyText(inRoom: boolean, query = ''): string {
  const trimmed = query.trim()
  if (!inRoom) {
    return translate('components.native-chat.composer.noFiles', 'No matching files')
  }
  return trimmed
    ? translate('components.native-chat.composer.noBotsMatch', 'No bots match "{{query}}"', {
        query: trimmed
      })
    : translate('components.native-chat.composer.noBots', 'No bots')
}

/** What the polite live region says about the `@` rows: pickable bots, and files when listed. */
export function nativeChatMentionCountText(bots: number, files: number | null): string {
  const botText =
    bots === 0
      ? translate('components.native-chat.composer.noBots', 'No bots')
      : translate('components.native-chat.composer.botCount', '{{count}} bots', {
          count: bots,
          defaultValue_one: '{{count}} bot'
        })
  return files
    ? `${botText}, ${translate('components.native-chat.composer.fileCount', '{{count}} files', {
        count: files,
        defaultValue_one: '{{count}} file'
      })}`
    : botText
}

export function nativeChatMentionAnnouncement(
  withFiles: boolean | undefined,
  bots: number,
  fileCount: number,
  statusText: string | null,
  pending: boolean
): string {
  return withFiles !== undefined
    ? [nativeChatMentionCountText(bots, withFiles ? fileCount : null), pending ? statusText : null]
        .filter(Boolean)
        .join('. ')
    : (statusText ?? '')
}

type MentionGroup = readonly NativeChatRoomMention[] | undefined
type MentionGroupKind = 'agents' | 'chats' | 'terminals'

/** The bots lead; after them each run of one kind (crew agents, files, the host's chats and
 *  terminals) is its own group, in the order the values list them. */
export function groupNativeChatMentionValues(
  files: readonly string[],
  mentions: MentionGroup,
  kinds: Record<MentionGroupKind, MentionGroup>
) {
  const bot = new Set(mentions?.map(nativeChatMentionValue))
  const kindOf = new Map<string, MentionGroupKind>()
  for (const kind of ['agents', 'chats', 'terminals'] as const) {
    for (const member of kinds[kind] ?? []) {
      kindOf.set(nativeChatMentionValue(member), kind)
    }
  }
  const end = files.findIndex((value) => !bot.has(value))
  const bots = end === -1 ? files.length : end
  const groups: { kind: MentionGroupKind | 'files'; from: number; to: number }[] = []
  for (let index = bots; index < files.length; index++) {
    const kind = kindOf.get(files[index]) ?? 'files'
    const last = groups.at(-1)
    if (last?.kind === kind) {
      last.to = index + 1
    } else {
      groups.push({ kind, from: index, to: index + 1 })
    }
  }
  const fileCount = groups.reduce((sum, g) => sum + (g.kind === 'files' ? g.to - g.from : 0), 0)
  return { bots, groups, fileCount }
}

/** The `@` row a value names among the room's bots and agents and the host's chats and terminals;
 *  a host can list thousands, so each row looks itself up once. */
export function useNativeChatMentionMemberLookup(
  room: {
    mentions: readonly NativeChatRoomMention[]
    agents?: readonly NativeChatRoomMention[]
    host?: { chats: readonly NativeChatRoomMention[]; terminals: readonly NativeChatRoomMention[] }
  } | null
): (value: string) => NativeChatRoomMention | undefined {
  const { mentions, agents, host } = room ?? {}
  return useMemo(() => {
    const members = [mentions, agents, host?.chats, host?.terminals].flatMap((group) => group ?? [])
    const byValue = new Map<string, NativeChatRoomMention>()
    for (const member of members) {
      const value = nativeChatMentionValue(member)
      // The first listed keeps a value, as a find over the groups in order would.
      if (!byValue.has(value)) {
        byValue.set(value, member)
      }
    }
    return (value: string) => byValue.get(value)
  }, [mentions, agents, host])
}
