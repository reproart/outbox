import { z } from 'zod'

/** The tools of a request as the model sees them: name, description and the schema of the parameters (best effort) */
export function describeToolsForDebug(
  tools: Record<string, unknown>
): { name: string; description?: string; inputSchema?: unknown }[] {
  return Object.entries(tools).map(([name, t]) => {
    const tool = t as { description?: string; inputSchema?: unknown }
    let inputSchema: unknown
    try {
      const schema = tool.inputSchema as { jsonSchema?: unknown } | undefined
      inputSchema =
        schema && typeof schema === 'object' && 'jsonSchema' in schema
          ? schema.jsonSchema
          : z.toJSONSchema(tool.inputSchema as z.ZodType)
    } catch {
      inputSchema = undefined
    }
    return {
      name,
      ...(tool.description ? { description: tool.description } : {}),
      ...(inputSchema ? { inputSchema } : {}),
    }
  })
}
