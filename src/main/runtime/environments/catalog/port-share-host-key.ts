// Read by port sharing, set by the RPC server that owns the pairing key; kept here so orcad need not import ports.
let readHostKey: () => string | null = () => null

/** The RPC server owns the pairing key that names this host in a link. */
export function setPortShareHostKey(read: () => string | null): void {
  readHostKey = read
}

export function portShareHostKey(): string | null {
  return readHostKey()
}
