export const GITHUB_IMAGE_ATTACHMENT_CAPABILITY = 'github.image-attachments.v1' as const
export const GITHUB_IMAGE_MAX_BYTES = 10 * 1024 * 1024
export const GITHUB_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/svg+xml'
] as const
// GitHub plays these inline when the attachment URL sits on its own line.
export const GITHUB_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const

export class GitHubImageValidationError extends Error {}

export function assertGitHubImage(contentType: string, size: number): void {
  if (![...GITHUB_IMAGE_TYPES, ...GITHUB_VIDEO_TYPES].some((type) => type === contentType)) {
    throw new GitHubImageValidationError(
      'GitHub attachments must be PNG, JPEG, GIF, WebP, SVG, MP4, MOV or WebM. Use a URL for another format.'
    )
  }
  if (!Number.isSafeInteger(size) || size <= 0 || size > GITHUB_IMAGE_MAX_BYTES) {
    throw new GitHubImageValidationError(
      'GitHub attachments must be nonempty and no larger than 10 MB. Choose a smaller file.'
    )
  }
}
