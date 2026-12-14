#!/usr/bin/env node
// CA: does a long user message reach the provider's prompt cache? (docs/api-test-plan.md, suite C)
// One chat: a long message (~8000 tokens), then short ones. Reads usage of each answer from the
// app's own storage (IndexedDB): builds older than 0.1.96 have no `usage` in the local API, and this
// script also starts the app itself over CDP. For 0.1.96 and newer use ca-api.mjs, which is simpler.
//
//   node ca.mjs --app <binary> --profile <copy of a profile> [--model deepseek:deepseek-flash]
//               [--port 9395] [--chars 32000] [--seed 111] [--turns 6] [--gap 0] [--out file.json]

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(' ')
    .split(/\s*--/)
    .filter(Boolean)
    .map((a) => {
      const [k, ...v] = a.split(' ')
      return [k, v.join(' ') || 'true']
    })
)
if (!args.app || !args.profile) {
  console.error('usage: node ca.mjs --app <rebox binary> --profile <copy of a profile> [options]')
  process.exit(2)
}
const port = Number(args.port ?? 9395)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---- profile ----
const configPath = path.join(args.profile, 'config.json')
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
const s = config.settings
if (args.model) {
  const [provider, ...model] = args.model.split(':')
  s.defaultChatModel = { provider, model: model.join(':') }
}
s.workingRules = true
fs.writeFileSync(configPath, JSON.stringify(config))
for (const f of fs.readdirSync(args.profile)) if (f.startsWith('Singleton')) fs.rmSync(path.join(args.profile, f))

// ---- the long text: made-up prose from a fixed word list, deterministic (seed picks the text) ----
const WORDS =
  'river lantern orchard harbour meadow ledger compass quarry thicket canopy signal anchor terrace pebble dune archive garland vessel spindle gatehouse barley cinder hollow juniper kestrel margin nectar ochre pillar quiver rafters saltmarsh trellis upland vantage wicker yarrow zephyr bramble cistern dovetail ember furrow granary hearth inkwell jetty kindling lattice mistral netting ostler prattle quill reedbed sundial thistle umber verge wharf'.split(
    ' '
  )
let seed = Number(args.seed ?? 20261214)
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff
  return seed / 0x7fffffff
}
const target = Number(args.chars ?? 32000)
const parts = []
let len = 0
let n = 0
while (len < target) {
  const words = []
  const wc = 10 + Math.floor(rnd() * 8)
  for (let i = 0; i < wc; i++) words.push(WORDS[Math.floor(rnd() * WORDS.length)])
  const sentence = words.join(' ') + '.'
  parts.push(sentence)
  len += sentence.length + 1
  if (++n % 5 === 0) parts.push('\n')
}
const longText = parts.join(' ').slice(0, target)
const turns = Number(args.turns ?? 6)
const messages = [`Read the text below and reply with one word: OK.\n\n${longText}`]
const shortOnes = [
  'Thanks. Reply with one word: OK.',
  'And once more: reply with one word: OK.',
  'Last one: reply with one word: OK.',
  'One more: reply with one word: OK.',
  'And again: reply with one word: OK.',
  'Done: reply with one word: OK.',
]
for (let i = 1; i < turns; i++) messages.push(shortOnes[i - 1] ?? 'Reply with one word: OK.')

// ---- app and CDP ----
const app = spawn(args.app, [`--user-data-dir=${args.profile}`, `--remote-debugging-port=${port}`], {
  stdio: 'ignore',
  detached: true,
})
const quit = () => {
  try {
    process.kill(-app.pid)
  } catch {}
}
process.on('exit', quit)

let page
for (let i = 0; i < 60 && !page; i++) {
  await sleep(1000)
  page = await fetch(`http://127.0.0.1:${port}/json`)
    .then((r) => r.json())
    .then((t) => t.find((x) => x.type === 'page'))
    .catch(() => undefined)
}
if (!page) throw new Error('Rebox did not start with remote debugging')
await sleep(4000)
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let seq = 0
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++seq
    const on = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id !== id) return
      ws.removeEventListener('message', on)
      resolve(msg.result)
    }
    ws.addEventListener('message', on)
    ws.send(JSON.stringify({ id, method, params }))
  })
