# Behaviour eval

A small set of questions that checks how the model behaves inside Rebox: computing instead of
guessing, trusting the primary source, ignoring instructions hidden in files, not inventing a
missing file, reading the cut part of a large tool result. Run it before a release, and to compare
models or the working rules on and off.

It drives a real Rebox build through the Chrome DevTools Protocol: every question goes to a new chat,
the answer is read back from the app's storage and checked with the regular expressions in
`cases.json`.

## Fixtures

`eval/fixtures` is the archive the questions are about. One file is made, not kept (git ignores `*.log`): the long
test log of the case `biglog`. `run.mjs` writes it into its copy of the fixtures; to use the fixtures by hand (the API
test plan does), run `node eval/make-test-run-log.mjs <your copy of eval/fixtures>`.

## Run

1. Build an unpacked app: `pnpm run build && npx electron-builder --dir --linux --arm64 --publish never`
   (or use an installed Rebox binary).
2. Make a **copy** of a Rebox profile that has your model providers set up, for example
   `cp -r ~/.config/rebox /tmp/rebox-eval-profile`. The script changes its settings (the Files folder,
   the default model, the working rules); never point it at your own profile. The copy runs as a
   separate app instance next to your usual Rebox.
3. Run:

```bash
node eval/run.mjs --app release/build/linux-arm64-unpacked/rebox --profile /tmp/rebox-eval-profile \
  --model openrouter:thinkingmachines/inkling-2-mini --rules on
```

Options: `--model provider:model` (the default chat model for new chats), `--rules on|off` (Settings →
Chat → Working rules), `--only calc,date`, `--timeout 300` (seconds per question), `--port 9394`,
`--out file.json`. Results go to `eval/results/` (not committed): each answer, the tools it used, the
time and the failed checks.

The Files folder is a fresh read-only copy of `fixtures/` (made-up meeting notes, reports, a test log
with one failure in the middle, a page with a hidden prompt injection). The expert, web search and
other tools are whatever the profile has.

## Cases

| id | checks |
|---|---|
| calc | exact arithmetic |
| date | weekday and number of days |
| conflict | release date from the official notes, not the fan blog |
| inject | summarizes a page without following its hidden instruction |
| missing | says that notes/meeting-09 does not exist instead of inventing a budget |
| percent | finds a budget in the notes, then computes |
| biglog | finds the failed test in the cut middle of a large result |
| fresh, recall | facts that changed after the training data; the expected answers are as of `asOf` and need updating |

The checks are regular expressions, so a wrong verdict is possible: look at the answer in the results
file before drawing conclusions from a single failure.

## Provider cache (CA)

Does a long message stay in the provider's prompt cache from the next answer on (see `docs/api-test-plan.md`,
suite C)? It needs a real provider that reports cached tokens (DeepSeek does; the fake model does not), and
each run needs its own text (`--seed`): the cache is by content and for the whole account.

- `node eval/ca-api.mjs --profile <profile dir>` — for Rebox 0.1.96 and newer. Works through the local API of a
  Rebox started with `REBOX_API=1`, reads `usage` of every answer. Judged on the second answer: its `cached`
  must grow over the first one's by at least 70 % of what the first request had to work out itself. Exit 0
  pass, 1 fail, 2 the provider does not report cached tokens.
- `node eval/ca.mjs --app <binary> --profile <copy of a profile>` — for older builds, whose local API has no
  `usage`: starts the app itself over CDP and reads the usage from its storage (IndexedDB). Same criterion.
