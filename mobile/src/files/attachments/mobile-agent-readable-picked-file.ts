import {
  detectImageFileExtension,
  detectImageFileSignature,
  IMAGE_SIGNATURE_BYTES
} from '../../../../src/shared/file-content/image-file-signature'
import { tiffFirstPage } from '../../../../src/shared/file-content/agent-image-container-structure'
import { isAgentConvertibleImagePath } from '../../../../src/shared/native-chat/input/composer/agent-inline-image-types'
import { decodeBase64Bytes, encodeBase64Bytes } from '../../transport/encryption/base64-byte-codec'
import type { PickedMobileFile } from '../../platform/media-picking/media-picker-contract'
import { fitMobileAgentImageBase64 } from './mobile-agent-image-fit'

// The WebView decodes a photo whole, so a larger one goes as picked instead of exhausting memory.
const CONVERTIBLE_IMAGE_MAX_BYTES = 50 * 1024 * 1024

async function readAllBytes(file: PickedMobileFile): Promise<Uint8Array> {
  const bytes = new Uint8Array(file.byteLength)
  let offset = 0
  for await (const chunk of file.readBytes()) {
    bytes.set(chunk.subarray(0, Math.max(0, bytes.byteLength - offset)), offset)
    offset += chunk.byteLength
  }
  return offset < bytes.byteLength ? bytes.subarray(0, offset) : bytes
}

function inMemoryFile(name: string, mime: string, bytes: Uint8Array): PickedMobileFile {
  return {
    name,
    mime,
    byteLength: bytes.byteLength,
    async *readBytes() {
      yield bytes
    }
  }
}

/** A HEIC/HEIF/TIFF picked from Files becomes a JPEG when this WebView decodes it; otherwise it goes as picked. */
export async function agentReadablePickedFile(file: PickedMobileFile): Promise<PickedMobileFile> {
  if (!isAgentConvertibleImagePath(file.name) || file.byteLength > CONVERTIBLE_IMAGE_MAX_BYTES) {
    return file
  }
  // The picker's stream reads once, so whatever is returned replays these bytes.
  const bytes = await readAllBytes(file)
  const asPicked = inMemoryFile(file.name, file.mime, bytes)
  // One JPEG would drop a scan's later pages, so a multi-page TIFF goes as picked.
  if (detectImageFileExtension(bytes.subarray(0, 12)) === 'tiff') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    if (tiffFirstPage(view)?.severalPages !== false) {
      return asPicked
    }
  }
  try {
    const fitted = decodeBase64Bytes(
      await fitMobileAgentImageBase64(encodeBase64Bytes(bytes), file.mime)
    )
    // A fitting image comes back as its own bytes, so they name the result, not the conversion.
    const format = detectImageFileSignature(fitted.subarray(0, IMAGE_SIGNATURE_BYTES))
    return format
      ? inMemoryFile(
          `${file.name.replace(/\.[^.]+$/, '')}.${format.extension}`,
          format.mimeType,
          fitted
        )
      : asPicked
  } catch {
    return asPicked
  }
}
