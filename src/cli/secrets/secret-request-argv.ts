/** `orca secret request ... -- <command>`: the command's own words are never Orca flags, so parsing stops at `--`. */
export function orcaArgvBeforeSecretCommand(argv: string[]): string[] {
  const secretAt = argv.findIndex(
    (token, index) => token === 'secret' && argv[index + 1] === 'request'
  )
  const dashesAt = secretAt === -1 ? -1 : argv.indexOf('--', secretAt)
  return dashesAt === -1 ? argv : argv.slice(0, dashesAt)
}
