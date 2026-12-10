import { describe, expect, it } from 'vitest'
import { defaultHostSettings, type HostLeaseState } from './host-registry-contract'
import { placeOnHosts, type PlacementCandidate } from './host-placement'
import { parseHostSelector } from './host-selector'

function host(
  environmentId: string,
  leaseState: HostLeaseState | null,
  extra: Partial<PlacementCandidate> = {}
): PlacementCandidate {
  return {
    ...defaultHostSettings(environmentId),
    environmentId,
    name: environmentId,
    facts: null,
    leaseState,
    load: 0,
    identityChangedAt: null,
    probeError: null,
    logins: null,
    ...extra
  }
}

describe('parseHostSelector', () => {
  it('reads names, any, and key=value terms', () => {
    expect(parseHostSelector('box-1')).toEqual({ kind: 'host', name: 'box-1' })
    expect(parseHostSelector('any')).toEqual({ kind: 'any' })
    expect(parseHostSelector('pool=home,os=macos,label=gpu=yes')).toEqual({
      kind: 'match',
      conditions: [
        { kind: 'pool', value: 'home' },
        { kind: 'os', value: 'darwin' },
        { kind: 'label', key: 'gpu', value: 'yes' }
      ]
    })
    expect(() => parseHostSelector('zone=eu')).toThrow(/Unknown selector/)
    expect(() => parseHostSelector('pool=home,box')).toThrow(/key=value/)
    expect(() => parseHostSelector('label=gpu')).toThrow(/key=value/)
  })
})

describe('placeOnHosts', () => {
  const home = { labels: { pool: 'home' } }

  it('places only on live hosts and says why the others were refused', () => {
    const verdict = placeOnHosts(
      [
        host('a', 'suspect', home),
        host('b', 'away', home),
        host('c', 'left', home),
        host('d', 'lost', home)
      ],
      { selector: parseHostSelector('pool=home'), weight: 'heavy' }
    )
    expect(verdict).toMatchObject({
      ok: false,
      reason:
        'No host can take heavy work for --on pool=home: a is suspect; b is away; c is left; d is lost.'
    })
    const live = placeOnHosts([host('a', 'suspect', home), host('e', 'live', home)], {
      selector: parseHostSelector('pool=home'),
      weight: 'heavy'
    })
    expect(live.ok && live.ordered.map((h) => h.name)).toEqual(['e'])
  })

  it('sends nothing to a host the owner is draining', () => {
    const verdict = placeOnHosts([host('a', 'live', { draining: true })], {
      selector: { kind: 'any' },
      weight: 'light'
    })
    expect(verdict).toMatchObject({ ok: false })
    expect(!verdict.ok && verdict.reason).toContain('a is draining')
  })

  it('never puts heavy work on the coordinator, and prefers other hosts for light work', () => {
    const coordinator = host('local', null)
    expect(placeOnHosts([coordinator], { selector: { kind: 'any' }, weight: 'heavy' }).ok).toBe(
      false
    )
    const light = placeOnHosts([coordinator, host('b', 'live', { load: 0 })], {
      selector: { kind: 'any' },
      weight: 'light'
    })
    expect(light.ok && light.ordered.map((h) => h.name)).toEqual(['b', 'local'])
  })

  it('skips full, silent and excluded hosts and orders the rest by load', () => {
    const verdict = placeOnHosts(
      [
        host('full', 'live', { maxWorkers: 2, load: 2 }),
        host('silent', null, { probeError: 'timed out' }),
        host('gone', 'live'),
        host('busy', 'live', { load: 3, maxWorkers: 5 }),
        host('idle', 'live', { load: 1 })
      ],
      { selector: { kind: 'any' }, weight: 'heavy', exclude: ['gone'] }
    )
    expect(verdict.ok && verdict.ordered.map((h) => h.name)).toEqual(['idle', 'busy'])
  })

  it('runs an agent only where its CLI and a login of its own are, shared with no other host', () => {
    const facts = {
      os: 'linux',
      appVersion: null,
      machineName: null,
      installationId: null,
      agents: ['claude'],
      observedAt: '2026-11-30T00:00:00Z'
    }
    const login = (key: string) => [{ agent: 'claude', key }]
    const verdict = placeOnHosts(
      [
        host('nocli', 'live', { facts: { ...facts, agents: ['codex'] }, logins: login('n') }),
        host('unknown', 'live', { logins: login('u') }),
        host('nologin', 'live', { facts, logins: [] }),
        host('vmshared', 'live', { facts, logins: login('vm') }),
        host('pair-a', 'live', { facts, logins: login('p') }),
        host('pair-b', 'live', { facts, logins: login('p') }),
        host('own', 'live', { facts, logins: login('o') })
      ],
      {
        selector: { kind: 'any' },
        weight: 'heavy',
        agent: 'claude',
        coordinatorLogins: login('vm')
      }
    )
    expect(verdict.ok && verdict.ordered.map((h) => h.name)).toEqual(['own'])
    const none = placeOnHosts([host('pair-a', 'live', { facts, logins: login('p') })], {
      selector: { kind: 'any' },
      weight: 'heavy',
      agent: 'claude',
      coordinatorLogins: login('p')
    })
    expect(none).toMatchObject({
      ok: false,
      reason:
        'No host can take heavy claude work for --on any: pair-a shares its claude login with local.'
    })
  })
})
