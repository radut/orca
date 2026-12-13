export class ClaudeControlRequestError extends Error {
  constructor(
    readonly subtype: string,
    message: string,
    options?: ErrorOptions
  ) {
    super(message, options)
    this.name = 'ClaudeControlRequestError'
  }
}

export const missingClaudeControl = (subtype: string): Promise<never> =>
  Promise.reject(new ClaudeControlRequestError(subtype, `this SDK exposes no ${subtype} request`))
