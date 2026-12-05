import { gitExecFileAsync } from '../../git/command-runner/git-exec-file'

/**
 * Checkouts Space reads may be nobody's: their repo config must not run programs. Command-line
 * config wins over repo config, and it reaches git's child processes too.
 */
const SAFE_CONFIG = [
  'core.fsmonitor=false',
  'core.hooksPath=/dev/null',
  'core.pager=cat',
  'core.sshCommand=',
  'core.askPass=',
  'diff.external=',
  'credential.helper=',
  'protocol.allow=never'
]

/** The process env without inherited GIT_* routing (GIT_DIR, GIT_WORK_TREE, …) and no system config. */
export function spaceReclaimGitEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(env)) {
    if (!key.toUpperCase().startsWith('GIT_')) {
      clean[key] = value
    }
  }
  clean.GIT_CONFIG_NOSYSTEM = '1'
  return clean
}

function configArgs(entries: readonly string[]): string[] {
  return entries.flatMap((entry) => ['-c', entry])
}

const DRIVER_KEY = /^filter\.(.+)\.(?:clean|smudge|process|required)$/i

/** Every filter driver the checkout's config names, emptied so status cannot run it. */
async function filterOverrides(cwd: string, signal?: AbortSignal): Promise<string[]> {
  const result = await gitExecFileAsync(
    [...configArgs(SAFE_CONFIG), 'config', '--get-regexp', '^filter\\.'],
    { cwd, signal, env: spaceReclaimGitEnv() }
  ).catch((error: unknown) => {
    // Exit 1 means no key matched; anything else is a failure the caller must see.
    if (error && typeof error === 'object' && 'code' in error && error.code === 1) {
      return { stdout: '' }
    }
    throw error
  })
  const names = new Set<string>()
  for (const line of result.stdout.split('\n')) {
    const key = line.split(/\s/, 1)[0] ?? ''
    const match = DRIVER_KEY.exec(key)
    if (match) {
      names.add(match[1])
    }
  }
  return [...names].flatMap((name) => [
    `filter.${name}.clean=`,
    `filter.${name}.smudge=`,
    `filter.${name}.process=`,
    `filter.${name}.required=false`
  ])
}

/** Runs git in a checkout Orca may not own, with every config-driven program turned off. */
export async function runSpaceReclaimGit(
  args: readonly string[],
  cwd: string,
  signal?: AbortSignal
): Promise<{ stdout: string }> {
  const filters = await filterOverrides(cwd, signal)
  return gitExecFileAsync(
    [...configArgs([...SAFE_CONFIG, ...filters]), '--no-optional-locks', ...args],
    { cwd, signal, env: spaceReclaimGitEnv() }
  )
}
