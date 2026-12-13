export type VibeKanbanImportResult = {
  reposAdded: number
  reposExisting: number
  scriptsImported: number
  workspacesShown: number
  cardsUpdated: number
  /** Tasks with no worktree: an Orca card is a workspace, so they aren't imported. */
  unstartedTasks: number
  failures: { path: string; message: string }[]
}
