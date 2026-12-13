import { ModelProviderEnum, ModelProviderType } from '../../types'
import { defineProvider } from '../registry'
import VercelAIGateway from './models/vercel-ai-gateway'

export const vercelAIGatewayProvider = defineProvider({
  id: ModelProviderEnum.VercelAIGateway,
  name: 'Vercel AI Gateway',
  type: ModelProviderType.OpenAI,
  curatedModelIds: [
    'anthropic/claude-fable-5.2',
    'anthropic/claude-opus-5.5',
    'anthropic/claude-sonnet-5.5',
    'anthropic/claude-haiku-5.5',
    'openai/gpt-6.3-astra',
    'openai/gpt-6.2-sol',
    'google/gemini-4-neon',
    'google/gemini-3.8-flash',
    'minimax/minimax-m4',
    'moonshotai/kimi-k3.1-pro',
    'deepseek/deepseek-v4.1-flash',
    'alibaba/qwen4-max',
    'zai/glm-5.4',
  ],
  urls: {
    website: 'https://vercel.com/ai-gateway',
    docs: 'https://vercel.com/docs/ai-gateway',
    models: 'https://vercel.com/ai-gateway/models',
  },
  defaultSettings: {
    apiHost: 'https://ai-gateway.vercel.sh/v3/ai',
    models: [
      {
        modelId: 'anthropic/claude-fable-5.2',
        nickname: 'Claude Fable 5.2',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 128_000,
      },
      {
        modelId: 'anthropic/claude-opus-5.5',
        nickname: 'Claude Opus 5.5',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 128_000,
      },
      {
        modelId: 'anthropic/claude-sonnet-5.5',
        nickname: 'Claude Sonnet 5.5',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 128_000,
      },
      {
        modelId: 'anthropic/claude-haiku-5.5',
        nickname: 'Claude Haiku 5.5',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 128_000,
      },
      {
        modelId: 'openai/gpt-6.3-astra',
        nickname: 'GPT-6.3 Astra',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_050_000,
        maxOutput: 128_000,
      },
      {
        modelId: 'openai/gpt-6.2-sol',
        nickname: 'GPT-6.2 Sol',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_050_000,
        maxOutput: 128_000,
      },
      {
        modelId: 'google/gemini-4-neon',
        nickname: 'Gemini 4 Neon',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 1_000_000,
      },
      {
        modelId: 'google/gemini-3.8-flash',
        nickname: 'Gemini 3.8 Flash',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 65_535,
      },
      {
        modelId: 'minimax/minimax-m4',
        nickname: 'MiniMax M4',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 262_144,
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        nickname: 'Kimi K3.1 Pro',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 262_144,
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash',
        nickname: 'DeepSeek V4.1 Flash',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_048_576,
        maxOutput: 32_768,
      },
      {
        modelId: 'alibaba/qwen4-max',
        nickname: 'Qwen 4 Max',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 384_000,
      },
      {
        modelId: 'zai/glm-5.4',
        nickname: 'GLM 5.4',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_048_576,
        maxOutput: 262_144,
      },
      // --- Google ---
      {
        modelId: 'google/gemini-3.5-flash',
        nickname: 'Gemini 3.5 Flash',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 1_048_576,
        maxOutput: 65_536,
      },
      {
        modelId: 'google/gemini-3.1-pro-preview',
        nickname: 'Gemini 3.1 Pro',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 1_048_576,
        maxOutput: 65_536,
      },
      {
        modelId: 'google/gemini-2.5-flash-lite',
        nickname: 'Gemini 2.5 Flash Lite',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 1_048_576,
        maxOutput: 65_536,
      },
      // --- Anthropic ---
      {
        modelId: 'anthropic/claude-opus-4.6',
        nickname: 'Claude Opus 4.6',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 200_000,
        maxOutput: 32_000,
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        nickname: 'Claude Sonnet 4.6',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 200_000,
        maxOutput: 64_000,
      },
      {
        modelId: 'anthropic/claude-haiku-4.5',
        nickname: 'Claude Haiku 4.5',
        capabilities: ['tool_use', 'vision'],
        contextWindow: 200_000,
        maxOutput: 8_192,
      },
      // --- OpenAI ---
      {
        modelId: 'openai/gpt-5.4',
        nickname: 'GPT-5.4',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 400_000,
        maxOutput: 128_000,
      },
      {
        modelId: 'openai/gpt-5.4-mini',
        nickname: 'GPT-5.4 Mini',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 400_000,
        maxOutput: 128_000,
      },
      // --- xAI ---
      {
        modelId: 'xai/grok-4.1-fast-non-reasoning',
        nickname: 'Grok 4.1 Fast',
        capabilities: ['tool_use', 'vision'],
        contextWindow: 2_000_000,
        maxOutput: 30_000,
      },
      // --- MiniMax ---
      {
        modelId: 'minimax/minimax-m2.7',
        nickname: 'MiniMax M2.7',
        capabilities: ['tool_use', 'vision'],
        contextWindow: 1_048_576,
        maxOutput: 65_536,
      },
      {
        modelId: 'minimax/minimax-m2.5',
        nickname: 'MiniMax M2.5',
        capabilities: ['tool_use', 'vision'],
        contextWindow: 1_048_576,
        maxOutput: 65_536,
      },
      // --- Moonshot ---
      {
        modelId: 'moonshotai/kimi-k2.6',
        nickname: 'Kimi K2.6',
        capabilities: ['tool_use'],
        contextWindow: 131_072,
        maxOutput: 32_768,
      },
      // --- KwaiPilot ---
      {
        modelId: 'kwaipilot/kat-coder-pro-v2',
        nickname: 'KAT Coder Pro V2',
        capabilities: ['tool_use'],
        contextWindow: 131_072,
        maxOutput: 32_768,
      },
    ],
  },
  createModel: (config) => {
    return new VercelAIGateway(
      {
        apiKey: config.effectiveApiKey,
        apiHost: config.formattedApiHost ? config.formattedApiHost.replace(/\/$/, '') : undefined,
        model: config.model,
        temperature: config.settings.temperature,
        topP: config.settings.topP,
        maxOutputTokens: config.settings.maxTokens,
        useProxy: config.providerSetting.useProxy,
        stream: config.settings.stream,
      },
      config.dependencies
    )
  },
  getDisplayName: (modelId, providerSettings) => {
    return `Vercel AI Gateway (${providerSettings?.models?.find((m) => m.modelId === modelId)?.nickname || modelId})`
  },
})
