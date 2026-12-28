import { orcaArgvBeforeSecretCommand } from './secrets/secret-request-argv'

/** The argv the command parser reads: a lone URL opens it, and a secret request's command stays out. */
export function cliCommandArgv(argv: string[]): string[] {
  // Why: tools that use orca as BROWSER run it with the URL as the only argument (#21956).
  const commandArgv =
    argv.length === 1 && /^https?:\/\//i.test(argv[0]) ? ['open-url', '--url', argv[0]] : argv
  return orcaArgvBeforeSecretCommand(commandArgv)
}
