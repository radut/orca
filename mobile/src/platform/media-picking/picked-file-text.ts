import { MobileFileTooLargeError, type PickedMobileFile } from './media-picker-contract'
import { encodeBase64Bytes } from '../../transport/encryption/base64-byte-codec'

const PICKED_TEXT_MAX_BYTES = 1024 * 1024

/** Small config files read as text; anything larger is refused before it is read. */
export async function readPickedFileText(
  file: PickedMobileFile,
  maxBytes: number = PICKED_TEXT_MAX_BYTES
): Promise<string> {
  if (file.byteLength > maxBytes) {
    throw new MobileFileTooLargeError(file.name, maxBytes)
  }
  const decoder = new TextDecoder()
  let text = ''
  for await (const bytes of file.readBytes()) {
    text += decoder.decode(bytes, { stream: true })
  }
  return text + decoder.decode()
}

/** A picked file as one base64 string, for host saves that take the whole file at once. */
export async function readPickedFileBase64(
  file: PickedMobileFile,
  maxBytes: number
): Promise<string> {
  if (file.byteLength > maxBytes) {
    throw new MobileFileTooLargeError(file.name, maxBytes)
  }
  const whole = new Uint8Array(file.byteLength)
  let offset = 0
  for await (const bytes of file.readBytes()) {
    if (offset + bytes.byteLength > whole.byteLength) {
      throw new MobileFileTooLargeError(file.name, maxBytes)
    }
    whole.set(bytes, offset)
    offset += bytes.byteLength
  }
  return encodeBase64Bytes(offset === whole.byteLength ? whole : whole.subarray(0, offset))
}
