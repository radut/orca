import React, { useMemo } from 'react'
import type { AutomationsPageController } from '../use-automations-page-controller'
import { AutomationOwnerConflictNotice } from './AutomationOwnerConflictNotice'

/** The page's owner-conflict notice; recovering clears it, and a retry refreshes the page. */
export function useAutomationOwnerNotice({
  local: { ownerAction, setOwnerAction },
  list: { hostCatalog },
  pageRefresh
}: Pick<AutomationsPageController, 'local' | 'list' | 'pageRefresh'>): React.ReactNode {
  return useMemo(
    () =>
      ownerAction?.notice ? (
        <AutomationOwnerConflictNotice
          notice={ownerAction.notice}
          className="mt-3"
          onRecover={(action) => {
            setOwnerAction(null)
            hostCatalog.recover(action, ownerAction.host)
            if (action === 'retry') {
              void pageRefresh.refresh({ refreshExternalScopeKeys: [] })
            }
          }}
          onDismiss={() => setOwnerAction(null)}
        />
      ) : null,
    [hostCatalog, ownerAction, pageRefresh, setOwnerAction]
  )
}
