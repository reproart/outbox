import { ModelProviderEnum, ModelProviderType } from '../../types'
import { defineProvider } from '../registry'
import DeepSeek from './models/deepseek'

export const deepseekProvider = defineProvider({
  id: ModelProviderEnum.DeepSeek,
  name: 'DeepSeek',
  type: ModelProviderType.OpenAI,
  modelsDevProviderId: 'deepseek',
  curatedModelIds: ['deepseek-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner'],
  urls: {
    website: 'https://www.deepseek.com/',
  },
  defaultSettings: {
    models: [
      {
        // the fast and cheap one; thinking is on by default, and can be switched off
        modelId: 'deepseek-flash',
        contextWindow: 1_000_000,
        capabilities: ['reasoning', 'tool_use', 'vision'],
      },
      {
        modelId: 'deepseek-v4-pro',
        contextWindow: 1_000_000,
        capabilities: ['reasoning', 'tool_use'],
      },
      // the earlier names, for chats that still use them
      {
        modelId: 'deepseek-chat',
        contextWindow: 128_000,
        capabilities: ['tool_use'],
      },
      {
        modelId: 'deepseek-reasoner',
        contextWindow: 128_000,
        capabilities: ['reasoning', 'tool_use'],
      },
    ],
  },
  createModel: (config) => {
    return new DeepSeek(
      {
        apiKey: config.effectiveApiKey,
        model: config.model,
        temperature: config.settings.temperature,
        topP: config.settings.topP,
        maxOutputTokens: config.settings.maxTokens,
        stream: config.settings.stream,
      },
      config.dependencies
    )
  },
  getDisplayName: (modelId, providerSettings) => {
    return `DeepSeek API (${providerSettings?.models?.find((m) => m.modelId === modelId)?.nickname || modelId})`
  },
})
