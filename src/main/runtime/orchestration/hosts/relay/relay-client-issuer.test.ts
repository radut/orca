import { describe, expect, it } from 'vitest'
import { relayCaSignCommand } from './relay-client-issuer'

describe('relayCaSignCommand', () => {
  it('runs the helper through sudo -n by default', () => {
    expect(relayCaSignCommand('env-1', 3, { ORCA_RELAY_CA_SIGN: '/opt/sign' })).toEqual({
      program: 'sudo',
      args: ['-n', '/opt/sign', 'env-1', '3']
    })
  })

  it('runs the helper itself, without sudo, when ORCA_RELAY_CA_SIGN_SUDO=0', () => {
    expect(
      relayCaSignCommand('env-1', 3, {
        ORCA_RELAY_CA_SIGN: '/opt/sign',
        ORCA_RELAY_CA_SIGN_SUDO: '0'
      })
    ).toEqual({ program: '/opt/sign', args: ['env-1', '3'] })
  })
})
