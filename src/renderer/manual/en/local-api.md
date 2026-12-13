# Local API

A program on your computer (a script, a launcher, a note-taking tool) can put a message into a Rebox chat and get the answer, or add a note, through an HTTP interface on `127.0.0.1`. It is also how Rebox can be tested without a person at the keyboard.

## Turning it on

It is **off by default**. In **Settings → Local API** switch it on: Rebox shows the address (by default `http://127.0.0.1:47831`) and a **token** that every request must carry (`Authorization: Bearer <token>`). **New token** stops the old one. Programs can read the address and the token from the file `local-api.json` in Rebox's data folder, which is readable by your user only.

## What it does

- list chats, make a new one, read the last messages of a chat;
- **put a message into a chat** and, if you ask, wait for the answer: the chat keeps its model, web search and knowledge bases as you set them (set a chat up once, then post into it);
- add a note and search notes;
- for development, show the last requests sent to the model: the messages with the per-request block, and the tools (switch on **Developer endpoint**).

The full reference with examples is in the repository: [docs/local-api.md](https://github.com/reproart/rebox/blob/main/docs/local-api.md).

## Safety

- The server listens on `127.0.0.1` only, and every request needs the token. A request that comes from a **web page** (it carries an `Origin` header) is refused even with the token, so a page in your browser cannot use it.
- A message from the API is marked **API** and its answer runs **without Shell and without changing files**, like a message from Telegram, because nobody is there to confirm.
- At most 20 answers a minute can be asked for, and a chat that is giving an answer refuses a second one.
- The API works **while Rebox is open**; with the window closed, requests get `503`.
- The token opens your chats and notes: treat it like a password.
