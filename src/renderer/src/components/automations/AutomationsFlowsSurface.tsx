import { useCallback, useEffect, useState } from 'react'
import { RailPageBody, RailPageNotice, RAIL_PAGE_GUTTER_X } from '@/components/rail-page/RailPage'
import { RailPageToolbar } from '@/components/rail-page/RailPageToolbar'
import { FlowsPanel } from '@/components/automations/flows/FlowsPanel'
import { cn } from '@/lib/class-names'
import { subscribeNewFlowRequest, takeNewFlowRequest } from '@/lib/flows/new-flow-request'

/** The Flows tab, beside Automations and Runs. */
export function AutomationsFlowsSurface({
  head,
  tabs,
  toolbarClassName,
  notice
}: {
  head: React.ReactNode
  tabs: React.ReactNode
  toolbarClassName: string
  notice: React.ReactNode
}): React.JSX.Element {
  const [createRequested, setCreateRequested] = useState(takeNewFlowRequest)
  useEffect(
    () =>
      subscribeNewFlowRequest(() => {
        if (takeNewFlowRequest()) {
          setCreateRequested(true)
        }
      }),
    []
  )
  const handled = useCallback(() => setCreateRequested(false), [])
  return (
    <>
      {head}
      <RailPageToolbar start={tabs} className={toolbarClassName} />
      <RailPageNotice>{notice}</RailPageNotice>
      <RailPageBody>
        <div
          className={cn('scrollbar-sleek min-h-0 flex-1 overflow-y-auto pb-10', RAIL_PAGE_GUTTER_X)}
        >
          <FlowsPanel createRequested={createRequested} onCreateHandled={handled} />
        </div>
      </RailPageBody>
    </>
  )
}
