# Make the choice clear before Play

## Evidence and limits

The public landing page rendered five recommendations at eight widths. The main control exposed a combined Play and Pause label. Keyboard focus was visible and the recommendation buttons included their track titles in their accessible names. No first choice was marked in the list. At 320 and 375 CSS pixels, the title beside Play occupied zero horizontal space. The desktop placeholder gave no track name.

These checks were silent. They establish the ambiguity before the first play. They make no claim about the sound, streaming or post-play interface. The relevant source at `77488ecf2` is the recommendation list and persistent transport in `src/main.ts`, plus the document audio owner in `src/audio.ts`.

## Decision

Use a visible, reversible selection before playback. Explain a default pick only when the catalog and player agree on its identity. A popularity hint cannot stand in for a selection. Keep a direct Play action and let users change the choice without triggering a media request. When a selection changes during playback, keep Now playing separate from the next choice.

Derive the title and action from the same track identifier at every visible control. Keep long titles distinguishable even when space is tight. Associate controls with their visible track and collection. Use [accessible naming](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html) and the [button pattern](https://www.w3.org/WAI/ARIA/apg/patterns/button/). Retain focus when state changes. Report playback only after successful media confirmation. Handle a [rejected play request](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play) with an explicit retry.

## Delivery and rollback

Check [theme.tools](https://github.com/heymegabyte/theme.tools) for existing controls and tests first. Qualify the shared choice and state behavior in a packed consumer and a second appropriate host. Preserve this site's ranking rules, persistent engine, route metadata and user choices. Never let a delayed callback from an older choice overwrite the current one.

Use synthetic titles and a silent fake player for automated tests. No listener events or real media are required for selection. Record focus, visible identity, selected item, state and request count. After design review, keep rollout disabled until the product owner verifies both layouts and approves release. Disable the new control and restore the last qualified build on regression without replacing a playing element.
