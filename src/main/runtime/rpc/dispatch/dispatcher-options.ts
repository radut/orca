import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcAnyMethodDeclaration } from '../core'
import type { LazyRpcMethodGroup } from '../lazy-rpc-method-group'
import type { RpcCallerScope } from '../callers/rpc-caller-scope'

export type DispatcherOptions = {
  runtime: OrcaRuntimeService
  methods: readonly RpcAnyMethodDeclaration[]
  /** Optional lazy method groups loaded on first dispatch of a matching method name. */
  lazyGroups?: readonly LazyRpcMethodGroup[]
  /** Pins every call to this scope, for in-process bridges that relay a non-owner caller. */
  callerScope?: RpcCallerScope
}
