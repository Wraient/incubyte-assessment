# AI session history

Every AI session used on this assessment, unedited. The whole project was
built in two T3 Code threads; the AI models ran inside them.

## `t3code/` — the two T3 Code threads (start here)

Exported from T3 Code's local store (`statev2.sqlite`), one row per line,
in the order T3 Code recorded them.

| Thread | What happened |
|---|---|
| [`74841427-…/`](t3code/74841427-ffd9-4493-a16c-ddae3a0d9a22/) | Main build on Muse Ember 1.1: brief triage, Bee spec, TDD slices 1–6, Vercel and Neon setup, council reviews. |
| [`1d98cd04-…/`](t3code/1d98cd04-fd2f-4996-9bc8-2fb76d230f44/) | Continuation, first on Muse Ember 1.1, then Claude Code (Claude Opus 5.5): slice 7, the Stubly redesign, event details, deployment and the subdomain, UI fixes, speed work, final tests and README. |

Each thread folder has:

- `transcript.md` — every user and assistant message in order, verbatim.
  The easiest way to read a session on GitHub.
- `<thread-id>.jsonl` — the full raw record: the thread, its messages, and
  every turn item (tool calls, command output, reasoning summaries,
  errors) exactly as T3 Code stored them.
- `child-*.jsonl` — sub-agent threads the main thread started, such as
  the per-slice council reviews (DeepSeek V4.1 Flash and Muse Spark via
  OpenCode, Muse Ember) and a database-latency investigation.
- [`t3code/_index.json`](t3code/_index.json) lists every exported thread
  with its provider, start time and size.

## Provider-native logs

The same sessions as each tool saved them on disk:

| File | Tool | Covers |
|---|---|---|
| `2026-12-11-claude-code-session.jsonl` | Claude Code | Opening runs of the main thread: brief triage, stack and hosting choices |
| `2026-12-11-muse-ember-main-session.jsonl` | Muse Code | Main build session (thread `74841427`) |
| `2026-12-12-muse-ember-session.jsonl` | Muse Code | A short run that was blocked by a filesystem/network outage |
| `2026-12-12-muse-ember-continuation-session.jsonl` | Muse Code | Muse part of thread `1d98cd04`, through deployment |
| `2026-12-12-codex-stubly-redesign-session.jsonl` | Codex | The Stubly UI redesign |
| `2026-12-12-claude-code-continuation-session.jsonl` | Claude Code | Claude part of thread `1d98cd04` |

## Redactions

Allowed by the brief and applied only to these copies: personal email
addresses are replaced with `[redacted-email]`. No credentials appear in
the sessions: database URLs and signing secrets were never printed.
