/** Main-process defines for what a release pipeline published with this version; empty in other builds. */
export function workerPoolReleaseDefines(
  env: NodeJS.ProcessEnv = process.env
): Record<string, string> {
  return {
    // The worker image built with this version.
    ORCA_DEFAULT_WORKER_IMAGE: JSON.stringify(env.ORCA_DEFAULT_WORKER_IMAGE ?? ''),
    // The oci:// worker pool chart published at this version.
    ORCA_DEFAULT_WORKER_CHART: JSON.stringify(env.ORCA_DEFAULT_WORKER_CHART ?? '')
  }
}
