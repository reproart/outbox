#!/usr/bin/env node
/**
 * CA: does a long message reach the provider's prompt cache from the next request on? (docs/api-test-plan.md, suite C)
 *
 *   node eval/ca-api.mjs --profile <profile dir of a Rebox started with REBOX_API=1> [--gap 12] [--turns 5] [--chars 32000] [--seed N]
 *   node eval/ca-api.mjs --url http://127.0.0.1:47831 --token <token> ...
 *
 * It sends one long message (made from the seed, so that no provider has seen it: the cache is by content and for the whole
 * account) and then short ones, waiting `--gap` seconds after each answer (providers write the cache a little later),
 * and reads `usage` of each answer from the local API (Rebox 0.1.96 and newer). The new chat uses the default chat model.
 *
 * Judged on the second answer: its cached input tokens must have grown over the first answer's by at least 70 % of the
 * tokens the first request had to work out itself (the long text, the block of the request). Before 0.1.96 that growth
 * came one answer later. Exit 0: pass, 1: fail, 2: the provider does not report cached tokens.
 */
import fs from 'node:fs'
import path from 'node:path'

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .map((a, i, all) => (a.startsWith('--') ? [a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true'] : null))
    .filter(Boolean)
)
const gap = Number(args.gap ?? 12) * 1000
const turns = Math.max(3, Number(args.turns ?? 5))
const chars = Number(args.chars ?? 32000)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let url = args.url
let token = args.token
if (!url || !token) {
  if (!args.profile) {
    console.error('usage: node eval/ca-api.mjs --profile <dir> | --url <url> --token <token>   [--gap 12] [--turns 5] [--chars 32000] [--seed N]')
    process.exit(64)
  }
  const info = JSON.parse(fs.readFileSync(path.join(args.profile, 'local-api.json'), 'utf8'))
  url = info.url
  token = info.token
}
const call = async (method, p, body) => {
  const res = await fetch(url + p, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, body: await res.json().catch(() => null) }
}

/** Text that no provider has seen: words made from the seed */
function textFor(seed, length) {
  let x = (seed * 2654435761) >>> 0 || 1
  const next = () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  const syll = ['ba', 'ko', 'ri', 'tu', 'me', 'la', 'son', 'vi', 'dra', 'pe', 'gu', 'zan', 'fo', 'ni', 'kel', 'ru']
  const out = []
  let n = 0
  while (n < length) {
    const word = Array.from({ length: 2 + Math.floor(next() * 3) }, () => syll[Math.floor(next() * syll.length)]).join('')
    out.push(word)
    n += word.length + 1
    if (out.length % 12 === 0) out.push('.\n')
  }
  return out.join(' ')
}

async function attempt(seed) {
  const chat = (await call('POST', '/v1/chats', { name: `TP-CA ${seed} #testplan` })).body
  if (!chat?.id) throw new Error('could not make a chat (is the local API on, and the token right?)')
  const say = async (text) => {
    const r = await call('POST', `/v1/chats/${chat.id}/messages`, { text, wait: true, timeoutSeconds: 300 })
    if (r.status !== 200 || r.body?.status !== 'done') throw new Error(`a message failed: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`)
  }
  await say(`Seed ${seed}. Read this text and reply with just OK.\n\n${textFor(seed, chars)}`)
  for (let t = 2; t <= turns; t++) {
    await sleep(gap)
    await say(`Reply with the number ${t}, nothing else.`)
  }
  const answers = (await call('GET', `/v1/chats/${chat.id}/messages`)).body.filter((m) => m.role === 'assistant')
  await call('DELETE', `/v1/chats/${chat.id}`)
  return answers.map((m) => m.usage ?? null)
}

let verdict = null
for (let tryNo = 1; tryNo <= 2 && verdict !== 'pass'; tryNo++) {
  const seed = Number(args.seed ?? Date.now() % 1_000_000) + tryNo - 1
  const usage = await attempt(seed)
  console.log(`seed ${seed}${tryNo > 1 ? ' (second try: the cache can be written late)' : ''}`)
  console.log('turn  input  cached')
  usage.forEach((u, i) => console.log(`${String(i + 1).padStart(4)}  ${String(u?.input ?? '-').padStart(5)}  ${String(u?.cached ?? '-').padStart(6)}`))
  if (usage.some((u) => !u || typeof u.cached !== 'number')) {
    console.log('The provider does not report cached tokens (or this Rebox is older than 0.1.96): cannot judge.')
    process.exit(2)
  }
  const [u1, u2] = usage
  const fresh = u1.input - u1.cached
  const grown = u2.cached - u1.cached
  const ratio = fresh > 0 ? grown / fresh : 0
  const steady = usage.slice(2).every((u) => u.cached >= u2.cached - 64)
  console.log(`first request worked out ${fresh} tokens itself; the second took ${grown} more from the cache (${Math.round(ratio * 100)} %); later answers keep it: ${steady}`)
  verdict = ratio >= 0.7 && steady ? 'pass' : 'fail'
  console.log(verdict.toUpperCase())
}
process.exit(verdict === 'pass' ? 0 : 1)
