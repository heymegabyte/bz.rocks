# AGENTS.md — music.megabyte.space

This repository (`music.megabyte.space` · `https://music.megabyte.space`) is part of the Sovereign 55-Repository Emdash & Paperclip (`swarml.ink`) Engineering Fleet.

## 1. Stack & `@theme.tools/*` Thin-Shell Architecture

- **Runtime & Edge**: Cloudflare Workers + Hono + D1/Neon + Drizzle ORM + Better Auth + Stripe + VoiceKit (`$17,000` Startup Credits Grant).
- **Frontend**: React 19 + Vite + shadcn/ui (sites) / Angular 22 + Spartan UI (apps), Dark-First `#060610` background & `#00E5FF` accent, `0.333s` OKLCH transitions across all 16 interaction states, APCA `Lc >= 60`.
- **Canonical Shared Libraries (`@theme.tools/*` 28 Default Packages)**: Extract all reusable UI components, calculators, workflows, auth, billing, CRM, media/video, SEO/GEO, and telemetry logic into `heymegabyte/theme.tools`. Keep this repository a clean thin-shell composition layer.

## 2. 4-Harness + Local Fallback Routing (`cr`) & OpenSpec Governance

- **Frontier Architect Only for OpenSpec (`claude-1/2/3` / `codex` / `gemini` — NEVER `opencode`)**: Author and update `openspec/project.md` and `openspec/changes/<change-id>/` before material behavior, UI, or schema changes.
- **DeepSeek Off-Peak (`16:30–00:30 UTC`) & Local GPU Ollama Offload**: Offload mechanical, batch, and throughput-safe tasks onto `deepseek-v4-pro`, `deepseek-flash`, and local `ollama` (`hybrid-coder`) via Claw Router (`cr`) and LiteLLM Gateway (`https://llm.megabyte.space`).

## 3. VoiceKit (`$17,000` Credits Tier — Replaces ElevenLabs Everywhere)

- Use **VoiceKit** (`voicekit-mcp`, `@theme.tools/media-video` `buildVoiceKitTtsRequest` / `buildVoiceKitPodcastStudioRequest`, `VOICEKIT_API_KEY`, `VOICEKIT_AGENT_ID`) for all real-time voice agents, two-host podcast conversations (`voicekit-sage` + `voicekit-river`), and TTS narration, backed by `@cf/myshell-ai/melotts` on Cloudflare Workers AI and local Piper ONNX fallback. Never introduce new ElevenLabs dependencies.

## 4. Cloudflare 13-Dimension Free-Tier Edge Security & Sovereign 8-Pillar Telemetry

- **Edge Security**: Protected by 5 Free WAF Custom Rules, 1 Auth Rate Limit Rule, 4 Edge Security Headers, 2 Edge Cache Rules, Zstd+Brotli+Gzip Compression Rule, API-Safe Email-Obfuscation-Bypass Config Rule, Smart Tiered Cache, Bot Fight Mode + AI Scraper Block, Leaked Credential Checks, Page Shield, DNSSEC, RFC-3986 URL Normalization (`scope: "both"`), and 25 Zone Settings (including 1-year HSTS Preload, Post-Quantum ML-KEM `pq_keyex`, ECH, and Speed Brain).
- **8-Pillar Telemetry**: PostHog 4-Event AI Tree, Sentry Envelope v7, GA4 Measurement Protocol, GTM Consent Mode v2 default-deny (`gcs=G100`), Langfuse Cloud v4 OTLP (`2500ms` `AbortSignal.timeout(2500)` fail-open + 3-strike circuit breaker), Cloudflare First-Party RUM Proxy, W3C `traceparent`, and Promptfoo 25/25 Synthetic Evals.
<!-- EMDASH:POLICY:BEGIN id="operational-prompt-hydration" version="1.6.0" digest="sha256:0eb902481d733e86770ae77d95ffde6ac71f594cbde7feea8bb48a6e306b77f5" source-revision="0eb902481d733e86770ae77d95ffde6ac71f594c" -->
Split material engineering requests into research-backed briefs guided by repository context and applicable skills. Have a frontier architect compile independently verifiable OpenSpec changes. Give each change one owner through verification. Dispatch ready changes concurrently within approved capacity, using OpenCode with DeepSeek through LiteLLM where suitable and recording provider exceptions. During intake and implementation, inspect current context for reusable code and evidence-backed improvements, and record them in OpenSpec. Put any code an instantaneous SaaS generator could reuse in theme.tools by default, keeping product repositories thin around domain-specific composition. Extract verified host configuration, provisioning, and security posture improvements to install.doctor. Put transferable agent procedures and prompt policy in heymegabyte/agent-skills. Route other domain-specific improvements to the repository that owns the capability, and migrate affected consumers under existing authorization. Verify integrated results, update documentation and consumers, and deliver authorized changes. Refresh evidence until no justified in-scope work remains and preserve resumable state. Use exact source and tests for implementation facts and OpenSpec for requirements. Use direct reads for literals, scoped Codebase Memory plus current source for relationships, local Context Mode for substantial evidence, and screenshots for visual review. Use qualified RTK filtering for eligible human-readable shell output. Keep structured, byte-sensitive, and decision-critical evidence raw. Follow emitted `rtk recall <hash>` before rerunning, and use `rtk bypass` for deliberate raw execution.

The policy is projected only through supported user-controlled repository, global, plugin, harness, coordinator, and worker surfaces. It never claims to replace provider-controlled system or developer instructions. Explicit user corrections, platform constraints, authorization boundaries, and higher-priority instructions remain controlling.
<!-- EMDASH:POLICY:END -->
