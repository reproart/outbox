# Rebox local API

An HTTP interface on `127.0.0.1` through which a program on the same computer can put a message into a Rebox chat (and get the answer), add a note, and, for development, see what was really sent to the model.

- **Off by default.** Turn it on in **Settings → Local API**, or start Rebox with `REBOX_API=1` (see [Development](#development)).
- **Works while Rebox is open.** Chats and notes live in the window; the server hands each request to it. With no window the answer is `503 no_window`.
- **Loopback only, token required.** The server listens on `127.0.0.1`, never on the network, and every request needs the token.
- **Not an OpenAI-compatible endpoint.** It is a small API for Rebox's own chats and notes.

## Finding the address and the token

Settings → Local API shows both. A program can read them from the file `local-api.json` in Rebox's data folder (permissions `0600`), written while the server runs:

```json
{
  "url": "http://127.0.0.1:47831",
  "port": 47831,
  "token": "…",
  "pid": 12345,
  "docs": "https://github.com/reproart/rebox/blob/main/docs/local-api.md"
}
```

| System | Data folder |
|---|---|
| Linux | `~/.config/rebox/` |
| macOS | `~/Library/Application Support/rebox/` |
| Windows | `%APPDATA%\rebox\` |

The file is removed when Rebox quits normally; if `pid` is not a running process, the file is stale. The default port is **47831**; change it in the settings or with `REBOX_API_PORT`.

## Making a request

Send the token in every request:

```
Authorization: Bearer <token>
```

Requests with a body must have `Content-Type: application/json` (a form post is refused with `415`). Optionally name your program with `X-Rebox-Client: my-script`: the message in the chat is then marked **API: my-script**.

A request is **refused** (`403`) when it carries an `Origin` header (that is what a web page sends; a program does not) or a `Host` other than `127.0.0.1:<port>` / `localhost:<port>`. This keeps a web page in your browser from using the API, even if it learns the token.

```bash
URL=http://127.0.0.1:47831
TOKEN=...   # from the settings or local-api.json
curl -s $URL/v1/chats -H "Authorization: Bearer $TOKEN"
```

## Errors

Every error has the same shape, and an HTTP status that says what to do:

```json
{ "error": { "code": "chat_busy", "message": "An answer is being given in this chat. …" } }
```

| Status | Code | Meaning |
|---|---|---|
| 400 | `bad_request`, `bad_json` | the body or a parameter is not valid |
| 401 | `unauthorized` | no token, or a wrong one |
| 403 | `origin_not_allowed`, `host_not_allowed` | the request came from a web page, or for another host |
| 404 | `not_found`, `chat_not_found`, `copilot_not_found`, `debug_off` | no such endpoint, chat, copilot; or the debug endpoint is off |
| 405 | `method_not_allowed` | wrong method for the endpoint |
| 409 | `chat_busy` | an answer is being given in that chat |
| 413 | `too_large` | the body is larger than 1 MB |
| 415 | `json_required` | the body must be `application/json` |
| 429 | `rate_limited` | more than 20 answers asked for in a minute |
| 500 | `generation_failed`, `internal_error` | the answer could not be made (for example, no model is set) |
| 503 | `no_window` | Rebox is running but its window is closed |
| 504 | `timeout` | no answer within the wait (the answer is stopped) |

## Endpoints

### `GET /v1/status`

```json
{ "app": "rebox", "version": "0.1.85", "chats": 58 }
```

### `GET /v1/chats?limit=100`

The chats (not image chats), in the order of the list.

```json
[{ "id": "af70dfc4-…", "name": "Hosting", "starred": false }]
```

### `POST /v1/chats`

Makes a new empty chat with the defaults of a new chat (the default model; web search is off).

```json
{ "name": "My script" }
```

Returns `201` `{ "id": "…", "name": "My script" }`. `name` is optional.

### `GET /v1/chats/{id}/messages?limit=50`

The last messages of a chat, without the system prompt.

```json
[
  { "id": "…", "role": "user", "text": "Hello", "createdAt": 1797129061952, "origin": "api", "memory": 3 },
  { "id": "…", "role": "assistant", "text": "Hi!", "createdAt": 1797129061981 }
]
```

`origin` is `api`, `telegram` or `task` for messages that came that way. `memory` is the number of finds that were added to a message that pointed back (see *Recall* in the manual). `generating: true` marks an answer that is still being written.

### `POST /v1/chats/{id}/messages`

Puts a user message into the chat, and (by default) has it answered.

```json
{
  "text": "Do you remember what we chose for hosting?",
  "generate": true,
  "wait": true,
  "timeoutSeconds": 120,
  "copilot": "Analyst"
}
```

| Field | Default | |
|---|---|---|
| `text` | required | up to 100 000 characters |
| `generate` | `true` | `false`: only put the message into the chat, no answer |
| `wait` | `false` | `true`: the request returns when the answer is done |
| `timeoutSeconds` | `120` | the longest wait (1–600); after it the answer is stopped and you get `504` |
| `copilot` | none | a copilot, by id or name, that answers this message in its way |

**With `wait: true`** (`200`):

```json
{
  "chatId": "…",
  "messageId": "…",
  "status": "done",
  "reply": { "id": "…", "text": "You chose Hetzner CX22.", "model": "gpt-…" }
}
```

`status` is `done`, `error` (then `reply.error` says why) or `aborted`.

**With `wait: false`** (`202`): `{ "chatId": "…", "messageId": "…", "status": "accepted" }`. Read the answer later with `GET …/messages`. An answer that cannot even start (no model is set) is reported at once as `500 generation_failed`.

**With `generate: false`** (`200`): `{ "chatId": "…", "messageId": "…" }`.

What to know:

- The message is marked **API** (with your `X-Rebox-Client`) and the answer runs **without Shell and without changing files**, like a message from Telegram: nobody is at the computer to confirm. Web search, reading files and knowledge bases work as the chat is set up, so set up a chat once (model, web search, knowledge bases) and post into it.
- A chat that is giving an answer refuses a new one with `409`. Messages that ask for no answer are accepted anyway.
- At most **20 answers a minute** can be asked for (`429`), so that a program in a loop cannot spend all your tokens.
- The usual features work: a message that points back ("do you remember…") gets the finds of *Recall*, a new chapter is not started, the second pass and `/copilot` of the input box do not apply.

### `GET /v1/notes?q=&tag=&limit=20`

Notes, newest first; `q` searches the text by words (word forms included), `tag` keeps notes that carry it (`work` or `#work`).

```json
[{ "id": "…", "text": "Hetzner contract #infra", "createdAt": 1797129062012, "chat": "script" }]
```

### `POST /v1/notes`

```json
{ "text": "Idea for the report #work", "chat": "my-script" }
```

Returns `201` `{ "id": "…", "createdAt": … }`. `chat` is an optional name shown as where the note came from. Tags in the text (`#work`) work as in notes made by hand.

### `GET /v1/debug/last-request?count=1`

Only when **Developer endpoint** is on in the settings (otherwise `404 debug_off`). The last requests (up to 5, newest first) that Rebox sent to a model, kept in memory only while the endpoint is on:

```json
{
  "requests": [
    {
      "at": 1797129061952,
      "chatId": "…",
      "provider": "openai",
      "model": "gpt-…",
      "tail": "Current date and time: …\n\n# Working rules\n…",
      "tools": [{ "name": "search_notes", "description": "…", "inputSchema": { "type": "object", "…": "…" } }],
      "messages": [ { "role": "system", "content": "…" }, { "role": "user", "content": [ { "type": "text", "text": "…" } ] } ]
    }
  ]
}
```

- `messages` is what went to the model, the system prompt and the **per-request block (the tail)** at the start of the last user message included; `tail` is that block on its own.
- `tools` are the schemas as the model sees them (names, descriptions, parameters).
- Long texts (over 20 000 characters) and pictures are cut.

The prompt shows what the model got, including text from your other chats: the endpoint is for development, and is off by default.

## Development

For testing Rebox itself the API can be forced on by environment variables, without the settings:

| Variable | |
|---|---|
| `REBOX_API=1` | turn the API on |
| `REBOX_API_DEBUG=1` | turn the debug endpoint on |
| `REBOX_API_PORT=N` | the port |

A model can be put through its paces without a person: post a message with `wait: true`, then read `GET /v1/debug/last-request` to see the tail and tools that the message got. For example, to check *Recall*: post a message into one chat, then "do you remember…" into another, and look for the section *From the user's earlier conversations and notes* in `tail`.

## Safety

- The server listens on `127.0.0.1` only. It does not use TLS: do not forward its port.
- The token is a password for your chats and notes: anyone who has it can read them (`GET …/messages`) and have the model answer in your name. It is stored in Rebox's settings and in `local-api.json` (readable by your user only). **New token** in the settings stops the old one.
- A program that runs as your user can read the file, as it could read Rebox's settings, so the API adds no power that such a program does not already have; what it protects is your chats from web pages and from other users of the computer.
- Messages from the API run without Shell and without changing files.