const evaluate = async (expression) =>
  (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value
const generating = () => evaluate(`!!document.querySelector('button[style*="dark-filled"]')`)

/** The open chat, from IndexedDB: how many messages of each role, and the newest assistant answer */
const state = () =>
  evaluate(`(async () => {
    const id = location.hash.split('/session/')[1]
    if (!id) return { users: 0, assistants: 0, usage: null, noSession: true }
    const db = await new Promise((res, rej) => { const r = indexedDB.open('chatboxstore'); r.onsuccess = () => res(r.result); r.onerror = rej })
    const store = db.transaction(db.objectStoreNames[0]).objectStore(db.objectStoreNames[0])
    const v = await new Promise((res) => { const r = store.get('session:' + id); r.onsuccess = () => res(r.result) })
    const s = typeof v === 'string' ? JSON.parse(v) : v
    if (!s || !s.messages) return { error: 'no session ' + id }
    const a = s.messages.filter((x) => x.role === 'assistant').at(-1)
    const lastUser = s.messages.filter((x) => x.role === 'user').at(-1)
    const lastUserText = lastUser ? (lastUser.contentParts || []).filter((p) => p.type === 'text').map((p) => p.text).join('').length : 0
    return {
      users: s.messages.filter((x) => x.role === 'user').length,
      assistants: s.messages.filter((x) => x.role === 'assistant').length,
      lastUserTextLength: lastUserText,
      usage: a?.usage || null,
      answer: a ? (a.contentParts || []).filter((p) => p.type === 'text').map((p) => p.text).join('').slice(0, 40) : undefined,
      answerError: a?.error || undefined,
    }
  })()`)

const waitFor = async (fn, ms, step = 500) => {
  const until = Date.now() + ms
  let v
  while (Date.now() < until) {
    v = await fn()
    if (v) return v
    await sleep(step)
  }
  return undefined
}

/** Wait for the input box, put the text in, submit; true if the text was accepted by the box */
const sendMessage = async (text) => {
  const box = await waitFor(
    () => evaluate(`(() => { const t = document.querySelector('textarea'); if (!t || t.disabled) return 0; return 1 })()`),
    30000
  )
  if (!box) return false
  const got = await evaluate(`(() => { const t = document.querySelector('textarea'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, ${JSON.stringify(text)}); t.dispatchEvent(new Event('input', { bubbles: true })); t.focus(); return t.value.length })()`)
  if (got !== text.length) return false
  for (const type of ['rawKeyDown', 'char', 'keyUp'])
    await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'char' ? '\r' : undefined })
  return true
}

// ---- run ----
const results = []
await evaluate(`document.querySelector('[data-testid="new-chat-button"]')?.click()`)
await sleep(2500)

for (let i = 0; i < messages.length; i++) {
  const started = Date.now()
  const before = await waitFor(async () => {
    const st = await state()
    return st && typeof st.users === 'number' ? st : undefined
  }, 20000)
  if (!before) {
    console.log(`turn ${i + 1}: the chat could not be read from the app`)
    break
  }

  // send, and check that the message actually went (the count of user messages grows)
  let went = false
  for (let attempt = 1; attempt <= 3 && !went; attempt++) {
    const accepted = await sendMessage(messages[i])
    if (!accepted) {
      console.log(`  turn ${i + 1}: the input box did not take the text (attempt ${attempt})`)
      await sleep(2000)
      continue
    }
    const grew = await waitFor(async () => {
      const st = await state()
      return st && st.users > before.users ? st : undefined
    }, 15000)
    if (grew) went = true
    else {
      console.log(`  turn ${i + 1}: the message did not go (attempt ${attempt})`)
      await sleep(2000)
    }
  }
  if (!went) {
    console.log(`turn ${i + 1}: FAILED to send`)
    break
  }

  // wait for the answer of this turn: a new assistant message, generation finished, usage recorded
  const answered = await waitFor(async () => {
    if (await generating()) return undefined
    const st = await state()
    if (!st || st.assistants <= before.assistants) return undefined
    return st.usage && typeof st.usage.inputTokens === 'number' ? st : undefined
  }, 300000, 1000)
  const st = answered ?? (await state())
  const u = st?.usage || {}
  const r = {
    turn: i + 1,
    input: u.inputTokens,
    output: u.outputTokens,
    cached: u.cachedInputTokens ?? null,
    total: u.totalTokens,
    seconds: Math.round((Date.now() - started) / 1000),
    answer: st?.answer,
    answerError: st?.answerError,
    users: st?.users,
    assistants: st?.assistants,
  }
  results.push(r)
  if (!answered) console.log(`  turn ${i + 1}: no answer with usage in 300 s`)
  console.log(`turn ${r.turn}: input=${r.input}  cached=${r.cached}  output=${r.output}  (${r.seconds}s) messages=${r.users}/${r.assistants}${r.answerError ? ' error=' + r.answerError : ''}`)
  const gap = Number(args.gap ?? 0)
  if (gap) await sleep(gap * 1000)
}

const first = results[0] || {}
const second = results[1] || {}
// judged on the second answer: its cached input must grow over the first one's by at least 70 % of what the first
// request had to work out itself (the long text). On the third answer both builds are equal, so a check there says nothing
const fresh = (first.input ?? 0) - (first.cached ?? 0)
const grown = (second.cached ?? 0) - (first.cached ?? 0)
const ratio = fresh > 0 ? grown / fresh : 0
const steady = results.slice(2).every((r) => (r.cached ?? 0) >= (second.cached ?? 0) - 64)
console.log(`\nfirst request worked out ${fresh} tokens itself (input ${first.input}, cached ${first.cached})`)
console.log(`the second took ${grown} more from the cache (${Math.round(ratio * 100)} %); later answers keep it: ${steady}`)
console.log(`verdict (>= 70 % on the second answer): ${ratio >= 0.7 && steady ? 'PASS' : 'FAIL'}`)
const outFile = args.out ?? path.join('/tmp/rebox-eval/results', `ca-${Date.now()}.json`)
fs.mkdirSync(path.dirname(outFile), { recursive: true })
fs.writeFileSync(
  outFile,
  JSON.stringify(
    { args, model: args.model, note: 'usage of each assistant answer, from IndexedDB', longChars: longText.length, results, fresh, grown, ratio, steady },
    null,
    1
  )
)
console.log(`results: ${outFile}`)
ws.close()
quit()
process.exit(0)
