# AI session exports

Raw, unedited provider session logs for every AI session used on this
assessment, as required by the brief. File names carry the session
date; contents are the harness-native JSONL logs, copied verbatim.

- `2026-12-11-claude-code-session.jsonl` — Claude Code session for the
  opening runs of the work thread (brief triage, stack and hosting
  decisions, architecture visualisation).
- `2026-12-11-muse-ember-main-session.jsonl` — Muse Ember session
  covering the main build: Bee spec workflow, TDD slices 1–6,
  Vercel/Neon setup, council fixes, and the late price-history race fix.
- `2026-12-12-muse-ember-session.jsonl` — Muse Ember session from the
  final blocked run (filesystem/network outage investigation).
- `2026-12-12-muse-ember-continuation-session.jsonl` — continuation
  session that recovered the work, verified the build, finished
  Slice 7, deployed the Stubly redesign, and added the event-details
  slice. Exported before the final submission commits, so it ends
  just before them; the T3 thread record itself is complete in T3 Code.
- `2026-12-12-codex-stubly-redesign-session.jsonl` — Codex session for
  the Stubly UI redesign (ticket reveal, instant catalogue, artwork).

Secrets were masked in terminal output at the source (database URLs,
signing keys), so these exports contain no live credentials. Short-lived
demo JWTs appear in tool outputs for the throwaway demo account named
in the top-level README.
