import type { IPtyProvider } from '../../../providers/pty/provider-contract'

type VerifiedRoutes = {
  getRouteIncarnation(sessionId: string): string | undefined
  getVerifiedRoute(sessionId: string): IPtyProvider | undefined
}

export function hasProvenWslPtyRoute(
  routes: VerifiedRoutes,
  sessionId: string,
  expectedIncarnationId?: string
): boolean {
  const incarnation = routes.getRouteIncarnation(sessionId)
  return (
    (expectedIncarnationId === undefined ||
      incarnation === undefined ||
      expectedIncarnationId === incarnation) &&
    routes
      .getVerifiedRoute(sessionId)
      ?.hasProvenWslPty?.(sessionId, expectedIncarnationId ?? incarnation) === true
  )
}
