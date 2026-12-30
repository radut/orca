import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const CHAT_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['chat', 'attach'],
    summary: 'Attach an interactive terminal view to a live Orca Chat session',
    rootHelp: { section: 'Chats' },
    usage: 'orca chat attach <session-id>',
    allowedFlags: [...GLOBAL_FLAGS, 'session'],
    positionalArgs: ['session'],
    notes: [
      'Streams live output, tool calls, and interactive approval/question prompts synced with Orca Desktop and Mobile.',
      'Pass an Orca session ID from `orca agent list` (orca_session_id:... or bare id). Works locally and with --environment <host>.',
      'Inside the session: Enter sends (queues while busy), `/now <msg>` or Alt+Enter steers immediately, Ctrl+J inserts a newline, Ctrl+C stops an active turn (or detaches when idle), and Ctrl+D detaches without stopping the chat.'
    ],
    examples: [
      'orca chat attach orca_session_id:3540ecf3-47c3-4876-b825-81bf5d6b3595',
      'orca chat attach orca_session_id:3540ecf3-47c3-4876-b825-81bf5d6b3595 --environment my-remote'
    ]
  },
  {
    path: ['chat', 'rename'],
    summary: 'Rename a chat tab',
    rootHelp: { section: 'Chats' },
    usage: 'orca chat rename [--session <id>] --name <text> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session', 'name'],
    notes: [
      '--session takes the chat session id `orca agent launch` prints, the `orca_session_id:` ID `orca agent list` prints, or a copied chat tab ID. Run inside a chat, it defaults to that chat; with --environment it is required.',
      'The name shows in the tab, the sidebar, Session History and on paired phones, the same as renaming the tab by hand.'
    ],
    examples: [
      'orca chat rename --name "Migrate auth to OAuth"',
      'orca chat rename --session <sessionId> --name "Release notes" --json'
    ]
  },
  {
    path: ['chat', 'close'],
    summary: 'Close a finished chat tab; its history stays',
    rootHelp: { section: 'Chats' },
    usage: 'orca chat close <session> [--force] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session', 'force'],
    booleanFlags: ['force'],
    positionalArgs: ['session'],
    destructive: true,
    notes: [
      'Takes the same chat ids as `orca chat rename`, such as the session id `orca agent launch` or `orca agent list` prints. It never defaults to the chat it runs in.',
      'Closing is the same as closing the tab by hand: the agent stops, the chat stays in Session History and opens again from there. A bot chat keeps working in the bot.',
      'A chat that is working or waits for an answer stays open, and so does the chat you run this from; --force closes either.'
    ],
    examples: [
      'orca chat close orca_session_id:2f9e...',
      'orca chat close --session <sessionId> --json'
    ]
  },
  {
    path: ['chat', 'heartbeat'],
    summary: 'Keep nudging an idle chat with a message',
    rootHelp: { section: 'Chats' },
    usage:
      'orca chat heartbeat [--chat <id>] [--every <10m>] [--message <text>] [--max <n|off>] [--off] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'chat', 'every', 'message', 'max', 'off'],
    booleanFlags: ['off'],
    notes: [
      '--chat takes an Orca session ID from `orca agent list`, or a terminal handle running an agent. Run inside a chat or agent terminal, it defaults to that one.',
      'Each time the agent has sat idle for --every (default 10m: 90s, 10m, 1h), Orca sends --message (default "continue"). A turn still running, an open question or permission prompt, or someone typing skips the beat.',
      '--max <n> stops after n beats; --max off removes the cap. --off stops the heartbeat; an agent that has finished its work runs `orca chat heartbeat --off` itself. With no other flag, prints the current heartbeat.',
      'Setting a heartbeat again replaces it and starts its count over.'
    ],
    examples: [
      'orca chat heartbeat --chat <sessionId> --every 10m --message "continue" --max 20',
      'orca chat heartbeat --chat term_123 --every 30m',
      'orca chat heartbeat --off'
    ]
  }
]
