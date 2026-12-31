import { normalizeJiraQuickFilterState } from '../../../../../shared/jira/jira-quick-filters'
import { JiraQuickFilterStateParam } from '../../../../../shared/rpc-contract/jira/jira-quick-filter-params'
import {
  normalizeJiraSavedFilterState,
  mutateJiraSavedFilterState
} from '../../../../../shared/jira/jira-saved-filters'
import { JiraSavedFilterMutationParam } from '../../../../../shared/rpc-contract/jira/jira-saved-filter-params'
import { defineMethod } from '../../core'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'

/** This client's Jira quick and saved filters, kept in the host's UI state. */
export const CLIENT_JIRA_FILTER_METHODS = [
  defineMethod({
    name: 'ui.getJiraQuickFilters',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: null,
    handler: (_params, { runtime }): RpcResultByMethod['ui.getJiraQuickFilters'] =>
      normalizeJiraQuickFilterState(runtime.parts.commands.getUIState().jiraQuickFilterState)
  }),
  defineMethod({
    name: 'ui.setJiraQuickFilters',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: JiraQuickFilterStateParam,
    handler: (params, { runtime }): RpcResultByMethod['ui.setJiraQuickFilters'] => {
      const state = normalizeJiraQuickFilterState(params)
      runtime.parts.commands.updateUIState({ jiraQuickFilterState: state })
      return state
    }
  }),
  defineMethod({
    name: 'ui.getJiraSavedFilters',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: null,
    handler: (_params, { runtime }): RpcResultByMethod['ui.getJiraSavedFilters'] =>
      normalizeJiraSavedFilterState(runtime.parts.commands.getUIState().jiraSavedFilterState)
  }),
  defineMethod({
    name: 'ui.mutateJiraSavedFilters',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: JiraSavedFilterMutationParam,
    handler: (params, { runtime }): RpcResultByMethod['ui.mutateJiraSavedFilters'] => {
      const state = mutateJiraSavedFilterState(
        runtime.parts.commands.getUIState().jiraSavedFilterState,
        params
      )
      runtime.parts.commands.updateUIState({ jiraSavedFilterState: state })
      return state
    }
  })
]
