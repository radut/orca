{{- define "orca-worker-pool.name" -}}orca-worker{{- end -}}

{{- define "orca-worker-pool.fullname" -}}
{{- if contains .Values.pool.name .Release.Name -}}
{{- .Release.Name | trunc 52 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name (required "pool.name is required" .Values.pool.name) | trunc 52 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "orca-worker-pool.selectorLabels" -}}
app.kubernetes.io/name: {{ include "orca-worker-pool.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "orca-worker-pool.labels" -}}
{{ include "orca-worker-pool.selectorLabels" . }}
app.kubernetes.io/part-of: {{ required "pool.name is required" .Values.pool.name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
{{- end -}}

{{- define "orca-worker-pool.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (include "orca-worker-pool.fullname" .) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "default" .Values.serviceAccount.name -}}
{{- end -}}
{{- end -}}

{{- define "orca-worker-pool.joinSecret" -}}
{{- default (printf "%s-join" .Values.pool.name) .Values.join.existingSecret -}}
{{- end -}}

{{- define "orca-worker-pool.image" -}}
{{- $digest := required "image.digest is required" .Values.image.digest -}}
{{- if not (regexMatch "^sha256:[0-9a-f]{64}$" $digest) -}}
{{- fail "image.digest must be sha256:<64 hex>; tags are refused" -}}
{{- end -}}
{{- printf "%s@%s" (required "image.repository is required" .Values.image.repository) $digest -}}
{{- end -}}

{{- define "orca-worker-pool.coordinatorCIDR" -}}
{{- if .Values.networkPolicy.coordinatorCIDR -}}
{{- .Values.networkPolicy.coordinatorCIDR -}}
{{- else if regexMatch "^[0-9]{1,3}(\\.[0-9]{1,3}){3}$" .Values.coordinator.address -}}
{{- printf "%s/32" .Values.coordinator.address -}}
{{- else -}}
{{- fail "networkPolicy.coordinatorCIDR is required when coordinator.address is not an IPv4 address" -}}
{{- end -}}
{{- end -}}

{{- define "orca-worker-pool.probe" -}}
- node
- -e
- {{ printf "const s = require(\"node:net\").connect(%v, \"127.0.0.1\"); s.on(\"connect\", () => s.end()); s.on(\"error\", () => process.exit(1));" .Values.serve.port | quote }}
{{- end -}}
