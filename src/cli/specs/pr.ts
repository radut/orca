import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const PR_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['pr', 'attach-media'],
    summary: "Add screenshots or videos to a GitHub PR's Verification block",
    usage: 'orca pr attach-media <pr> <file-or-url>... [--repo <selector>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'pr', 'file', 'repo'],
    positionalArgs: ['pr', 'file'],
    variadicPositional: true,
    repeatableFlags: ['file'],
    notes: [
      '<pr> is a PR number or URL. Without --repo, the repo comes from the workspace you run the command in.',
      'Files are uploaded to GitHub as attachments: PNG, JPEG, GIF, WebP, SVG, MP4, MOV or WebM, up to 10 MB each. GitHub plays an uploaded video inline.',
      'An http(s) URL is linked instead of uploaded; use one for a larger file, another format, or a GitHub server without attachment uploads.',
      'The media go into a Verification block at the end of the description, created on first use. A URL already in the block is not added again; a file is uploaded again each run.'
    ],
    examples: [
      'orca pr attach-media 128 ./before.png ./after.png',
      'orca pr attach-media https://github.com/acme/web/pull/128 ./smoke.webm --json'
    ]
  },
  {
    path: ['pr', 'autofix'],
    summary: 'Start an agent that fixes red CI and merge conflicts on a PR or MR, round by round',
    usage:
      'orca pr autofix <number> [--rounds <n>] [--agent <id>] [--worktree <selector>] [--model <id>] [--effort <level>] [--surface chat|terminal] [--focus] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'pr',
      'rounds',
      'agent',
      'worktree',
      'model',
      'effort',
      'surface',
      'focus'
    ],
    positionalArgs: ['pr'],
    notes: [
      'Works on GitHub pull requests and GitLab merge requests; other providers are refused.',
      "The agent starts in --worktree, else the current workspace when it is linked to the review, else the one workspace linked to it. It must be on the review's head branch; the agent stops if it is not.",
      'Its prompt carries the failing check logs and the conflict state. The agent fixes, pushes, waits for CI, and repeats from the fresh failures until all checks pass and nothing conflicts, or for at most --rounds rounds (default 3, up to 10). The round limit lives in the prompt; Orca does not stop the agent itself.',
      'Without --agent, the default agent from Settings → Agents is used (see `orca agent installed`). --model, --effort, --surface and --focus work as in `orca agent launch`.'
    ],
    examples: [
      'orca pr autofix 482',
      'orca pr autofix 482 --rounds 5 --agent claude',
      'orca pr autofix 17 --worktree branch:feature/login --json'
    ]
  }
]
