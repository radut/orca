import { useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import {
  captureGitHubImageUpload,
  type GitHubImageUploadAddress
} from '@/components/github/github-image-upload'
import {
  GITHUB_IMAGE_TYPES,
  GITHUB_VIDEO_TYPES
} from '../../../../../shared/github/attachments/image-attachment'
import {
  githubMediaContentType,
  upsertVerificationBlock,
  verificationMediaKind,
  type VerificationMedia
} from '../../../../../shared/github/attachments/pr-verification-block'

export const PR_EVIDENCE_ACCEPT = [...GITHUB_IMAGE_TYPES, ...GITHUB_VIDEO_TYPES, '.mov'].join(',')

async function uploadEvidence(
  startUpload: () => (file: File, signal: AbortSignal) => Promise<string>,
  files: File[],
  signal: AbortSignal,
  onError: (file: File, error: unknown) => void
): Promise<VerificationMedia[]> {
  const media: VerificationMedia[] = []
  let upload: (file: File, signal: AbortSignal) => Promise<string>
  try {
    upload = startUpload()
  } catch (error) {
    onError(files[0], error)
    return media
  }
  for (const file of files) {
    // Linux often reports no type for .mov, so fall back to the extension.
    const type = file.type || githubMediaContentType(file.name) || ''
    const typed = file.type === type ? file : new File([file], file.name, { type })
    try {
      media.push({
        name: file.name,
        url: await upload(typed, signal),
        kind: verificationMediaKind(type)
      })
    } catch (error) {
      if (!signal.aborted) {
        onError(file, error)
      }
    }
  }
  return media
}

/** Uploads picked screenshots or videos and adds them to the draft's Verification block. */
export function usePrEvidencePicker(options: {
  address?: GitHubImageUploadAddress | (() => GitHubImageUploadAddress)
  draft: string
  onDraftChange: (value: string) => void
}) {
  const t = useTranslate()
  const latest = useRef(options)
  const lifetime = useRef<AbortController | null>(null)
  const [pending, setPending] = useState(false)
  useLayoutEffect(() => {
    latest.current = options
  })
  useLayoutEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    return () => controller.abort()
  }, [])

  const attach = async (files: File[]): Promise<void> => {
    const signal = lifetime.current?.signal
    const address = latest.current.address
    if (!signal || !files.length) {
      return
    }
    if (!address) {
      toast.error(t('github.evidenceNoRepo', 'Open this GitHub repository before adding evidence.'))
      return
    }
    setPending(true)
    const media = await uploadEvidence(
      () => captureGitHubImageUpload(typeof address === 'function' ? address() : address),
      files,
      signal,
      (file, error) =>
        toast.error(
          t('github.evidenceUploadFailed', 'Could not attach {{name}}: {{message}}', {
            name: file.name,
            message: readIpcErrorDetail(error) ?? 'Try again.'
          })
        )
    )
    if (signal.aborted) {
      return
    }
    setPending(false)
    if (media.length) {
      latest.current.onDraftChange(upsertVerificationBlock(latest.current.draft, media))
    }
  }

  return { pending, attach }
}
