# Worker image

`.github/workflows/worker-image.yml` builds the Orca worker image from a published `orca-ide` Debian package and a
prebuilt Linux orcad template, pushes it to `ghcr.io/<owner>/orca-worker:<version>`, then packages the worker pool chart
with that image digest and pushes it to `oci://ghcr.io/<owner>/charts`; with `coordinator_chart_sha256` it does the same
for the coordinator chart (`oci://ghcr.io/<owner>/charts/orca-coordinator`, same version and image digest). The run's `worker-image` artifact records the
image digest and the chart reference.

Inputs are the version and the SHA-256 of the three downloads; the download base URL is the repository secret
`WORKER_SOURCE_BASE`. Tags are never replaced.
