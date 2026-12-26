import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import type { GitHubWorkItemDetails } from '../../shared/github/work-items/work-item-types'
import type { RuntimeWorktreeRecord } from '../../shared/worktree/catalog/runtime-worktree-contracts'
import {
  assertGitHubImage,
  GITHUB_IMAGE_MAX_BYTES
} from '../../shared/github/attachments/image-attachment'
import {
  githubMediaContentType,
  upsertVerificationBlock,
  verificationMediaKind,
  verificationMediaUrl,
  type VerificationMedia
} from '../../shared/github/attachments/pr-verification-block'
import { CLIPBOARD_IMAGE_UPLOAD_CHUNK_BASE64_CHARS } from '../../shared/rpc-contract/clipboard/clipboard-params'
import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import {
  getOptionalStringFlag,
  getPresentNonBlankRepeatedStringFlag,
  getRequiredStringFlag
} from '../arguments/flags'
import { resolveCallerFilePath } from '../arguments/caller-file-path'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'

type Slug = { owner: string; repo: string; host?: string }
type AttachMediaResult = { url: string; updated: boolean; media: VerificationMedia[] }

function slugFromPrUrl(raw: string): (Slug & { number: number }) | null {
  try {
    const url = new URL(raw)
    const match = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)(?:\/|$)/.exec(url.pathname)
    if (!match) {
      return null
    }
    const host = url.hostname.toLowerCase()
    return {
      owner: match[1],
      repo: match[2],
      ...(host === 'github.com' ? {} : { host }),
      number: Number(match[3])
    }
  } catch {
    return null
  }
}

function parsePr(raw: string): { number: number; slug: Slug | null } {
  if (/^\d+$/.test(raw) && Number(raw) > 0) {
    return { number: Number(raw), slug: null }
  }
  const parsed = slugFromPrUrl(raw)
  if (!parsed) {
    throw new RuntimeClientError('invalid_argument', `Not a PR number or URL: ${raw}`)
  }
  const { number, ...slug } = parsed
  return { number, slug }
}

async function resolveRepoSelector({ flags, client, cwd }: HandlerContext): Promise<string> {
  const explicit = getOptionalStringFlag(flags, 'repo')
  if (explicit) {
    return explicit
  }
  if (client.isRemote) {
    throw new RuntimeClientError('invalid_argument', 'Pass --repo to choose the repo on that host.')
  }
  const shown = await client.call<{ worktree: RuntimeWorktreeRecord }>('worktree.show', {
    worktree: 'current',
    cwd
  })
  const repoId = shown.result.worktree.repoId
  if (!repoId) {
    throw new RuntimeClientError(
      'invalid_argument',
      'This workspace has no repo. Pass --repo to choose one.'
    )
  }
  return `id:${repoId}`
}

async function uploadFile(
  ctx: HandlerContext,
  repo: string,
  ownerRepo: Slug,
  path: string
): Promise<VerificationMedia> {
  const name = basename(path)
  const contentType = githubMediaContentType(name)
  const { size } = await stat(path)
  if (!contentType) {
    throw new RuntimeClientError(
      'invalid_argument',
      `${name}: upload PNG, JPEG, GIF, WebP, SVG, MP4, MOV or WebM, or pass a URL instead.`
    )
  }
  if (size > GITHUB_IMAGE_MAX_BYTES) {
    throw new RuntimeClientError(
      'invalid_argument',
      `${name} is larger than 10 MB. Host it elsewhere and pass its URL instead.`
    )
  }
  assertGitHubImage(contentType, size)
  const base64 = (await readFile(path)).toString('base64')
  const { client } = ctx
  const started = await client.call<{ uploadId: string }>('clipboard.startImageUpload', {
    expectedBase64Length: base64.length,
    fileName: name
  })
  const { uploadId } = started.result
  try {
    for (
      let offset = 0;
      offset < base64.length;
      offset += CLIPBOARD_IMAGE_UPLOAD_CHUNK_BASE64_CHARS
    ) {
      await client.call('clipboard.appendImageUploadChunk', {
        uploadId,
        offset,
        contentBase64: base64.slice(offset, offset + CLIPBOARD_IMAGE_UPLOAD_CHUNK_BASE64_CHARS)
      })
    }
    const uploaded = await client.call<{ url: string }>(
      'github.uploadAttachment',
      {
        uploadId,
        target: { kind: 'repo', source: 'origin', repo, ownerRepo },
        fileName: name,
        contentType
      },
      { timeoutMs: 130_000 }
    )
    return { name, url: uploaded.result.url, kind: verificationMediaKind(contentType) }
  } catch (error) {
    await client.call('clipboard.abortImageUpload', { uploadId }).catch(() => {})
    throw error
  }
}

const attachMedia: CommandHandler = async (ctx) => {
  const { flags, client, cwd, json } = ctx
  const pr = parsePr(getRequiredStringFlag(flags, 'pr'))
  const inputs = getPresentNonBlankRepeatedStringFlag(flags, 'file')
  if (inputs.length === 0) {
    throw new RuntimeClientError('invalid_argument', 'Pass at least one file or URL.')
  }
  const repo = await resolveRepoSelector(ctx)
  const details = await client.call<GitHubWorkItemDetails | null>('github.workItemDetails', {
    repo,
    number: pr.number,
    type: 'pr',
    ...(pr.slug ? { ownerRepo: pr.slug } : {})
  })
  const item = details.result
  const prSlug = pr.slug ?? (item ? slugFromPrUrl(item.item.url) : null)
  if (!item || !prSlug) {
    throw new RuntimeClientError('not_found', `Could not read PR #${pr.number} on GitHub.`)
  }
  const prRepo: Slug = {
    owner: prSlug.owner,
    repo: prSlug.repo,
    ...(prSlug.host ? { host: prSlug.host } : {})
  }
  const media: VerificationMedia[] = []
  for (const input of inputs) {
    if (/^https?:\/\//i.test(input)) {
      if (!verificationMediaUrl(input)) {
        throw new RuntimeClientError('invalid_argument', `Not a valid URL: ${input}`)
      }
      const type = githubMediaContentType(new URL(input).pathname)
      media.push(
        type?.startsWith('image/')
          ? { name: basename(new URL(input).pathname), url: input, kind: 'image' }
          : { name: input, url: input, kind: 'link' }
      )
    } else {
      media.push(await uploadFile(ctx, repo, prRepo, resolveCallerFilePath(input, cwd)))
    }
  }
  const body = upsertVerificationBlock(item.body, media)
  const updated = body !== item.body
  if (updated) {
    const saved = await client.call<{ ok: true } | { ok: false; error: string }>(
      'github.updatePR',
      {
        repo,
        prNumber: pr.number,
        updates: { body },
        prRepo
      }
    )
    if (!saved.result.ok) {
      throw new RuntimeClientError('runtime_error', saved.result.error)
    }
  }
  printResult(
    { ...details, result: { url: item.item.url, updated, media } },
    json,
    (result: AttachMediaResult) =>
      [
        result.updated
          ? `Updated the Verification block on ${result.url}`
          : `The Verification block on ${result.url} already has these media.`,
        ...result.media.map((entry) => `${entry.name}\t${entry.url}`)
      ].join('\n')
  )
}

export const PR_HANDLERS: Record<string, CommandHandler> = {
  'pr attach-media': attachMedia
}
