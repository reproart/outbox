import { createStore, useStore } from 'zustand'

/**
 * The panel of artifacts next to a chat: which chat and which artifact it shows, and whether it is open.
 * Not saved: a new start has it closed, so the window stays clean.
 */
export const artifactPanelStore = createStore<{
  open: boolean
  sessionId: string | null
  artifactId: string | null
  /** the version looked at, when not the latest; unset follows the newest */
  version: number | null
  show: (sessionId: string, artifactId: string | null) => void
  hide: () => void
  setVersion: (version: number | null) => void
}>((set) => ({
  open: false,
  sessionId: null,
  artifactId: null,
  version: null,
  show: (sessionId, artifactId) =>
    set((s) => ({
      open: true,
      sessionId,
      artifactId,
      version: s.artifactId === artifactId && s.sessionId === sessionId ? s.version : null,
    })),
  hide: () => set({ open: false }),
  setVersion: (version) => set({ version }),
}))

export function useArtifactPanel() {
  return useStore(artifactPanelStore)
}
