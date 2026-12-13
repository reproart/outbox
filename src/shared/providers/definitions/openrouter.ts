import { ModelProviderEnum, ModelProviderType } from '../../types'
import { defineProvider } from '../registry'
import OpenRouter from './models/openrouter'

export const openRouterProvider = defineProvider({
  id: ModelProviderEnum.OpenRouter,
  name: 'OpenRouter',
  type: ModelProviderType.OpenAI,
  modelsDevProviderId: 'openrouter',
  curatedModelIds: [
    'anthropic/claude-fable-5.2',
    'anthropic/claude-opus-5.5',
    'anthropic/claude-sonnet-5.5',
    'anthropic/claude-haiku-5.5',
    'google/gemini-4-neon',
    'google/gemini-4-hydrogen',
    'openai/gpt-6.3-astra',
    'openai/gpt-6.2-sol',
    'x-ai/grok-4.7',
    'deepseek/deepseek-v4.1-flash',
    'moonshotai/kimi-k3.1-pro',
    'qwen/qwen4-max',
    'z-ai/glm-5.4',
    'minimax/minimax-m4',
    'google/gemma-4-31b-it:free',
    'nvidia/nemotron-3-ultra-550b-a55b:free',
  ],
  urls: {
    website: 'https://openrouter.ai/',
  },
  defaultSettings: {
    apiHost: 'https://openrouter.ai/api/v1',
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
        modelId: 'google/gemini-4-neon',
        nickname: 'Gemini 4 Neon',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_048_576,
        maxOutput: 943_718,
      },
      {
        modelId: 'google/gemini-4-hydrogen',
        nickname: 'Gemini 4 Hydrogen',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_048_576,
        maxOutput: 943_718,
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
        modelId: 'x-ai/grok-4.7',
        nickname: 'Grok 4.7',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 500_000,
        maxOutput: 450_000,
      },
      {
        modelId: 'deepseek/deepseek-v4.1-flash',
        nickname: 'DeepSeek V4.1 Flash',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_048_576,
        maxOutput: 943_718,
      },
      {
        modelId: 'moonshotai/kimi-k3.1-pro',
        nickname: 'Kimi K3.1 Pro',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_048_576,
        maxOutput: 693_000,
      },
      {
        modelId: 'qwen/qwen4-max',
        nickname: 'Qwen4 Max',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 131_072,
      },
      {
        modelId: 'z-ai/glm-5.4',
        nickname: 'GLM 5.4',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_048_576,
        maxOutput: 943_718,
      },
      {
        modelId: 'minimax/minimax-m4',
        nickname: 'MiniMax M4',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 524_288,
      },
      {
        modelId: 'google/gemma-4-31b-it:free',
        nickname: 'Gemma 4 31B (free)',
        capabilities: ['vision', 'reasoning', 'tool_use'],
        contextWindow: 262_144,
        maxOutput: 32_768,
      },
      {
        modelId: 'nvidia/nemotron-3-ultra-550b-a55b:free',
        nickname: 'Nemotron 3 Ultra (free)',
        capabilities: ['reasoning', 'tool_use'],
        contextWindow: 1_000_000,
        maxOutput: 65_536,
      },
      // --- Anthropic ---
      {
        modelId: 'anthropic/claude-opus-4.8',
        nickname: 'Claude Opus 4.8',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 1_000_000,
        maxOutput: 128_000,
      },
      {
        modelId: 'anthropic/claude-sonnet-4.6',
        nickname: 'Claude Sonnet 4.6',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 200_000,
        maxOutput: 64_000,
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
      // --- OpenAI ---
      {
        modelId: 'openai/gpt-5.4',
        nickname: 'GPT-5.4',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 1_050_000,
        maxOutput: 128_000,
      },
      {
        modelId: 'openai/gpt-5.4-mini',
        nickname: 'GPT-5.4 Mini',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 400_000,
        maxOutput: 128_000,
      },
      {
        modelId: 'openai/o4-mini',
        nickname: 'o4 Mini',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 200_000,
        maxOutput: 100_000,
      },
      // --- xAI ---
      {
        modelId: 'x-ai/grok-4.3',
        nickname: 'Grok 4.3',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 256_000,
        maxOutput: 64_000,
      },
      {
        modelId: 'x-ai/grok-4-1-fast',
        nickname: 'Grok 4.1 Fast',
        capabilities: ['tool_use', 'reasoning', 'vision'],
        contextWindow: 2_000_000,
        maxOutput: 30_000,
      },
      // --- DeepSeek ---
      {
        modelId: 'deepseek/deepseek-v4-pro',
        nickname: 'DeepSeek V4 Pro',
        capabilities: ['tool_use', 'reasoning'],
        contextWindow: 163_840,
        maxOutput: 163_840,
      },
      {
        modelId: 'deepseek/deepseek-v4-flash',
        nickname: 'DeepSeek V4 Flash',
        capabilities: ['tool_use'],
        contextWindow: 128_000,
        maxOutput: 32_768,
      },
      {
        modelId: 'deepseek/deepseek-r1-0528:free',
        nickname: 'DeepSeek R1 0528 (free)',
        capabilities: ['reasoning'],
        contextWindow: 163_840,
        maxOutput: 163_840,
      },
      // --- Moonshot ---
      {
        modelId: 'moonshotai/kimi-k2.6',
        nickname: 'Kimi K2.6',
        capabilities: ['tool_use'],
        contextWindow: 131_072,
        maxOutput: 32_768,
      },
      // --- MiniMax ---
      {
        modelId: 'minimax/minimax-m3',
        nickname: 'MiniMax M3',
        capabilities: ['tool_use'],
        contextWindow: 1_048_576,
        maxOutput: 65_536,
      },
      // --- Free models ---
      {
        modelId: 'meta-llama/llama-4-scout:free',
        nickname: 'Llama 4 Scout (free)',
        capabilities: ['tool_use', 'vision'],
        contextWindow: 64_000,
        maxOutput: 64_000,
      },
      {
        modelId: 'meta-llama/llama-3.3-70b-instruct:free',
        nickname: 'Llama 3.3 70B (free)',
        capabilities: ['tool_use'],
        contextWindow: 131_072,
        maxOutput: 32_768,
      },
      {
        modelId: 'moonshotai/kimi-k2:free',
        nickname: 'Kimi K2 (free)',
        capabilities: ['tool_use'],
        contextWindow: 32_800,
        maxOutput: 32_800,
      },
    ],
  },
  createModel: (config) => {
    return new OpenRouter(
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
    return `OpenRouter API (${providerSettings?.models?.find((m) => m.modelId === modelId)?.nickname || modelId})`
  },
})
