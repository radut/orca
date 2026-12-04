// Which profile's writer a run chat close belongs to: a profile switch revokes every close in flight.
import { revokeRunChatClosePublications } from '../runtime/agent-session/agent-session-publication-fence'

export class RunChatWriterGeneration {
  private value = 0

  current(): number {
    return this.value
  }

  profileChanged(): void {
    this.value++
    revokeRunChatClosePublications()
  }
}
