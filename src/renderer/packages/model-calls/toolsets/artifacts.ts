import {
  ARTIFACT_KINDS,
  type Artifact,
  type ArtifactEdit,
  type ArtifactKind,
  type ArtifactResult,
  artifactSummary,
  currentVersion,
} from '@shared/artifacts'
import { TOOL_RESULT_UI_KEY } from '@shared/tool-result-ui'
import { tool } from 'ai'
import { z } from 'zod'

/**
 * Artifacts: the Core server's tools. A page, a diagram or a longer text is made once with artifact_create, shown to
 * the user in a panel next to the chat, and changed later by small replacements (artifact_edit), so the history holds
 * a few lines and not the whole page again. The schemas and the instruction are static (the prompt cache), and
 * everything that changes (the list, the text) is read with artifact_read.
 */

export const ARTIFACT_CREATE_TOOL = 'artifact_create'
export const ARTIFACT_EDIT_TOOL = 'artifact_edit'
export const ARTIFACT_READ_TOOL = 'artifact_read'
export const ARTIFACT_TOOLS = [ARTIFACT_CREATE_TOOL, ARTIFACT_EDIT_TOOL, ARTIFACT_READ_TOOL]

export interface ArtifactsAccess {
  list: () => Promise<Artifact[]>
  create: (input: { title: string; kind: ArtifactKind; content: string }) => Promise<ArtifactResult<Artifact>>
  change: (
    id: string,
    change: { edits?: ArtifactEdit[]; content?: string; note?: string }
  ) => Promise<ArtifactResult<Artifact>>
  /** the panel opens on a new one (a change shows in a panel that is open, and does not reopen one the user closed) */
  shown?: (artifact: Artifact) => void
}

/** What the tool card shows (the model never gets it) */
export interface ArtifactCardUi {
  artifact: { id: string; title: string; kind: ArtifactKind; version: number }
}

export const ARTIFACTS_INSTRUCTION = `

## Artifacts
For a page or small app, a diagram, or a longer document that the user will keep or reuse, make an artifact with ${ARTIFACT_CREATE_TOOL} instead of pasting it into the message: it opens in a panel next to the chat. To change it afterwards use ${ARTIFACT_EDIT_TOOL} with small replacements, never send the whole thing again for a small change. ${ARTIFACT_READ_TOOL} shows what exists (no id: the list). An html artifact is one self-contained file: inline CSS and JS, no network. A short answer, a snippet or an explanation stays in the message.`

function card(artifact: Artifact): ArtifactCardUi {
  return {
    artifact: { id: artifact.id, title: artifact.title, kind: artifact.kind, version: currentVersion(artifact).n },
  }
}

export function getArtifactsToolSet(access: ArtifactsAccess) {
  return {
    description: ARTIFACTS_INSTRUCTION,
    tools: {
      [ARTIFACT_CREATE_TOOL]: tool({
        description:
          'Make a document shown in a panel next to the chat: an html page or app, an svg picture, a markdown text or a mermaid diagram.',
        inputSchema: z.object({
          title: z.string().describe('A short title'),
          kind: z.enum(ARTIFACT_KINDS).describe('html (one self-contained file), svg, markdown or mermaid'),
          content: z.string().describe('The whole document'),
        }),
        execute: async (input: { title: string; kind: ArtifactKind; content: string }) => {
          const made = await access.create(input)
          if (!made.ok) return { error: made.message }
          access.shown?.(made.value)
          return {
            ...artifactSummary(made.value),
            note: 'Shown to the user in the panel next to the chat. Change it with artifact_edit.',
            [TOOL_RESULT_UI_KEY]: card(made.value),
          }
        },
      }),
      [ARTIFACT_EDIT_TOOL]: tool({
        description:
          'Change an artifact by small replacements (each old_text must occur exactly once), or replace the whole content. Makes a new version.',
        inputSchema: z.object({
          id: z.string().describe('The artifact id'),
          edits: z
            .array(z.object({ old_text: z.string(), new_text: z.string() }))
            .optional()
            .describe('Replacements, applied in order'),
          content: z.string().optional().describe('Instead of edits: the whole new content'),
          note: z.string().optional().describe('What changed, a few words'),
        }),
        execute: async (input: { id: string; edits?: ArtifactEdit[]; content?: string; note?: string }) => {
          const changed = await access.change(input.id, input)
          if (!changed.ok) return { error: changed.message }
          return {
            ...artifactSummary(changed.value),
            [TOOL_RESULT_UI_KEY]: card(changed.value),
          }
        },
      }),
      [ARTIFACT_READ_TOOL]: tool({
        description: "Read an artifact's current text by id; without an id, list the artifacts of this chat.",
        inputSchema: z.object({ id: z.string().optional().describe('The artifact id; empty lists them') }),
        execute: async ({ id }: { id?: string }) => {
          const all = await access.list()
          if (!id) return { artifacts: all.map(artifactSummary), note: all.length ? undefined : 'No artifacts yet.' }
          const found = all.find((a) => a.id === id)
          if (!found) return { error: `No artifact with id ${id}.`, artifacts: all.map(artifactSummary) }
          return { ...artifactSummary(found), content: currentVersion(found).content }
        },
      }),
    },
  }
}
