// A stored registration the app no longer accepts, dropped so the next sign-in registers again.
import type { OAuthClientInformationMixed } from '@modelcontextprotocol/sdk/shared/auth.js'
import { commitBotToolOAuthAsync } from '../tools/bot-tool-credentials-async'
import { ORCA_CLIENT_METADATA_URL, inTransaction, type BotToolOAuthKey } from './bot-tool-oauth'

/**
 * Drops the stored registration `client` when `answer` (a token request's error, or a callback's
 * `error=`) says the app no longer knows it: deleted or rotated on its side. Tokens stay, and Orca's
 * client document is never stored to drop.
 */
export async function forgetClientIfRejected(
  key: BotToolOAuthKey,
  client: OAuthClientInformationMixed,
  answer: unknown
): Promise<void> {
  const { InvalidClientError, UnauthorizedClientError } =
    await import('@modelcontextprotocol/sdk/server/auth/errors.js')
  const rejected =
    answer === 'unauthorized_client' ||
    answer instanceof InvalidClientError ||
    answer instanceof UnauthorizedClientError
  if (!rejected || client.client_id === ORCA_CLIENT_METADATA_URL) {
    return
  }
  await inTransaction(key, () =>
    commitBotToolOAuthAsync(key.folder, key.credentialId, (current) => {
      if (current?.record.client?.client_id !== client.client_id) {
        return undefined
      }
      const { client: _client, redirectUri: _redirectUri, ...kept } = current.record
      return { url: current.url, grant: current.grant, record: kept }
    })
  )
}
