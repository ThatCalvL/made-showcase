# MADE

**One place to run your coding agents, watch them work and decide what they may do.**

![MADE in demo mode. Agents start in three projects, one asks a question that is answered on a card, and a request to publish a package is denied because nobody answers.](media/made.webp)

*Demo mode with sample data, trimmed. The demo shortens the four-minute wait to eight seconds. The review by a second vendor's agent is still on the roadmap.*

> **This is a showcase, not the product.** MADE is a commercial product in development. Its source code is private. Neither MADE nor this repository is open source: see the [licence](LICENSE).

## What it does

- **Shows every agent on one live graph,** including the agents that other agents start.
- **Turns requests into cards.** When an agent wants to run a command, edit a file or ask a question, you answer on your laptop or your phone.
- **Keeps work apart.** Each session gets its own git worktree and branch, so agents don't overwrite each other or you.
- **Shows what changed,** file by file, for every session.
- **Has an overseer.** One agent starts and follows the others for you, inside limits that MADE enforces in code.

## How a request gets settled

| Step | Who decides | What happens |
| --- | --- | --- |
| 1. An agent asks | Model | It wants to run a command, edit a file or ask a question. The request becomes a card. |
| 2. Rules go first | Code | An edit inside the agent's own worktree is allowed at once, outside protected folders. |
| 3. The overseer | Model | It gets 60 seconds to answer questions or allow safe edits. MADE checks each decision against fixed limits. |
| 4. You | Person | Everything else comes to you. |
| 5. Silence means no | Code | A card nobody answers within four minutes is denied. |

## With a real agent

![A real Claude Code session in MADE. It asks to run git log, and the request is allowed on a card.](media/real-agent.webp)

*Claude Code on Windows 11, running Claude Haiku. No sample data.*

## How it's tested

- 448 tests, none of which calls a real model, agent or network. They run on macOS, Linux and Windows for every change.
- In its recorded run, the overseer passed all six checks, for about 2 US cents in model costs.

## Read some of the code

A few small parts, to show how it's built. They're for reading only, under the [licence](LICENSE).

- [**Approval routing**](samples/approval-routing): who settles a request, and [the tests](samples/approval-routing/routing.test.ts) that pin it down. A step that can't judge a request passes it on. It never allows it.
- [**Change tracking**](samples/change-tracking): what a session changed since it started, straight from git.

## Status

Early preview, October 2026.

- Only Claude Code has full support. Codex and other agents have only been tested with stand-ins so far.
- Real runs have only been on Windows 11.
- MADE isn't affiliated with any of the companies whose agents it runs.

## Early access

Want to try MADE, or use it with your team? Email [heycalvinli@outlook.com](mailto:heycalvinli@outlook.com).

MADE is a product by [Calvin Li](https://www.linkedin.com/in/calvin-li0886/). There's a longer demo, and how it was built, on [the project page](https://calvin-li.vercel.app/projects/made/).

## Licence

Copyright © 2026 Calvin (Yuchen) Li. All rights reserved. You may look at this repository on GitHub. You may not run, copy, change, redistribute or reuse anything in it without written permission. [Read the full licence](LICENSE).
