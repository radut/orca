// F2: this computer or a paired Orca host, from the same store `orca environment list` reads.
import { RuntimeClient } from '../../runtime/client'
import { getDefaultUserDataPath } from '../../runtime/profile/metadata'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { cleanLine } from '../render/tui-text-sanitize'
import type { TuiApp } from '../tui-app'
import { errorMessage } from '../../../shared/errors/error-message'

const LOCAL = 'local'
export const LOCAL_HOST_LABEL = 'this computer'

/** The paired host's saved name, so the bar names the host the way `orca environment list` does. */
export async function hostLabelFor(selector: string | null): Promise<string> {
  if (!selector) {
    return LOCAL_HOST_LABEL
  }
  const environments = await listEnvironments(getDefaultUserDataPath()).catch(() => [])
  const match = environments.find(
    (environment) => environment.id === selector || environment.name === selector
  )
  return cleanLine(match?.name ?? selector)
}

export async function openHostPicker(app: TuiApp): Promise<void> {
  let environments: { id: string; name: string }[]
  try {
    environments = await listEnvironments(getDefaultUserDataPath())
  } catch (error) {
    app.notify(`Could not read paired hosts: ${errorMessage(error)}`, 'error')
    return
  }
  const current = app.client.isRemote ? app.client.environmentSelector : LOCAL
  const choices = [
    { label: LOCAL_HOST_LABEL, value: LOCAL },
    ...environments.map((environment) => ({
      label: cleanLine(environment.name),
      value: environment.id
    }))
  ]
  app.openDialog({
    kind: 'choose',
    title: 'Switch host',
    choices,
    selected: Math.max(
      0,
      choices.findIndex((choice) => choice.value === current)
    ),
    onChoose: (value) => {
      const label = choices.find((choice) => choice.value === value)?.label ?? value
      // The same construction `orca --environment <id>` uses; null keeps ambient selections out.
      const client = new RuntimeClient(undefined, undefined, null, value === LOCAL ? null : value)
      app.switchHost(client, label)
    }
  })
}
