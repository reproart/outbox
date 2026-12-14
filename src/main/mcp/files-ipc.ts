import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { app, ipcMain } from 'electron'
import { listDocMaps, readDocMap, writeDocMap } from './doc-maps'
import { FolderSandbox, previewChange } from './files-server'
import { FilesUndo } from './files-undo'
import { getSettings } from '../store-node'
import { runSystemScript, ScriptApprovals, scriptHash } from '../skill-system-script'
import { enhanceEnv } from './ipc-stdio-transport'
import { askToRunSkillScript, getMcpTrust } from './mcp-trust-electron'
import { runScript } from './script-runner'
import { runSkillScript } from './skill-script'

let undo: FilesUndo | null = null

/** Saved copies for reverting the Files server's changes (userData/files-undo) */
export function getFilesUndo(): FilesUndo {
  undo ??= new FilesUndo(path.join(app.getPath('userData'), 'files-undo'))
  return undo
}

/** calculate: the run_script engine without any file access */
const noFiles = {
  resolveSync(): string {
    throw new Error('This script has no file access')
  },
}
export const CALCULATE_TIMEOUT_MS = 5000

let scriptApprovals: ScriptApprovals | null = null
/** The system scripts the user allowed to run without asking (userData/skill-script-approvals.json, written only here) */
function getScriptApprovals(): ScriptApprovals {
  scriptApprovals ??= new ScriptApprovals(path.join(app.getPath('userData'), 'skill-script-approvals.json'))
  return scriptApprovals
}

/** The first folder the user shared with the Files tools (and trusts), where a system script may work */
function sharedFolder(): string | null {
  try {
    return getMcpTrust().trustedFolders(getSettings().mcp?.fileAccess?.folders ?? [])[0] ?? null
  } catch {
    return null
  }
}

/** The folders of the Files tools that the user trusts: where maps are read (and, if allowed, written) */
async function mapSandbox() {
  const fileAccess = getSettings().mcp?.fileAccess
  const folders = getMcpTrust().trustedFolders(fileAccess?.folders ?? [])
  return { sandbox: await FolderSandbox.create(folders), folders }
}

/** The real paths of the trusted folders in which the user let the Files tools change files */
async function writableRoots(folders: string[]): Promise<Set<string>> {
  const out = new Set<string>()
  if (!getSettings().mcp?.fileAccess?.allowWrite) return out
  for (const folder of getMcpTrust().trustedWriteFolders(folders)) {
    try {
      out.add(await realpath(folder))
    } catch {
      // a folder that is gone
    }
  }
  return out
}

export function registerFilesHandlers() {
  // Core's document maps: only inside the folders the user trusts, only to `.rebox/maps/` (see doc-maps.ts)
  ipcMain.handle('doc-map:write', async (_event, source: unknown, body: unknown) => {
    if (typeof source !== 'string' || typeof body !== 'string') return { ok: false, error: 'Bad arguments.' }
    const { sandbox, folders } = await mapSandbox()
    const writable = await writableRoots(folders)
    return writeDocMap(sandbox, (root) => writable.has(root), source, body)
  })
  ipcMain.handle('doc-map:read', async (_event, source: unknown) => {
    if (typeof source !== 'string') return { exists: false, error: 'Bad arguments.' }
    return readDocMap((await mapSandbox()).sandbox, source)
  })
  ipcMain.handle('doc-map:list', async () => listDocMaps((await mapSandbox()).sandbox))
  ipcMain.handle('skill-script:run-system', (_event, run: unknown) =>
    runSystemScript(run as never, {
      confirm: askToRunSkillScript,
      approvals: getScriptApprovals(),
      env: async () => ({ ...process.env, ...((await enhanceEnv()) ?? {}) }),
      sharedFolder,
    })
  )
  ipcMain.handle(
    'skill-script:is-allowed',
    (_event, runtime: unknown, code: unknown) =>
      typeof runtime === 'string' && typeof code === 'string' && getScriptApprovals().has(scriptHash(runtime, code))
  )
  ipcMain.handle(
    'skill-script:forget',
    (_event, runtime: unknown, code: unknown) =>
      typeof runtime === 'string' && typeof code === 'string' && getScriptApprovals().remove(scriptHash(runtime, code))
  )
  ipcMain.handle('calc:run', async (_event, code: string) => {
    try {
      return { result: await runScript(code, { paths: noFiles, allowWrite: false, timeoutMs: CALCULATE_TIMEOUT_MS }) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  })
  ipcMain.handle('skill-script:run', (_event, code: unknown, input: unknown) => runSkillScript(code, input))
  // Rebox: the preview reads the file, so it sees only folders the user trusted (mcp-trust.ts), not
  // whatever folders the page passes
  ipcMain.handle('files:preview-change', (_event, folders: string[], toolName: string, args: unknown) =>
    previewChange(getMcpTrust().trustedFolders(Array.isArray(folders) ? folders : []), toolName, args)
  )
  ipcMain.handle('files:undo-status', (_event, id: string) => getFilesUndo().status(id))
  ipcMain.handle('files:revert', async (_event, id: string) => {
    try {
      await getFilesUndo().revert(id)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })
}
