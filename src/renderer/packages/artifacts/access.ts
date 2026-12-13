import { artifactPanelStore } from '@/stores/artifactPanelStore'
import type { ArtifactsAccess } from '../model-calls/toolsets/artifacts'
export { coreEnabled } from './enabled'
import { changeArtifact, createArtifact, listArtifacts } from './store'

export function artifactsAccessFor(sessionId: string): ArtifactsAccess {
  return {
    list: () => listArtifacts(sessionId),
    create: (input) => createArtifact(sessionId, input),
    change: (id, change) => changeArtifact(sessionId, id, change),
    shown: (artifact) => artifactPanelStore.getState().show(sessionId, artifact.id),
  }
}
