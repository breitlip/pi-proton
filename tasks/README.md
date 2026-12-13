# pi-proton — task tracker

Lightweight, file-based task tracking. **No external issue tracker** — each task
is a markdown file in this folder, versioned with the code.

## Status legend

| status        | meaning                                           |
| ------------- | ------------------------------------------------- |
| `todo`        | not started                                       |
| `in-progress` | actively being worked                             |
| `blocked`     | waiting on something (credentials, ToS, external) |
| `done`        | complete (acceptance criteria all ticked)         |
| `dropped`     | decided not to do                                 |

## Index

| task                       | status | priority | file                               |
| -------------------------- | ------ | -------- | ---------------------------------- |
| Deploy on m5 (Bridge host) | todo   | medium   | [deploy-on-m5.md](deploy-on-m5.md) |

## Conventions

- **One file per task.** Update the `Status` field as work progresses.
- **Closed tasks** (`done`/`dropped`) live in `tasks/done/` and are removed from
  the index.
- **Acceptance criteria** are the checkboxes that must all be ticked for `done`.
- **Notes / Log** holds dated entries (decisions, findings, blockers) — append,
  don't rewrite history.
- **Don't commit automatically.** Leave changes in the working tree for review.
