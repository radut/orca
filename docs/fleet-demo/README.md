# Fleet demo media

Screenshots and a short GIF for the worker fleet issue and draft PR. All data is made up: hosts `build-vm-1`, `build-vm-2`, `gpu-box`, pool `k8s-demo`, addresses from documentation ranges (`203.0.113.0/24`), `example.com` registries.

| File | Shows |
| --- | --- |
| `fleet-tour.gif` | Fleet hosts, a queued worker move, placement `--explain`, a pool card |
| `fleet-tree.png` (`-light`) | Fleet page: coordinator, VMs, a Kubernetes pool and the workers on each |
| `worker-move.png` (`-light`) | A worker queued to move to another host after its turn |
| `placement-explain.png` | `worker-start --spread all --count 4 --explain` output from the placement planner |
| `pool-card.png` (`-light`) | An on-demand Kubernetes pool with its Helm install command (link masked) |
| `host-usage.png` | Status-bar host usage across VMs and a pool |
