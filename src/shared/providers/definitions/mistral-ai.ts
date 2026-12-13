import { ModelProviderEnum, ModelProviderType } from '../../types'
import { defineProvider } from '../registry'
import MistralAI from './models/mistral-ai'

export const mistralAIProvider = defineProvider({
  id: ModelProviderEnum.MistralAI,
  name: 'Mistral AI',
  type: ModelProviderType.OpenAI,
  modelsDevProviderId: 'mistral',
  curatedModelIds: [
    'mistral-large-latest',
    'mistral-small-latest',
    'ministral-14b-latest',
    'ministral-8b-latest',
    'mistral-embed',
  ],
  urls: {
    website: 'https://mistral.ai',
  },
  defaultSettings: {
    apiHost: 'https://api.mistral.ai/v1',
    models: [
      {
        modelId: 'mistral-large-latest',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_048_576,
        maxOutput: 262_144,
      },
      {
        modelId: 'mistral-small-latest',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 262_144,
        maxOutput: 256_000,
      },
      {
        modelId: 'ministral-14b-latest',
        capabilities: ['vision', 'tool_use'],
        contextWindow: 262_144,
        maxOutput: 262_144,
      },
      {
        modelId: 'ministral-8b-latest',
        capabilities: ['vision', 'tool_use'],
        contextWindow: 262_144,
        maxOutput: 262_144,
      },
      {
        modelId: 'mistral-medium-2604',
        nickname: 'Mistral Medium 3.5',
        contextWindow: 128_000,
        capabilities: ['vision', 'reasoning', 'tool_use'],
      },
      {
        modelId: 'mistral-small-2603',
        nickname: 'Mistral Small 4',
        contextWindow: 128_000,
        capabilities: ['vision', 'reasoning', 'tool_use'],
      },
      {
        modelId: 'mistral-large-2512',
        nickname: 'Mistral Large 3',
        contextWindow: 128_000,
        capabilities: ['vision', 'tool_use'],
      },
      {
        modelId: 'pixtral-large-latest',
        contextWindow: 128_000,
        capabilities: ['vision', 'tool_use'],
      },
      {
        modelId: 'codestral-latest',
        contextWindow: 32_000,
        capabilities: [],
      },
      {
        modelId: 'mistral-embed',
        type: 'embedding',
      },
    ],
  },
  createModel: (config) => {
    return new MistralAI(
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
    return `MistralAI (${providerSettings?.models?.find((m) => m.modelId === modelId)?.nickname || modelId})`
  },
})
