import { describe, expect, it } from 'vitest'
import { mergeTurnUndoText, planTurnUndo, type TurnUndoSide } from './turn-undo-plan'

const file = (text: string): TurnUndoSide => ({
  kind: 'file',
  bytes: Buffer.from(text),
  executable: false
})

describe('turn undo never overwrites a later change', () => {
  it('puts back only the turn’s lines when a later edit sits elsewhere', () => {
    const before = 'a\nb\nc\nd\ne\nf\n'
    const after = 'a\nB\nc\nd\ne\nf\n'
    const later = 'a\nB\nc\nd\ne\nF\n'
    expect(
      mergeTurnUndoText(Buffer.from(after), Buffer.from(later), Buffer.from(before))?.toString()
    ).toBe('a\nb\nc\nd\ne\nF\n')
  })

  it('leaves a file alone when a later edit touches or borders the turn’s lines', () => {
    const before = 'a\nb\nc\nd\n'
    const after = 'a\nB\nc\nd\n'
    expect(
      mergeTurnUndoText(Buffer.from(after), Buffer.from('a\nB2\nc\nd\n'), Buffer.from(before))
    ).toBeNull()
    expect(
      mergeTurnUndoText(Buffer.from(after), Buffer.from('a\nB\nC\nd\n'), Buffer.from(before))
    ).toBeNull()
    expect(planTurnUndo(file(before), file(after), file('a\nB\nC\nd\n'))).toEqual({
      kind: 'skip',
      reason: 'changed-since'
    })
  })

  it('removes a file the turn created only while it is unchanged since', () => {
    const created = file('new\n')
    expect(planTurnUndo({ kind: 'missing' }, created, created)).toMatchObject({ kind: 'delete' })
    expect(planTurnUndo({ kind: 'missing' }, created, file('new\nmine\n'))).toEqual({
      kind: 'skip',
      reason: 'changed-since'
    })
  })

  it('brings back a deleted file only while nothing took its place', () => {
    const old = file('old\n')
    expect(planTurnUndo(old, { kind: 'missing' }, { kind: 'missing' })).toMatchObject({
      kind: 'write',
      action: 'restore'
    })
    expect(planTurnUndo(old, { kind: 'missing' }, file('other\n'))).toEqual({
      kind: 'skip',
      reason: 'exists-again'
    })
  })
})
