import type { WelcomePatch, WelcomeSettingsView } from '@shared/welcome'
import { mergeProviderSettings } from '@/stores/providerSettings'
import { settingsStore } from '@/stores/settingsStore'

/** The settings as the welcome logic needs to see them */
export function currentWelcomeView(): WelcomeSettingsView {
  const s = settingsStore.getState()
  return {
    providers: s.providers,
    defaultChatModel: s.defaultChatModel,
    threadNamingModel: s.threadNamingModel,
    newChatsWebSearch: s.newChatsWebSearch,
    extension: s.extension,
  }
}

/** Writes what a step decided into the settings, at once (a setup that is closed half way keeps what it did) */
export function applyWelcomePatch(patch: WelcomePatch): void {
  settingsStore.setState((s) => {
    const next: Record<string, unknown> = {}
    if (patch.apiKey) {
      Object.assign(next, mergeProviderSettings(s, patch.apiKey.provider, { apiKey: patch.apiKey.key }))
    }
    if (patch.defaultChatModel) next.defaultChatModel = patch.defaultChatModel
    if (patch.threadNamingModel) next.threadNamingModel = patch.threadNamingModel
    if (patch.newChatsWebSearch !== undefined) next.newChatsWebSearch = patch.newChatsWebSearch
    if (patch.webSearchProvider) {
      next.extension = {
        ...s.extension,
        webSearch: { ...s.extension.webSearch, provider: patch.webSearchProvider },
      }
    }
    return next
  })
}
