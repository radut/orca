/** The parsed command: a lone URL opens it, and `orca secret request ... -- <command>` is picked by
 *  the flag-aware parser on the words before the first `--`, so the command's own words are never Orca flags. */
export function parseCliCommand<T extends { commandPath: readonly string[] }>(
  argv: string[],
  parse: (args: string[]) => T
): T {
  // Why: tools that use orca as BROWSER run it with the URL as the only argument (#21956).
  const commandArgv =
    argv.length === 1 && /^https?:\/\//i.test(argv[0]) ? ['open-url', '--url', argv[0]] : argv
  const dashesAt = commandArgv.indexOf('--')
  const head = dashesAt === -1 ? null : parse(commandArgv.slice(0, dashesAt))
  return head?.commandPath.join(' ') === 'secret request' ? head : parse(commandArgv)
}
