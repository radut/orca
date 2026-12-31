export const CLAUDE_SETTINGS_MASKED_VALUE = '••••••'

const SECRET_NAME =
  /secret|token|passw|pwd|credential|cookie|auth|api[_-]?key|access[_-]?key|private[_-]?key|(^|[_-])key$/i
function looksLikeSecretName(name: string): boolean {
  return SECRET_NAME.test(name)
}

/** Masks every `env` value (they routinely carry keys, headers and URLs with passwords) and strings under secret-looking names. */
export function maskClaudeSettingsSecrets(key: string, value: unknown): unknown {
  if (key === 'env' && isPlainObject(value)) {
    return Object.fromEntries(
      Object.keys(value).map((name) => [name, CLAUDE_SETTINGS_MASKED_VALUE])
    )
  }
  return maskNested(key, value)
}

function maskNested(key: string, value: unknown): unknown {
  if (typeof value === 'string') {
    return looksLikeSecretName(key) ? CLAUDE_SETTINGS_MASKED_VALUE : value
  }
  if (Array.isArray(value)) {
    return value.map((entry) => maskNested(key, entry))
  }
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => [name, maskNested(name, entry)])
    )
  }
  return value
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
