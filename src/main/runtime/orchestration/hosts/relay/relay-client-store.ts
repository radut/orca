import { createPrivateKey, createPublicKey, generateKeyPair, X509Certificate } from 'node:crypto'
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { getAppEnvironment } from '../../../../../shared/app-lifecycle/app-environment'
import { buildRelayClientCsr } from './relay-client-csr'
import { setRelayGitRewrites } from '../../../../git/command-runner/git-environment/relay-git-rewrites'

/** Where this host keeps its relay client identity: a key that never leaves it, the coordinator's
 *  certificate for it, the CA the relay's own certificate chains to, and the relay address. */
function storeDir(): string {
  return join(getAppEnvironment().getPath('userData'), 'relay-client')
}

const KEY = 'key.pem'
const CERT = 'cert.pem'
const CA = 'ca.pem'
const META = 'relay.json'

async function readText(name: string): Promise<string | null> {
  return readFile(join(storeDir(), name), 'utf8').catch(() => null)
}

/** Written beside the old file and renamed over it, owner-only. */
async function writePrivate(name: string, text: string): Promise<void> {
  const dir = storeDir()
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const temp = join(dir, `.${name}.${process.pid}.tmp`)
  await writeFile(temp, text, { mode: 0o600 })
  await chmod(temp, 0o600)
  await rename(temp, join(dir, name))
}

/** Writes a non-secret config file beside the relay identity (owner-only like the rest). */
export function writeRelayClientFile(name: 'npmrc', text: string): Promise<void> {
  return writePrivate(name, text)
}

const generate = promisify(generateKeyPair)

/** This host's key, made once (EC P-256). */
async function hostKey() {
  const saved = await readText(KEY)
  if (saved) {
    return createPrivateKey(saved)
  }
  const { privateKey } = await generate('ec', { namedCurve: 'prime256v1' })
  await writePrivate(KEY, privateKey.export({ type: 'pkcs8', format: 'pem' }).toString())
  return privateKey
}

export async function relayClientCsr(): Promise<{ csrPem: string }> {
  const privateKey = await hostKey()
  return {
    csrPem: buildRelayClientCsr(privateKey, createPublicKey(privateKey), 'orca-host')
  }
}

type RelayMeta = { relayUrl: string; issuer: string }

function readMeta(text: string | null): RelayMeta | null {
  if (!text) {
    return null
  }
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' &&
      value !== null &&
      'relayUrl' in value &&
      'issuer' in value &&
      typeof value.relayUrl === 'string' &&
      typeof value.issuer === 'string'
      ? { relayUrl: value.relayUrl, issuer: value.issuer }
      : null
  } catch {
    return null
  }
}

/**
 * Stores the coordinator's certificate for this host's key. Only the coordinator that first set
 * this host's relay may replace it, so a second paired Orca cannot point this host's agents at
 * another relay; the certificate must be for this host's own key.
 */
export async function putRelayClientCert(
  input: { certPem: string; caPem: string; relayUrl: string },
  issuer: string
): Promise<{ notAfter: string }> {
  const current = readMeta(await readText(META))
  if (current && current.issuer !== issuer) {
    throw new Error('This host takes its relay from another coordinator.')
  }
  const cert = new X509Certificate(input.certPem)
  const ca = new X509Certificate(input.caPem)
  const key = await hostKey()
  if (!cert.checkPrivateKey(key)) {
    throw new Error('The certificate is not for this host’s key.')
  }
  if (!cert.checkIssued(ca) || !cert.verify(ca.publicKey)) {
    throw new Error('The certificate is not signed by the relay CA sent with it.')
  }
  const url = new URL(input.relayUrl)
  if (url.protocol !== 'https:') {
    throw new Error('The relay address must be https: the client certificate only works over TLS.')
  }
  await writePrivate(CERT, input.certPem)
  await writePrivate(CA, input.caPem)
  await writePrivate(META, JSON.stringify({ relayUrl: url.toString(), issuer }))
  return { notAfter: new Date(cert.validTo).toISOString() }
}

/** For the host's relay forwarder: the files and address, once a coordinator has set them. */
export async function relayClientMaterial(): Promise<{
  certPath: string
  keyPath: string
  caPath: string
  relayUrl: string
} | null> {
  const meta = readMeta(await readText(META))
  if (!meta || !(await readText(CERT))) {
    return null
  }
  const dir = storeDir()
  return {
    certPath: join(dir, CERT),
    keyPath: join(dir, KEY),
    caPath: join(dir, CA),
    relayUrl: meta.relayUrl
  }
}

/**
 * Forgets which coordinator set this host's relay (and its certificate), keeping the key: for the
 * host's owner when its coordinator changed or was paired again under a new device.
 */
export async function resetRelayClient(): Promise<void> {
  const dir = storeDir()
  await Promise.all([META, CERT, CA].map((name) => rm(join(dir, name), { force: true })))
  // Orca's own git goes direct again.
  setRelayGitRewrites(null)
}
