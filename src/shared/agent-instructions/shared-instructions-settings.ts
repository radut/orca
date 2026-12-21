export type SharedInstructionsSettings = {
  /** Whether new agent sessions on this host get `sharedInstructions`; absent means on. */
  sharedInstructionsEnabled?: boolean
  /** The owner's standing instructions for every new agent session this host starts. */
  sharedInstructions?: string
  /** Bots, automations and orchestration workers get them too; absent means on. */
  sharedInstructionsForBots?: boolean
}
