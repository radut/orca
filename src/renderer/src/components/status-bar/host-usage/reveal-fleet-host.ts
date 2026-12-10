const REVEAL_TRIES = 30

/** Scrolls the Fleet page to a host's card once the page has rendered it. */
export function revealFleetHost(environmentId: string, tries = REVEAL_TRIES): void {
  window.requestAnimationFrame(() => {
    const card = document.querySelector(`[data-fleet-host="${CSS.escape(environmentId)}"]`)
    if (card) {
      card.scrollIntoView({ block: 'nearest' })
      return
    }
    if (tries > 1) {
      window.setTimeout(() => revealFleetHost(environmentId, tries - 1), 100)
    }
  })
}
