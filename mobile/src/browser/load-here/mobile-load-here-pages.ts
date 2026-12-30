// Pages this phone opened with Load here: each holds a desktop's sign-in and closes once the phone leaves it.
const loadHerePageKeys = new Set<string>()

const pageKey = (worktreeId: string, browserPageId: string): string =>
  JSON.stringify([worktreeId, browserPageId])

export function markLoadHerePage(worktreeId: string, browserPageId: string): void {
  loadHerePageKeys.add(pageKey(worktreeId, browserPageId))
}

export function unmarkLoadHerePage(worktreeId: string, browserPageId: string): void {
  loadHerePageKeys.delete(pageKey(worktreeId, browserPageId))
}

/** Older hosts mint their own page id; a Load here mark follows it. */
export function moveLoadHerePage(worktreeId: string, from: string, to: string): void {
  if (loadHerePageKeys.delete(pageKey(worktreeId, from))) {
    loadHerePageKeys.add(pageKey(worktreeId, to))
  }
}

export function isLoadHerePage(worktreeId: string, browserPageId: string | null): boolean {
  return browserPageId !== null && loadHerePageKeys.has(pageKey(worktreeId, browserPageId))
}
