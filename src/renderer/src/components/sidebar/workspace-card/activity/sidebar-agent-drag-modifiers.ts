import type { Modifier } from '@dnd-kit/core'

/** Keeps a dragged agent row in its column, so it never drifts over the editor. */
export const restrictToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 })
