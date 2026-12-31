import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { OptionalString } from '../rpc-param-primitives'

/** Absent path reads Vibe Kanban's default database location on the host. */
export const VibeKanbanImportSource = lazyZodSchema(() =>
  z.object({
    databasePath: OptionalString
  })
)
