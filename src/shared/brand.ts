/**
 * What the app calls itself and where it lives. The stable line (Outbox) is the same code with only this file and the
 * build files (electron-builder.yml, package.json) changed, so every place that shows the name or the address of the
 * project reads it from here, not from a string of its own.
 */
export const BRAND = {
  /** the name of the app, as people see it */
  name: 'Outbox',
  /** the GitHub repository (owner/name) where the project, its releases (the updates) and its issues are */
  repo: 'reproart/outbox',
  /** the scheme of deep links (`outbox://mcp/install?...`); a run from the sources adds `-dev` */
  protocol: 'outbox',
} as const

export const REPO_URL = `https://github.com/${BRAND.repo}`
export const ISSUES_URL = `${REPO_URL}/issues`
export const RELEASES_API_URL = `https://api.github.com/repos/${BRAND.repo}/releases?per_page=20`
export const LOCAL_API_DOCS_URL = `${REPO_URL}/blob/main/docs/local-api.md`

/** True for an argument that is a deep link of this app (the installed one or the one run from the sources) */
export function isDeepLinkArg(arg: string): boolean {
  return arg.startsWith(`${BRAND.protocol}://`) || arg.startsWith(`${BRAND.protocol}-dev://`)
}

/** A deep link of a run from the sources, put in the form the handler reads */
export function normalizeDeepLink(link: string): string {
  return link.replace(new RegExp(`^${BRAND.protocol}-dev://`), `${BRAND.protocol}://`)
}
