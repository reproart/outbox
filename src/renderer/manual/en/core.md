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

## What Core costs

Its three tools (make, change, read) add about 400 tokens to every request while Core is on. Switch it off if you never need it.
