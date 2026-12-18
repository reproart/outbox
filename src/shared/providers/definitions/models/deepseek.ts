import { createDeepSeek, type DeepSeekChatOptions } from '@ai-sdk/deepseek'
import type { LanguageModelV3, LanguageModelV3Middleware } from '@ai-sdk/provider'
import { wrapLanguageModel } from 'ai'
import AbstractAISDKModel, { type CallSettings } from '../../../models/abstract-ai-sdk'
import { ApiError } from '../../../models/errors'
import type { ThinkingFamily } from '../../../models/thinking'
import type { CallChatCompletionOptions } from '../../../models/types'
import type { ProviderModelInfo, ToolUseScope } from '../../../types'
import type { ModelDependencies } from '../../../types/adapters'

/**
 * The AI SDK's DeepSeek provider knows `thinking` but not `reasoning_effort`, and drops what its schema lacks. The
 * effort therefore travels from the call's provider options (a middleware puts it into a header of the call) to the
 * request body (a fetch wrapper moves it there and removes the header).
 */
export const EFFORT_HEADER = 'x-rebox-reasoning-effort'

export const effortMiddleware: LanguageModelV3Middleware = {
  specificationVersion: 'v3',
  transformParams: async ({ params }) => {
    const effort = params.providerOptions?.deepseek?.reasoningEffort
    if (typeof effort !== 'string') return params
    return { ...params, headers: { ...params.headers, [EFFORT_HEADER]: effort } }
  },
}

export function fetchWithEffort(inner: typeof fetch = (...args) => globalThis.fetch(...args)): typeof fetch {
  return async (input, init) => {
    const headers = new Headers(init?.headers)
    const effort = headers.get(EFFORT_HEADER)
    if (!effort) return inner(input, init)
    headers.delete(EFFORT_HEADER)
    let body = init?.body
    if (typeof body === 'string') {
      try {
        body = JSON.stringify({ ...JSON.parse(body), reasoning_effort: effort })
      } catch {
        // not JSON: sent as it is
      }
    }
    return inner(input, { ...init, headers, body })
  }
}

interface Options {
  apiKey: string
  model: ProviderModelInfo
  temperature?: number
  topP?: number
  maxOutputTokens?: number
  stream?: boolean
}

export default class DeepSeek extends AbstractAISDKModel {
  public name = 'DeepSeek'

  protected getThinkingFamily(): ThinkingFamily {
    return { kind: 'deepseek' }
  }

  constructor(
    public options: Options,
    dependencies: ModelDependencies
  ) {
    super(options, dependencies)
  }

  protected getProvider() {
    return createDeepSeek({
      apiKey: this.options.apiKey,
      fetch: fetchWithEffort(),
    })
  }

  protected getChatModel(_options: CallChatCompletionOptions): LanguageModelV3 {
    const provider = this.getProvider()
    return wrapLanguageModel({ model: provider.chat(this.options.model.modelId), middleware: effortMiddleware })
  }

  protected getCallSettings(_options: CallChatCompletionOptions): CallSettings {
    const isReasonerModel = this.options.model.modelId === 'deepseek-reasoner'
    const settings: CallSettings = {
      maxOutputTokens: this.options.maxOutputTokens,
    }

    // reasoner model doesn't support temperature and topP
    if (!isReasonerModel) {
      settings.temperature = this.options.temperature
      settings.topP = this.options.topP
    }

    // Enable thinking for reasoner model
    if (this.isSupportReasoning()) {
      settings.providerOptions = {
        deepseek: {
          thinking: {
            type: 'enabled',
          },
        } satisfies DeepSeekChatOptions,
      }
    }

    return settings
  }

  isSupportToolUse(scope?: ToolUseScope) {
    if (
      scope &&
      ['web-browsing', 'read-file'].includes(scope) &&
      /deepseek-(v3|r1)$/.test(this.options.model.modelId.toLowerCase())
    ) {
      return false
    }
    return super.isSupportToolUse()
  }

  async listModels(): Promise<ProviderModelInfo[]> {
    const res = await this.dependencies.request.apiRequest({
      url: 'https://api.deepseek.com/models',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
      },
    })
    const json = await res.json()
    if (!json.data) {
      throw new ApiError(JSON.stringify(json))
    }
    return json.data
      .map((m: { id: string; owned_by?: string }) => ({
        modelId: m.id,
        type: 'chat' as const,
      }))
      .sort((a: ProviderModelInfo, b: ProviderModelInfo) => a.modelId.localeCompare(b.modelId))
  }
}
