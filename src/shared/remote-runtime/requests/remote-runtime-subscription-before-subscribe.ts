/** Runs the caller's step between authentication and the subscribe request. Either outcome counts only while the
 *  dial is still live: the request is sent then, and a failed step fails the dial with the step's own error. */
export function runBeforeSubscribe(
  step: () => unknown,
  handlers: { live: () => boolean; send: () => void; fail: (error: unknown) => void }
): void {
  void Promise.resolve()
    .then(step)
    .then(
      () => handlers.live() && handlers.send(),
      (error: unknown) => handlers.live() && handlers.fail(error)
    )
}
