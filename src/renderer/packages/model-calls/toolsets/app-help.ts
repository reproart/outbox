import { tool } from 'ai'
import { z } from 'zod'
import type { HelpSection } from '@/manual/help'

/**
 * app_help (Core): the built-in manual as something the model looks in. Rebox changes from release to release and the
 * model does not know it, so "how do I set up Telegram" is answered from the manual, not from memory. The schema and
 * the instruction are static; what is found comes back as the tool's result.
 */

export const APP_HELP_TOOL = 'app_help'

export const APP_HELP_INSTRUCTION = `

## Questions about Rebox itself
When the user asks how Rebox works or how to set something up (Telegram, scheduled tasks, memory, shared folders, the local API, voice, backups…), look it up with ${APP_HELP_TOOL} before you answer. Do not answer from memory: the app changes. Answer from what the manual says, and say where to click.`

export interface AppHelpAccess {
  search: (query: string) => HelpSection[]
  /** the titles of the manual's pages, in the language of the question, for a search that found nothing */
  contents: (query: string) => string[]
}

export function getAppHelpToolSet(access: AppHelpAccess) {
  return {
    description: APP_HELP_INSTRUCTION,
    tools: {
      [APP_HELP_TOOL]: tool({
        description:
          "Search Rebox's built-in manual (the sections that fit the question). Use the user's own words, in their language.",
        inputSchema: z.object({ query: z.string().describe('What the user wants to know, a few words') }),
        execute: async ({ query }: { query: string }) => {
          const sections = access.search(query)
          if (sections.length === 0) {
            return {
              sections: [],
              note: 'Nothing found. Try other words. The manual has these pages:',
              pages: access.contents(query),
            }
          }
          return { sections: sections.map((s) => ({ page: s.title, section: s.section, text: s.text })) }
        },
      }),
    },
  }
}
