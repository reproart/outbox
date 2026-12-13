# Core and artifacts

**Core** is the built-in server of Rebox's own functions for the model. It runs inside the app (no process, no network) and is **on** in a new profile; in a profile you already had, switch it on in the hammer menu of the input box or in **Settings → MCP → Builtin MCP Servers**.

## Artifacts

When the model makes a page, a small app, a diagram or a longer document that you will keep or reuse, it makes an **artifact** instead of pasting it into the message. The artifact opens in a panel on the right of the chat; in the message there is one line, *Made: title · v1*, with a button that opens the panel again.

- **Kinds:** an HTML page or app (one file, shown in a sandbox with no network), an SVG picture, a Markdown text, a Mermaid diagram.
- **Changes are versions.** When you ask for a change, the model edits the artifact with small replacements, not by sending the whole page again, and the panel shows the new version at once. The **v2** button lists the versions (the last 20) so that you can look at an earlier one.
- **The panel hides.** The cross closes it; the icon in the header (it appears in a chat that has artifacts) opens it again. Nothing is shown until the model makes something.
- **Take it with you:** copy the text, **Save as file** (`.html`, `.svg`, `.md`, `.mmd`), or open an HTML page full screen.
- An artifact belongs to its chat: it is saved, exported and deleted with it. A chat holds up to 30 artifacts.

Artifacts are made only in chats where Core is on (a copilot's profile can leave it out) and not for messages from Telegram, where nobody could see the panel.

## Questions about Rebox itself

When you ask how Rebox works or how to set something up ("how do I link Telegram?", "where is the API token?"), the model looks it up in this manual (it finds the sections that fit your words, in your language) and answers from it instead of from memory.

## Scheduled tasks made by the model

When you ask for something that repeats ("every morning at 8 send me the news", "remind me on Friday at 9"), the model makes a **scheduled task** (see Scheduled tasks). Because a task makes the model run by itself later, **you are asked first**: a window shows the name, the schedule, whether the answer goes to Telegram, and the whole prompt. There is no "Always allow" there, only **Allow once** or **Deny**. The task shows on the Tasks page as *made by the model*, and the line in the chat has a **Remove** button.

- The model may have **at most 10** tasks of its own at a time; it can list yours to avoid repeating one. It can **pause, resume or delete the tasks it made**, never yours.
- It makes tasks only from your messages in the app, never from a message that came from a task, Telegram or the API, so a task cannot make more tasks.
- A task's prompt must say everything it needs: it runs in a new chat that does not have your conversation.

### Autopilot

**Settings → MCP → Core → Autopilot** (off by default) lets the model make tasks **without asking**. The limits stay: at most 10 of its own and **at most 3 new ones an hour**, a task never sends to Telegram, and every task shows in the chat with its **Remove** button. Turn it on only if you trust the pages and files your chats read.

## What Core costs

Its tools (artifacts, the manual, tasks) add about 800 tokens to every request while Core is on. Switch it off if you never need it.
