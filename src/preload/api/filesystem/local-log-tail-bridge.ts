import { ipcRenderer } from 'electron'
import { subscribeToIpc } from '../subscribe-to-ipc'
import type { LocalLogTailChangedPayload } from '../../../shared/file-content/local-log-tail-types'
import type { LocalLogTailApi } from './local-log-tail-api'

export const localLogTailApi = {
  readLocalLogTail: (args) => ipcRenderer.invoke('fs:readLocalLogTail', args),
  startLocalLogTail: (args) => ipcRenderer.invoke('fs:startLocalLogTail', args),
  stopLocalLogTail: (args) => ipcRenderer.invoke('fs:stopLocalLogTail', args),
  onLocalLogTailChanged: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: LocalLogTailChangedPayload
    ): void => callback(payload)
    return subscribeToIpc('fs:localLogTailChanged', listener)
  }
} satisfies LocalLogTailApi
