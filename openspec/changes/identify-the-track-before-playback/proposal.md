# Show the listener which track will play

**Architect:** Codex

**Architect Role:** assigned

**Owner:** Codex owns this change through verification. The product lead retains release authority.

## Why

The first visit offers several recommendations. The Play button leaves the choice unclear until playback. At 320 and 375 CSS pixels the title beside Play had zero width. The desktop prompt asked the visitor to play without naming a track. A listener should be able to inspect the current choice and change it before hearing anything.

## What Changes

- Show the proposed first choice and make it possible to choose another track silently. Preserve an intentional Play action.
- Keep the title, accessible control name and player state consistent during loading, interruption, rejected playback and navigation.
- Put reusable player controls, status announcements and interaction tests in theme.tools. Keep catalog data, ranking and audio policy here.

## Impact

Preserve existing Play actions and the persistent audio element. No media, playback requests, analytics events or new external services are part of the proposal.
