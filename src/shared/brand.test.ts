import { describe, expect, it } from 'vitest'
import {
  BRAND,
  ISSUES_URL,
  isDeepLinkArg,
  LOCAL_API_DOCS_URL,
  normalizeDeepLink,
  RELEASES_API_URL,
  REPO_URL,
} from './brand'

describe('brand', () => {
  it('builds every address from the one repository', () => {
    expect(REPO_URL).toBe(`https://github.com/${BRAND.repo}`)
    expect(ISSUES_URL).toBe(`${REPO_URL}/issues`)
    expect(RELEASES_API_URL).toBe(`https://api.github.com/repos/${BRAND.repo}/releases?per_page=20`)
    expect(LOCAL_API_DOCS_URL).toBe(`${REPO_URL}/blob/main/docs/local-api.md`)
  })

  it('knows the deep links of this app, installed or run from the sources, and no other', () => {
    expect(isDeepLinkArg(`${BRAND.protocol}://mcp/install?server=x`)).toBe(true)
    expect(isDeepLinkArg(`${BRAND.protocol}-dev://auth/callback`)).toBe(true)
    expect(isDeepLinkArg('https://example.com')).toBe(false)
    expect(isDeepLinkArg('--inspect')).toBe(false)
    expect(isDeepLinkArg(`other-${BRAND.protocol}://x`)).toBe(false)
  })

  it('reads a dev link as an installed one', () => {
    expect(normalizeDeepLink(`${BRAND.protocol}-dev://provider/import?config=a`)).toBe(
      `${BRAND.protocol}://provider/import?config=a`
    )
    expect(normalizeDeepLink(`${BRAND.protocol}://x`)).toBe(`${BRAND.protocol}://x`)
  })

  it('is the stable line\'s own: Outbox, its repository and its link scheme', () => {
    // on the development line (Rebox) these are { name: 'Rebox', repo: 'reproart/rebox', protocol: 'rebox' }
    expect(BRAND).toEqual({ name: 'Outbox', repo: 'reproart/outbox', protocol: 'outbox' })
  })
})
