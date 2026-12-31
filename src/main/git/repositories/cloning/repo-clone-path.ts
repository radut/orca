import { isAbsolute, join, posix, relative, resolve, sep, win32 } from 'node:path'
import type { Stats } from 'node:fs'
import { lstat, mkdir, rm } from 'node:fs/promises'
import {
  isWindowsAbsolutePathLike,
  normalizeRuntimePathForComparison,
  normalizeRuntimePathSeparators
} from '../../../../shared/file-access/cross-platform-path'
import { resolveCreatePathAlias } from '../../../workspaces/creation/worktree-create-in-flight'
import { withoutWin32Namespace } from '../../../filesystem/win32-namespaced-project-path'
import { blockedWslDistroForPath } from '../../../wsl/filesystem/wsl-path-blocked-distro'
import { hasErrorCode, isFileMissing } from '../../../../shared/errors/errno-code'

export type ClaimedCloneTarget = {
  canCleanup: boolean
  ownedDirectoryIdentity: CloneDirectoryIdentity | null
}

type CloneDirectoryIdentity = Pick<Stats, 'dev' | 'ino'>

// A github.com repository is exactly owner/name, so anything after that belongs to a web page.
// Git resolves dot segments itself, so an address holding one is left alone.
const GITHUB_PAGE_URL =
  /^(?!\S*\/\.\.?(?:[/?#]|$))(https?:\/\/(?:www\.)?github\.com\/[^/?#\s]+\/[^/?#\s]+)(?:\/+[^/?#]|\/*[?#])/i

// GitLab ends a project's path before `/-/` on every host. An address ending in .git may be a real repository there.
const GITLAB_PAGE_URL =
  /^(?!\S*(?:\/\.\.?(?:[/?#]|$)|\.git\/*$))(https?:\/\/[^/?#\s@]+(?:\/(?!-\/)[^/?#\s]+){2,})\/-\/[^/?#\s]/i

const GITLAB_PROJECT_ROOT_URL =
  /^(https?:\/\/gitlab\.com(?:\/(?!(?:\.{1,2}|-)[/?#])[^\\/?#\s]+){2,})\/*[?#]/i

// An Azure DevOps repository is the one name after `/_git/`, except in its `_git/_full/<name>` clone addresses.
const AZURE_DEVOPS_PAGE_URL =
  /^(?!\S*(?:\/\.\.?(?:[/?#]|$)|\.git\/*$))(https?:\/\/[^/?#\s@]+\/(?:[^/?#\s]+\/)*?_git\/(?!_(?:full|optimized)\/)[^/?#\s]+)(?:\/+[^/?#\s]|\/*[?#])/i

// Bitbucket Cloud and Codeberg repositories are exactly owner/name, except Bitbucket snippets, which nest deeper.
const BITBUCKET_OR_CODEBERG_PAGE_URL =
  /^(?!\S*\/\.\.?(?:[/?#]|$))((?:https?:\/\/(?:www\.)?bitbucket\.org(?!\/snippets\/)|https?:\/\/codeberg\.org)\/[^/?#\s]+\/[^/?#\s]+)(?:\/+[^/?#]|\/*[?#])/i

const FORGE_REPOSITORY_WITHOUT_SCHEME =
  /^(?:(?:www\.)?(?:github\.com|bitbucket\.org)|gitlab\.com|codeberg\.org)\/[^/?#\s]+\/[^/?#\s]/i

/** The repository address behind a pasted clone command, forge name or forge page. */
export async function cloneUrlFromPaste(pasted: string, destination: string): Promise<string> {
  const source = cloneSourceFromPastedCommand(pasted)
  const isWebAddress =
    FORGE_REPOSITORY_WITHOUT_SCHEME.test(source) &&
    !(await isLocalCloneSource(resolve(destination, source)))
  return cloneUrlFromForgePage(isWebAddress ? `https://${source}` : source)
}

async function isLocalCloneSource(path: string): Promise<boolean> {
  // Looking inside a stopped WSL distro would start it.
  if (await blockedWslDistroForPath(path)) {
    return false
  }
  // Git also finds a bare repository at `<path>.git`.
  return lstat(path)
    .catch(() => lstat(`${path}.git`))
    .then(
      () => true,
      () => false
    )
}

function cloneUrlFromForgePage(url: string): string {
  const page =
    GITHUB_PAGE_URL.exec(url) ??
    GITLAB_PAGE_URL.exec(url) ??
    GITLAB_PROJECT_ROOT_URL.exec(url) ??
    AZURE_DEVOPS_PAGE_URL.exec(url) ??
    BITBUCKET_OR_CODEBERG_PAGE_URL.exec(url)
  return page?.[1] ?? url
}

// Git clone flags that never change which repository is fetched; the value says whether one follows.
const DROPPABLE_GIT_CLONE_FLAGS = new Map<string, boolean>([
  ['--depth', true],
  ['--filter', true],
  ['--jobs', true],
  ['-j', true],
  ['--shallow-since', true],
  ['--shallow-exclude', true],
  ['--recurse-submodules', false],
  ['--recursive', false],
  ['--shallow-submodules', false],
  ['--no-shallow-submodules', false],
  ['--remote-submodules', false],
  ['--single-branch', false],
  ['--no-single-branch', false],
  ['--no-tags', false],
  ['--quiet', false],
  ['-q', false],
  ['--verbose', false],
  ['-v', false],
  ['--progress', false]
])

const GH_SEGMENT = /^[\w.-]+$/
const GH_HOST = /^[a-z\d.-]+(?::\d+)?$/i

function refusePastedClone(reason: string): never {
  throw new Error(`${reason} Paste only the repository address, or remove it from the command.`)
}

/** Splits on whitespace and strips quotes; backslashes stay literal so Windows paths survive. */
function splitPastedCommand(text: string): string[] {
  const tokens: string[] = []
  for (const match of text.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) {
    const token = match[1] ?? match[2] ?? match[3]
    if (/["']/.test(token)) {
      refusePastedClone('The pasted clone command has unbalanced quotes.')
    }
    tokens.push(token)
  }
  return tokens
}

/** Consumes git clone flags from tokens[i], returning the next index, or refuses a flag that matters. */
function skipDroppableGitFlag(tokens: string[], i: number): number {
  const token = tokens[i]
  const eq = token.indexOf('=')
  const name = token.startsWith('--') && eq > 0 ? token.slice(0, eq) : token
  const takesValue = DROPPABLE_GIT_CLONE_FLAGS.get(name)
  if (takesValue === undefined || (eq > 0 && !takesValue && name !== '--recurse-submodules')) {
    refusePastedClone(`The pasted clone command uses "${name}", which changes what is cloned.`)
  }
  if (takesValue && eq === -1) {
    if (i + 1 >= tokens.length) {
      refusePastedClone(`The pasted clone command gives "${name}" no value.`)
    }
    return i + 2
  }
  return i + 1
}

function collectGitCloneOperands(tokens: string[], start: number, flagsAllowed: boolean): string[] {
  const operands: string[] = []
  let onlyOperands = !flagsAllowed
  for (let i = start; i < tokens.length;) {
    const token = tokens[i]
    if (!onlyOperands && token === '--') {
      onlyOperands = true
      i++
    } else if (!onlyOperands && token.startsWith('-')) {
      i = skipDroppableGitFlag(tokens, i)
    } else {
      operands.push(token)
      i++
    }
  }
  return operands
}

function githubCloneUrl(repo: string): string {
  if (repo.includes('://') || /^[^@/\s]+@[^:/\s]+:/.test(repo)) {
    return repo
  }
  const parts = repo.split('/')
  const [host, owner, name] = parts.length === 3 ? parts : ['github.com', ...parts]
  if (parts.length < 2 || parts.length > 3 || !GH_HOST.test(host)) {
    refusePastedClone(`The pasted gh command names "${repo}" without an owner.`)
  }
  if (!GH_SEGMENT.test(owner) || !GH_SEGMENT.test(name)) {
    refusePastedClone(`The pasted gh command names an invalid repository "${repo}".`)
  }
  return `https://${host}/${owner}/${name.replace(/\.git$/i, '')}.git`
}

/** The clone source in a pasted `git clone` or `gh repo clone` command; other text is unchanged.
 *  Refuses rather than drops anything that would change which repository or checkout results. */
export function cloneSourceFromPastedCommand(text: string): string {
  const command = text.trim().replace(/^\$\s+/, '')
  const isGit = /^git\s+clone(?:\s|$)/.test(command)
  const isGh = /^gh\s+repo\s+clone(?:\s|$)/.test(command)
  if (!isGit && !isGh) {
    return text
  }
  const operator = /&&|\|\||[;&|`<>\n\r]|\$/.exec(command)
  if (operator) {
    refusePastedClone(`The pasted clone command contains the shell operator "${operator[0]}".`)
  }
  const tokens = splitPastedCommand(command)
  let operands: string[]
  if (isGit) {
    operands = collectGitCloneOperands(tokens, 2, true)
  } else {
    const separator = tokens.indexOf('--', 3)
    const ghArgs = tokens.slice(3, separator === -1 ? undefined : separator)
    const ghFlag = ghArgs.find((token) => token.startsWith('-'))
    if (ghFlag) {
      refusePastedClone(`The pasted gh command uses "${ghFlag}", which changes what is cloned.`)
    }
    // Everything after gh's `--` goes to git clone, where only droppable flags may appear.
    if (separator !== -1 && collectGitCloneOperands(tokens, separator + 1, true).length > 0) {
      refusePastedClone('The pasted gh command passes extra arguments to git.')
    }
    operands = ghArgs
  }
  if (operands.length === 0) {
    refusePastedClone('The pasted clone command names no repository.')
  }
  if (operands.length > 2) {
    refusePastedClone('The pasted clone command names more than one repository.')
  }
  const source = operands[0]
  if (source.startsWith('-')) {
    refusePastedClone(`The pasted clone command's repository "${source}" looks like an option.`)
  }
  return isGh ? githubCloneUrl(source) : source
}

/** Path part of a clone source: scp-style host prefixes removed, URL schemes kept. */
function cloneSourcePath(url: string): { path: string; windows: boolean } {
  if (/^[A-Za-z]:[\\/]/.test(url) || url.startsWith('\\\\')) {
    return { path: url.replace(/\.git[\\/]*$/, ''), windows: true }
  }
  const source = url.replace(/\.git\/*$/, '')
  const scpPath = !source.includes('://')
    ? source.match(/^(?:[^@/:]+@)?(?:\[[^\]]+\]|[^:/\s]+):(.+)$/)?.[1]
    : undefined
  return { path: scpPath ?? source, windows: false }
}

function assertCloneFolderName(name: string, message: string): string {
  if (!name || name === '.' || name === '..' || name.includes('/') || name.includes('\\')) {
    throw new Error(message)
  }
  return name
}

export function deriveCloneRepoNameFromUrl(url: string): string {
  // Reject dot destinations before cleanup could remove a parent or unrelated folder.
  const { path, windows } = cloneSourcePath(url)
  const repoName = windows ? win32.basename(path) : posix.basename(path)
  return assertCloneFolderName(repoName, 'Invalid repository name derived from URL')
}

/** The segment above the repository (GitHub owner, GitLab group), or null when there is none. */
export function deriveCloneOwnerFromUrl(url: string): string | null {
  const { path, windows } = cloneSourcePath(url)
  const pathOps = windows ? win32 : posix
  const repoPath = windows ? path : path.replace(/^[a-z][\w+.-]*:\/\/[^/]*/i, '')
  const parentPath = pathOps.dirname(repoPath)
  // Azure DevOps URL remotes (https or on-prem ssh://) put a `_git` route marker between the project
  // and the repository; a local or scp path's real `_git` folder stays the owner.
  const underGitMarker = repoPath !== path && posix.basename(parentPath).toLowerCase() === '_git'
  const owner = pathOps.basename(underGitMarker ? posix.dirname(parentPath) : parentPath)
  return owner && owner !== '.' && owner !== '..' && !owner.includes(':') ? owner : null
}

export function deriveValidatedClonePath(args: {
  url: string
  destination: string
  folderName?: string
}): string {
  const destination = withoutWin32Namespace(args.destination)
  if (
    !destination ||
    !isAbsolute(destination) ||
    (process.platform !== 'win32' && isWindowsAbsolutePathLike(destination))
  ) {
    throw new Error('Clone destination must be an absolute path')
  }

  const requestedFolderName = args.folderName?.trim()
  const repoName = requestedFolderName
    ? assertCloneFolderName(requestedFolderName, 'Invalid clone folder name')
    : deriveCloneRepoNameFromUrl(args.url)

  const clonePath = join(destination, repoName)
  const resolvedDestination = resolve(destination)
  const resolvedClonePath = resolve(clonePath)
  const pathFromDestination = relative(resolvedDestination, resolvedClonePath)
  if (
    pathFromDestination === '' ||
    pathFromDestination === '..' ||
    pathFromDestination.startsWith(`..${sep}`) ||
    isAbsolute(pathFromDestination)
  ) {
    throw new Error('Clone path must be inside the destination directory')
  }

  return clonePath
}

/** Git-registered projects save Git's resolved checkout path, so a folder reached through a
 *  symlink matches by its resolved spelling as well as the typed one. */
export async function getSavedProjectPathKeys(path: string): Promise<string[]> {
  // A clone target may not exist yet (or was deleted); its existing ancestors still resolve.
  const resolved = await resolveCreatePathAlias(path)
  return [...new Set([getClonePathComparisonKey(path), getClonePathComparisonKey(resolved)])]
}

export function getClonePathComparisonKey(rawClonePath: string): string {
  // A project saved namespaced before create/clone canonicalisation still matches its plain spelling.
  const clonePath = withoutWin32Namespace(rawClonePath)
  const resolvedClonePath = isWindowsAbsolutePathLike(clonePath) ? clonePath : resolve(clonePath)
  const normalized = normalizeRuntimePathSeparators(resolvedClonePath)
  const wslUncMatch = normalized.match(/^\/\/(?:wsl\.localhost|wsl\$)\/([^/]+)(\/.*)?$/i)
  if (wslUncMatch) {
    // WSL paths stay case-sensitive after the UNC server/distro prefix.
    const linuxPath = (wslUncMatch[2] ?? '').replace(/\/+$/, '')
    return `//wsl/${wslUncMatch[1].toLowerCase()}${linuxPath}`
  }
  return normalizeRuntimePathForComparison(resolvedClonePath)
}

export async function claimCloneTarget(clonePath: string): Promise<ClaimedCloneTarget> {
  try {
    await mkdir(clonePath, { recursive: false })
    return {
      canCleanup: true,
      ownedDirectoryIdentity: cloneDirectoryIdentity(await lstat(clonePath))
    }
  } catch (error) {
    if (hasErrorCode(error, 'EEXIST')) {
      return { canCleanup: false, ownedDirectoryIdentity: null }
    }
    throw error
  }
}

export async function cleanupClaimedCloneTarget(
  clonePath: string,
  claimedTarget: ClaimedCloneTarget,
  strict = false
): Promise<void> {
  if (!claimedTarget.canCleanup || !claimedTarget.ownedDirectoryIdentity) {
    return
  }

  try {
    const currentStats = await lstat(clonePath)
    if (!currentStats.isDirectory()) {
      return
    }
    if (
      !isSameCloneDirectoryIdentity(
        claimedTarget.ownedDirectoryIdentity,
        cloneDirectoryIdentity(currentStats)
      )
    ) {
      return
    }
  } catch (error) {
    if (strict && !isFileMissing(error)) {
      throw error
    }
    return
  }

  const cleanup = rm(clonePath, {
    recursive: true,
    force: true,
    ...(strict ? { maxRetries: 8, retryDelay: 150 } : { maxRetries: 0 })
  })
  await (strict ? cleanup : cleanup.catch(() => {}))
}

function cloneDirectoryIdentity(stats: Stats): CloneDirectoryIdentity {
  // No birthtime: over \\wsl.localhost it changes when Git writes into the folder.
  return { dev: stats.dev, ino: stats.ino }
}

function isSameCloneDirectoryIdentity(
  a: CloneDirectoryIdentity,
  b: CloneDirectoryIdentity
): boolean {
  return a.dev === b.dev && a.ino === b.ino
}
