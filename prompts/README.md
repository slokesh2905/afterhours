# Assessment chat history

The files below are the original session records, exactly as each tool saved them. They have not been summarised, edited or converted. Each session's date and time is in its file name (local time, UTC+05:30).

## Redactions

As the assessment allows, personal information and local file paths were replaced in place. Email addresses became `[redacted-email]`, the applicant's name became `[redacted-name]`, a university domain became `[redacted-domain]`, and the Windows account name inside paths and listings became `[redacted-user]`. Nothing else was changed, and every line is still valid JSON.

## OpenAI Codex (`codex/`)

Original build of the app, December 10, and the v2 implementation, December 12. Codex saves each session as a `.jsonl` file.

| File | Notes |
| --- | --- |
| `rollout-2026-12-10T22-41-55-…-aee9-….jsonl` | Main session. Begins with the assessment brief |
| `rollout-2026-12-10T22-46-18-…-affa-….jsonl` | Main session. Begins with the assessment brief |
| `rollout-2026-12-10T22-46-30-…-dfbb-….jsonl` | Main session. Begins with the assessment brief |
| `rollout-2026-12-10T22-46-37-…-fc67-….jsonl` | Main session. Begins with the assessment brief |
| `rollout-2026-12-10T22-46-12-…-9a8a-….jsonl` | Codex review session for another session's actions |
| `rollout-2026-12-10T22-46-18-…-b080-….jsonl` | Codex review session for another session's actions |
| `rollout-2026-12-10T22-46-30-…-e00d-….jsonl` | Codex review session for another session's actions |
| `rollout-2026-12-10T22-46-37-…-fcc4-….jsonl` | Codex review session for another session's actions |
| `rollout-2026-12-12T18-15-37-…-9700-….jsonl` | Session started in this repository on December 12 |
| `rollout-2026-12-12T21-04-16-…-fe39-….jsonl` | v2 implementation session. Begins with the v2 plan |

## Claude Code (`claude-code/`)

Brainstorming, planning, verification and documentation for v2, then the seat holds and waitlist priority feature. Claude Code saves each session as a `.jsonl` file.

| File | Notes |
| --- | --- |
| `a74c9357-adcd-4cf4-bfe4-af4fd37d075d.jsonl` | Planning and verification session for v2 |
| `9c880152-e4aa-4ac5-885a-f7733db0cbff.jsonl` | Seat holds and waitlist priority: brainstorming, design, plan and test-first implementation (December 13). Snapshot taken while the session was still open; refresh it when the session ends |

## Claude Design

The conversation that produced the redesign boards is a public share link rather than a saved file:

[Claude Design conversation](https://claude.ai/share/03177d38-5859-474a-a5ad-a992ec13d084)

The boards themselves are described in [docs/design](../docs/design/README.md).
