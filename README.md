<h1 align="center">
<img src="./assets/icons/128x128.png" width="40"><br>
Outbox
</h1>

<p align="center">
<em>The stable line of <a href="https://github.com/reproart/rebox">Rebox</a>, a lean desktop client for AI models — a fork of <a href="https://github.com/chatboxai/chatbox">Chatbox Community Edition</a> v1.21.1.</em>
</p>

<p align="center">
<a href="https://github.com/reproart/outbox/releases"><img alt="Releases" src="https://img.shields.io/github/v/release/reproart/outbox?include_prereleases&style=flat-square"></a>
<a href="https://github.com/reproart/outbox/actions/workflows/build.yml"><img alt="Build" src="https://img.shields.io/github/actions/workflow/status/reproart/outbox/build.yml?style=flat-square"></a>
<img alt="License" src="https://img.shields.io/badge/license-GPLv3-blue?style=flat-square">
</p>

## What this is

Rebox moves fast: a new version every few hours, with new features. **Outbox is the same app on a calmer track.**
It starts from a Rebox release that was tested (Outbox 1.0.0 is Rebox 0.1.115) and takes in **fixes only**:
regressions, data loss, security, broken builds. No new features come in from the development line.

- **The same code, another name.** Only the name, the application id (`io.github.reproart.outbox`), the link scheme
  (`outbox://`) and the update source differ. Features, settings and the manual are Rebox's.
- **Side by side with Rebox.** Outbox has its own data folder and its own updates: it is installed next to Rebox
  (or instead of it) without touching its settings. To move your settings and chats, use *Settings → General →
  Backup* in one and import in the other.
- **Updates come from this repository only.** Outbox checks [Releases](https://github.com/reproart/outbox/releases)
  once a day and downloads a new version only when you click it.

## Where the code lives

**This repository is a mirror.** It is written by a script from the branch `stable` of
[reproart/rebox](https://github.com/reproart/rebox), never by hand, so **please send pull requests and issues to
[rebox](https://github.com/reproart/rebox)**; a fix that is taken into the stable line shows up here with the same
commit message (and a note of the commit it came from).

## Rebox, in full

Everything about what the app does, what it connects to (nothing but the providers, search engines and servers you set
up yourself), how to build it and its manual is in the
[Rebox README](https://github.com/reproart/rebox#readme) and the app's own help.

## License

GPLv3, as Chatbox Community Edition and Rebox. Copyright © Chatbox contributors, Rebox contributors, Outbox contributors.
