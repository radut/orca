import { homedir } from 'node:os'
import { join } from 'node:path'

const DATABASE_FILE = 'db.v2.sqlite'

/** Vibe Kanban's `ProjectDirs::from("ai", "bloop", "vibe-kanban").data_dir()` on this host. */
export function defaultVibeKanbanDatabasePath(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir()
): string {
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'ai.bloop.vibe-kanban', DATABASE_FILE)
  }
  if (platform === 'win32') {
    const roaming = env.APPDATA || join(home, 'AppData', 'Roaming')
    return join(roaming, 'bloop', 'vibe-kanban', 'data', DATABASE_FILE)
  }
  const dataHome = env.XDG_DATA_HOME?.startsWith('/')
    ? env.XDG_DATA_HOME
    : join(home, '.local', 'share')
  return join(dataHome, 'vibe-kanban', DATABASE_FILE)
}
