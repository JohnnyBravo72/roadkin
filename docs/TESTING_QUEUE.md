# Testing queue

Live tests waiting for the project owner, newest at the bottom (D75). Building doesn't wait for them. A step that fails becomes a bug task, which goes before new features.

How to use it: check that Settings › About shows at least the version of the entry, do the steps, and report what happened. Claude Code writes the result and the date into the entry; nothing is deleted. Never dial 112 in a test. No names, positions or log entries in this file: the repo is public.

| Status | Meaning |
|---|---|
| Waiting | Merged and live, not tested yet |
| Not live yet | Built, waiting for its merge |
| Passed, Failed | With the date; a failed one names its bug task |

## Entries

### 1. The inbox behind Home's bell (M6 task 3, RK-212)
Version 0.6.0 · **Not live yet** · two devices, A and B, each with its own account

1. A asks B to be friends (end the friendship first if needed). On B, Home's bell shows a gold number without a reload. Tap the bell, then the entry: Friends › Requests opens.
2. B accepts. A's bell counts, and the entry says that B accepted.
3. A posts a ride-out for everyone, B asks to join, A accepts. Each sees the other's step in the inbox.
4. A moves the meeting point twice. B's inbox has one "Plan changed" entry, not two.
5. A takes B off the ride. B's inbox says "You're no longer on this ride-out", without a name or a reason, and that entry opens nothing.
6. Tap Mark all read. The dots and the number go.
