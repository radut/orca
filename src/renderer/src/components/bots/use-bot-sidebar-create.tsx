import React, { useState } from 'react'
import { LazyImportBotDialog, LazyNewBotDialog } from './lazy-bot-dialogs'
import { useRemovedHostBots } from './host-bot-history/HostBotHistoryDialog'

/** The Bots header's "+" menu and the dialogs it opens: a new bot, an import, or a bot kept from a
 *  removed fleet host. */
export function useBotSidebarCreate(onOpenBot: () => void): {
  newMenuOpen: boolean
  closeNewMenu: () => void
  onNewMenuOpenChange: (open: boolean) => void
  openNewBot: () => void
  openImport: () => void
  openFromRemovedHost: (() => void) | undefined
  dialogs: React.ReactNode
} {
  const [newBotOpen, setNewBotOpen] = useState(false)
  const [newMenuOpen, setNewMenuOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const removedHostBots = useRemovedHostBots()
  const openImport = (): void => setImportOpen(true)
  return {
    newMenuOpen,
    closeNewMenu: () => setNewMenuOpen(false),
    onNewMenuOpenChange: (open) => {
      removedHostBots.onMenuOpenChange(open)
      setNewMenuOpen(open)
    },
    openNewBot: () => {
      setNewMenuOpen(false)
      setNewBotOpen(true)
    },
    openImport,
    openFromRemovedHost: removedHostBots.open,
    dialogs: (
      <>
        {newBotOpen ? (
          <LazyNewBotDialog
            open={newBotOpen}
            onOpenChange={setNewBotOpen}
            onCreated={onOpenBot}
            onImport={openImport}
          />
        ) : null}
        {removedHostBots.dialog}
        {importOpen ? (
          <LazyImportBotDialog
            open={importOpen}
            onOpenChange={setImportOpen}
            onCreated={onOpenBot}
          />
        ) : null}
      </>
    )
  }
}
