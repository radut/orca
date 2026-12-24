#!/usr/bin/env bash
# helm lint + the golden render of the worker pool chart; --update rewrites the golden after an intended change.
set -euo pipefail
chart="$(cd "$(dirname "$0")/../../../resources/fleet/worker-pool-chart" && pwd)"
golden="$chart/ci/golden-render.yaml"
values="$chart/ci/golden-values.yaml"
helm lint --strict "$chart" -f "$values"
rendered="$(helm template example "$chart" --namespace workers -f "$values")"
if [ "${1:-}" = "--update" ]; then
  printf '%s\n' "$rendered" >"$golden"
  echo "updated $golden"
  exit 0
fi
if ! diff -u "$golden" <(printf '%s\n' "$rendered"); then
  echo "The rendered chart differs from ci/golden-render.yaml; run $0 --update if the change is intended." >&2
  exit 1
fi
# Refusals that keep the link and tags out: a tag instead of a digest must not render.
if helm template example "$chart" -f "$values" --set image.digest=latest >/dev/null 2>&1; then
  echo "a tag-only image rendered" >&2
  exit 1
fi
echo "worker pool chart: lint and golden render OK"
