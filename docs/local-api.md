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
| 400 | `bad_request`, `bad_json`, `not_editable`, `not_regenerable` | the body or a parameter is not valid; the message cannot be edited or answered again |
| 401 | `unauthorized` | no token, or a wrong one |
| 403 | `origin_not_allowed`, `host_not_allowed` | the request came from a web page, or for another host |
| 403 | `not_api_message`, `not_created_by_api` | the API may change or answer again only messages it sent, and delete only the chats and notes it made |
| 404 | `not_found`, `chat_not_found`, `message_not_found`, `note_not_found`, `artifact_not_found`, `version_not_found`, `task_not_found`, `copilot_not_found`, `debug_off` | no such endpoint, chat, message, note, artifact, version, task, copilot; or the debug endpoint is off |
| 405 | `method_not_allowed` | wrong method for the endpoint |
| 409 | `chat_busy`, `task_busy` | an answer is being given in that chat; another task is running |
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

The last messages of the **current chapter** of a chat, without the system prompt (earlier chapters are not listed; start a chapter with `POST …/chapters`).

```json
[
  { "id": "…", "role": "user", "text": "Hello", "createdAt": 1797129061952, "origin": "api", "memory": 3 },
  { "id": "…", "role": "assistant", "text": "Hi!", "createdAt": 1797129061981 }
]
```

`origin` is `api`, `telegram` or `task` for messages that came that way. `tools` (on an answer that called tools) lists the names of the calls in order, a name for each call. `usage` (on an answer, when the provider counted) is `{ "input", "output", "cached" }`: the tokens of the request and of the answer over all its steps, and how many of the input tokens the provider took from its prompt cache (`cached` is absent when the provider does not say). `memory` is the number of finds that were added to a message that pointed back (see *Recall* in the manual). `generating: true` marks an answer that is still being written.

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

### `DELETE /v1/notes/{id}`

Deletes a note that was **added through the API**: `200` `{ "deleted": "…" }`. A note you wrote by hand answers `403` `not_created_by_api`, and an unknown id `404` `note_not_found`.

### `DELETE /v1/chats/{id}`

Deletes a chat that was **made through the API** (`POST /v1/chats`): `200` `{ "deleted": "…" }`. Any other chat answers `403` `not_created_by_api`: a program cannot delete the chats you made yourself.

### `POST /v1/chats/{id}/chapters`

Starts a **new chapter** of the chat, as the button in the input box does: the messages so far become an earlier chapter that the model no longer sees (the last exchanges are carried over), and `search_chat_history` and recall can find them. `201` `{ "chatId": "…", "chapter": 2 }` (the number of the chapter the chat is in now). `409` `chat_busy` while an answer is being given.

### `PATCH /v1/chats/{id}/messages/{messageId}`

Changes the words of a **user message that was sent through the API** (any other message answers `403` `not_api_message`; an answer of the model `400` `not_editable`).

```json
{ "text": "the new words", "resend": true, "wait": true, "timeoutSeconds": 120 }
```

Without `resend` the message is only changed (`200` `{ "chatId", "messageId", "edited": true }`), and what recall found for the old words is dropped. With `resend: true` the message is also **answered again in a new fork** (as *Save & Resend* does), searched for again for the new words, and the answer comes back as for `POST …/messages` (`202` `accepted`, or `200` with `reply` when `wait` is true). Counts against the 20 answers a minute.

### `POST /v1/chats/{id}/messages/{messageId}/regenerate`

Makes a new answer in place of an old one, in a new fork. `messageId` is the answer of the model, or the user message it answers; the user message must have been sent through the API. Body `{ "wait": true, "timeoutSeconds": 120 }` (both optional). Answers as `POST …/messages` does; counts against the limit.

### `GET /v1/settings`, `PUT /v1/settings`

Read and change the settings that decide **how the model is prompted and what it may look up**. Nothing else can be changed through the API: not a key, a provider, a folder, the proxy, the models.

```json
{
  "chatMemory": "all",
  "notesForModel": true,
  "newChatsWebSearch": null,
  "workingRules": true,
  "visualHints": true,
  "injectDefaultMetadata": true,
  "toolResultsInHistory": "turn"
}
```

`chatMemory` is `off`, `chat` or `all`; `toolResultsInHistory` is `turn` or `always`; the rest are `true` or `false` (`newChatsWebSearch` is `null` until it is chosen, and `PUT` accepts `null` to put it back to that). `PUT` takes any of these keys and returns all of them as they are now; another key, or a value that does not fit, is `400` with the allowed ones named. A change applies to the next answer.

### `GET /v1/tasks`, `POST /v1/tasks/{id}/run`

The scheduled tasks (see the manual), and **run one now**, as the button does (its schedule is not touched):

```json
[{ "id": "…", "name": "Digest", "enabled": true, "schedule": { "kind": "daily", "time": "08:00" },
   "chatId": null, "nextRunAt": 1797148800000,
   "lastRun": { "at": 1797083644557, "status": "done", "sessionId": "…", "telegram": "sent" } }]
```

Each task has `createdBy: "model"` when the model made it (Core's task_create, after the user confirmed it or on the autopilot); there is no endpoint to make or remove tasks.

`POST …/run` waits for the run and returns `{ "id", "lastRun" }`; `409` `task_busy` when another task is running or the chat of the task is in use. A task run through the API still goes without Shell and without changing files, and still sends its answer to Telegram if it is set to.

### `GET /v1/chats/{id}/artifacts`, `GET /v1/chats/{id}/artifacts/{artifactId}?version=`

The artifacts the model made in a chat with its Core tools (see the manual, "Core and artifacts"). The list has no text:

```json
[{ "id": "5076d187", "title": "Demo page", "kind": "html", "version": 2, "versions": 2, "chars": 202,
   "createdAt": 1797141949201, "updatedAt": 1797141949300 }]
```

One artifact adds its `content` (the newest version, or `version=N`) and the list of versions, `[{ "n": 1, "createdAt": …, "note": "…" }]`. `kind` is `html`, `svg`, `markdown` or `mermaid`; only the last 20 versions are kept. Reading only: artifacts are made and changed by the model, in a chat where Core is on (a message sent through the API can ask for one like any other).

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

- `messages` is what went to the model, the system prompt and the **per-request block (the tail)** at the end of the last user message (a part of its own, after a label line) included; `tail` is that block on its own.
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
- Messages from the API run without Shell and without changing files. The API can **change or answer again only messages that it sent**, and **delete only the chats and notes that it made**: it cannot rewrite or remove what you wrote.
- `PUT /v1/settings` changes a short list of prompt and memory settings and nothing that opens the computer further (no key, provider, folder, proxy or model).
