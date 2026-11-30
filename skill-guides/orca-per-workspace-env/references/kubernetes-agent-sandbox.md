# Kubernetes with agent-sandbox

Load this when the environment is a pod on a Kubernetes cluster. The full example (SandboxTemplate,
RBAC, the `k8s-sandbox.sh` recipe and worker pools) is the docs page "Run workers on Kubernetes"
(`docs/site/content/docs/recipes/kubernetes-workers.mdx`); adapt it instead of writing a new one.

- Use kubernetes-sigs/agent-sandbox: a `SandboxClaim` against a `SandboxWarmPool` gives one pod plus
  a persistent volume per instance. Name the claim from `ORCA_VM_INSTANCE_ID` (lowercase, `[a-z0-9-]`,
  63 characters) so `create` is idempotent.
- The pod runs `orca-ide serve --bind 0.0.0.0 --port 6768 --pairing-address "$POD_IP" --no-pairing`;
  `create` and `resume` ask it for a link with `kubectl exec <pod> -- orca-ide pair --address <pod IP> --json`
  and print `.result.pairingUrl` as `connection.pairingCode` with `connection.type:"orca-server"`.
- Set `ORCA_INSTANCE_ID` from the pod name (stable across suspend and resume for a sandbox) and keep
  Orca's user data on the volume; never bake an Orca identity into the image.
- `suspend` patches `spec.operatingMode: Suspended` (pod deleted, volume kept); `resume` patches
  `Running`, waits for Ready and prints a fresh link because the pod IP changes. `destroy` deletes the
  claim. Store the claim and sandbox names in `userData` and read them back from the stdin payload.
- Exit 75 from `create` or `resume` when the namespace quota or the scheduler has no room; Orca worker
  pools queue the start instead of failing it.
- The coordinator needs a kubeconfig for a service account scoped to the namespace, and network reach to
  pod IPs on 6768. Let agent logins live on the volume, written once per pod, never a read-only Secret
  mount of a refreshable login.
