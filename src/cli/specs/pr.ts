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
  }
]
