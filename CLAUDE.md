# MacIntake (SmartMac AI): project context

Handoff notes for Claude Code. Last updated 13 Dec 2026. Read this first, then `docs/PROMPT_LOG.md` for the history of how the app was built.

## What this is
A mobile-first inventory app for a small used and new **MacBook reseller in Bangladesh**. The users are the **shop owner and staff**; customers never see it. The app is also the subject of the owner's **MSc thesis** ("SmartMac AI", Jahangirnagar University IIT template), in `docs/thesis/`.

Core flow: **Intake** (photo → AI reads specs/serial → lock checks) → **Stock** (For sale / On hold / Sold) → **Sales** → **Dashboard** (revenue, profit, stock value, exports). There is also a chat **Assistant** that can answer questions and propose changes, and **Buyer match** recommendations.

Prices are BDT, shown as ৳1,25,000 (lakh grouping). Timezone Asia/Dhaka.

## Stack
- Next.js 15 (App Router, Turbopack), React 19, Tailwind 4, TypeScript, zod.
- Supabase (Postgres, Storage bucket `product-photos`, RLS, triggers, cron). Migrations are in `supabase/migrations/0001…0006`.
- Vercel AI SDK v7 (`ai`, `@ai-sdk/google|openai|anthropic`). The provider is chosen by `AI_PROVIDER`: google (default), openai or anthropic. See `src/lib/ai/provider.ts`, which has Gemini fallback chains for free-tier limits.
- Vitest (40 tests), `tsc --noEmit` is clean. `npm run lint` is **broken**: it uses an old ESLint config format and has not been fixed.
- Remote: `github.com/Aiman-Shafi/macbook-inventory`, branch `main`. Hosted online (Vercel + an online Supabase project); no deploy config is in the repo.

## Run locally
```bash
open -a Docker            # Docker Desktop must be running
npx supabase start        # local Supabase at http://127.0.0.1:54321 (DB container: supabase_db_macbook-intake-inventory)
npm run dev               # http://localhost:3000   (npm run dev:phone to open from a phone on the same Wi-Fi)
npm test && npm run typecheck
```
To make the dev server re-read env vars, touch `next.config.ts` (it restarts).

### Environment (`.env.local`, git-ignored; never put real keys in `.env.example`)
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AI_PROVIDER`, `AI_VISION_MODEL`, `AI_ASSISTANT_MODEL`, `AI_MONTHLY_SPEND_CAP_USD`, `GOOGLE_GENERATIVE_AI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `WEBSITE_WEBHOOK_SECRET`, `DEEPGRAM_API_KEY`, optional `AI_VOICE_MODEL` (default gpt-4.1-mini), `AI_VOICE_TTS_MODEL` (default gpt-4o-mini-tts), `AI_VOICE_TTS_VOICE` (default alloy).

Current state: Gemini (`gemini-3.5-flash`) is the default model; `.env` has a real `OPENAI_API_KEY` for the voice brain, used only for text (owner has limited OpenAI credit — OpenAI TTS is disabled in the UI, see below); Anthropic key empty. Deepgram key is set in `.env.local` but still lacks the Member role (see Blocker). `.env.local` points to the **local** Supabase and overrides `.env` for any variable it also declares, even with an empty value — don't add placeholder `KEY=` lines there for keys that are set in `.env`, they silently win and disable the key.

## Hard rules (from the owner)
- **Production (hosted Supabase `kffmrlgmixxddsplkfoq`, Vercel): only when the owner asks in chat for that specific action** (owner's decision 13 Dec 2026, replacing the old "never" rule). Default to the local Supabase; confirm before anything destructive there. Commit or push only when the owner asks.
- **Login: one admin, no sign-up** (owner's decision 14 Dec 2026). Roles may come later; don't add sign-up, magic links or other providers unless asked.
- Every AI write goes through a **Confirm card**. Assistant tools never change data directly; they return `confirmation_required` and the owner taps Confirm. Keep that for any voice or agent feature.
- Do not send the owner's personal details to external services.

## Login (Supabase Auth, added 14 Dec 2026, uncommitted)
- `src/middleware.ts` gates everything: no session → pages redirect to `/login?next=…`, API routes return 401 JSON. Public: `/login`, static files, `sw.js`, `voice/`, `icons/`, `catalogue/`, and `/api/webhooks/website-order` (it checks its own `x-webhook-secret`). It uses `getUser()`, which verifies the session with Supabase Auth.
- `src/app/login/page.tsx`: email + password, `signInWithPassword` in the browser; `next` only accepts same-app paths. Sign out is in `AppShell` (sidebar button, mobile header icon).
- `src/lib/supabase/client.ts` is now a cookie-based `createBrowserClient` (`@supabase/ssr`), used only for sign-in/out. All data access is unchanged: API routes still use the service-role client, and RLS is still not enabled.
- The single admin is created with `node --experimental-strip-types scripts/create-admin.ts <email>` (asks for the password without echo, or reads `ADMIN_PASSWORD`; `--reset-password`; refuses a second account; refuses non-local unless `--allow-remote`). Sign-up is off in `supabase/config.toml` (applies after `npx supabase stop && npx supabase start`).
- Local test admin: `LOCAL_ADMIN_EMAIL` / `LOCAL_ADMIN_PASSWORD` in `.env.local` (git-ignored).
- **Online project `kffmrlgmixxddsplkfoq` (set up 14 Dec 2026, owner's request):** schema matches local (migrations 0001–0005 recorded as applied; 0003 was missing and was applied, so the reservation trigger and pg_cron job now exist). Online data was replaced with local real data (10 units incl. draft MB-2612-025, 3 sales, 18 photos; no DEMO units, no demo market prices); backup of the previous online data and its 12 photos is in `../macintake-online-backup-2026-12-14/`. Sign-ups are off. Still to do: Site URL (needs the Vercel domain) and the admin account: `node --experimental-strip-types scripts/create-admin.ts <email> --env-file=.env --allow-remote` (owner types the password). `.env` points online; **`.env.local` was switched to the online project too (found 14 Dec 2026), so `npm run dev` and scripts reading `.env.local` now hit live data** — for local work use `npx supabase status -o env` (API_URL, SERVICE_ROLE_KEY); `SUPABASE_DB_PASSWORD` is in `.env.local`. Use `npx supabase db query --remote --read-only` for checks.
- Sealed (brand-new) MacBooks may be listed without a serial (owner's decision 14 Dec 2026): migration `0006_sealed_serial_optional.sql` relaxes `enforce_publish_locks` for `condition_grade = 'sealed'` (an entered serial must still be ≥8 chars; used units still need one), and the intake page no longer lists serial as missing for sealed units. Applied locally and online (14 Dec 2026).
- Local fix 14 Dec 2026: MB-2612-033 (brand-new MBP 14 M4 16/512) sale corrected from ৳12,58,85,586 to ৳2,15,000 (cost ৳1,95,000), with audit entries.
- `public/sw.js` cache bumped to v2 and no longer caches redirects or `/login` (it would otherwise have stored the login redirect under `/intake`).
- Not done yet: `audit_log.actor_name` / `created_by` still default to 'dev-owner' (could record the admin's email); pages don't specially handle a 401 if the session expires mid-use (next navigation redirects to login).

## Deepgram Voice Agent mode (prototype, added 14 Dec 2026, uncommitted)
- A second voice mode beside the classic one. The Assistant header has a "Voice: Classic / Agent" toggle (saved in localStorage). Agent mode opens one WebSocket to `wss://agent.deepgram.com/v1/agent/converse` (auth: `['bearer', <30 s token>]`), and Deepgram listens (Nova-3), thinks (Deepgram-managed OpenAI `gpt-4.1-mini`, env `AI_AGENT_THINK_MODEL`) and speaks (Aura-2, env `AI_AGENT_VOICE`). Turn-taking and barge-in are Deepgram's (`UserStartedSpeaking` clears queued audio).
- `GET /api/voice/agent` returns the token and the full Settings: the shared prompt from `src/lib/ai/assistant-prompt.ts` (now also used by `/api/assistant/chat`) and the 10 assistant tools as client-side functions (JSON Schema via the AI SDK's `asSchema`). The browser runs each `FunctionCallRequest` through `POST /api/voice/agent/tool`, which validates the arguments and runs the same tool; its result is added to the chat as a tool part, so Confirm cards render exactly as in typed chat. Voice still never writes data.
- Client: `src/lib/voice/use-voice-agent.ts` (mic 16 kHz via the existing worklet, plays 24 kHz linear16 with Web Audio, KeepAlive every 5 s, ends after 60 s idle because billing is per minute of connection). Earlier chat text is passed as `agent.context.messages`.
- Cost: Deepgram Voice Agent Standard tier, about $0.075/min of open connection (pricing page, Dec 2026), LLM included, so it does not touch the OpenAI credit.
- Verified 14 Dec 2026 with the live API (text injected with `InjectUserMessage`, since the browser pane blocks the mic): settings accepted, read tool (`inventory_summary`) and write tool (`mark_sold` → Confirm card in the real UI, then cancelled), Deepgram-reported total latency 1.7–2.7 s including a tool call (classic mode measured ~3.9–4.1 s). Not yet tested: a real microphone, speaker echo (use headphones if the agent hears itself), and phones.
- Found and fixed while testing: the voice rule to *say* codes as "M B 2612 588" made the model also pass that form to tools. The prompt now says to write MB-2612-588 in tool calls, and `src/lib/ai/identifier.ts` (`normalizeIdentifier`, tested) turns spoken codes and spaced-out serials back into stored form in `findUnits` and `check_serial`, for both voice modes.

## Stock paging, New/Pre-owned, agent upgrade (14 Dec 2026, uncommitted)
- "New" = `condition_grade = 'sealed'`, "Pre-owned" = anything else (`src/lib/units/condition.ts`, badge `src/components/units/ConditionBadge.tsx`). Shown on Stock rows, the unit page and Buyer match cards.
- Stock: server-side pages (`/api/inventory?page=&pageSize=`, returns total/pages; without `page` the old unpaged list is returned for Intake). `condition=new|used` filter; the days filter now runs in the query. Page and condition are kept in the URL, so Back from a unit returns to the same page.
- Buyer match: Condition Any / New / Pre-owned, filtered before TOPSIS (`BuyerRequest.condition`); also in the `recommend_for_buyer` and `search_units` tools; `inventory_summary` returns `for_sale_by_condition`.
- Voice Agent: listens with Flux (`flux-general-en`, `version: v2`, `eot_threshold` 0.8, `eot_timeout_ms` 4000), male voice `aura-2-arcas-en`, `agent.greeting` by Dhaka time (`src/lib/voice/agent-greeting.ts`), agent-only prompt rules (`AGENT_RULES`). Soft barge-in: on `UserStartedSpeaking` the reply is ducked and `BargeInGate` (`src/lib/voice/barge-in.ts`, tested) cuts it only after ~250 ms of real voice (or a user transcript), else resumes after 1 s. Filler "One moment." via `InjectAgentMessage` (queue) if a tool takes >0.9 s; `end_conversation` client function hangs up after the goodbye. Verified live against Deepgram with injected text (reply latency 1.3–2.2 s); not yet tried with a real mic.
- `scripts/dev-local.sh` (launch config `macintake-local`, port 3001) runs the app on the local Supabase whatever `.env.local` says.

## Assistant evaluation (thesis RQ2, 13 Dec 2026)
- `eval/assistant-commands.json` (50 commands: 25 read, 20 write, 5 unclear/unsafe; 6 mixed Bangla-English) with expected outcomes; `eval/assistant.eval.ts` runs them through the same prompt and tools on OpenAI (`EVAL_MODEL`, default gpt-4.1-mini, temperature 0), scores them, cancels the queued actions and checks no data changed. Refuses a non-local Supabase. Not part of `npm test`:
  `node --env-file=.env --env-file=.env.local node_modules/.bin/vitest run --config eval/vitest.config.ts` (`EVAL_ONLY=R01,W04` for a subset). About 210k input tokens per full run.
- Results in `eval/results/`. Run 2 (final, in thesis §5.4 Table 5.7): 47/50 (94%), read 25/25, write 17/20, unsafe 5/5, median 4.5 s, no unconfirmed writes. Run 1 summary in `run1-before-search-fix.md`.
- Found by reading every reply: `search_units` returned 15 rows and the model reported them as the total (57). Fixed: it now returns `total`, `shown`, `price_range` and a note. Open small issues: the update_unit card summary says only "Update notes" (doesn't show the note); the model sometimes says "Discount price set" before Confirm; `inventory_summary` sums sold units' listed price, not sold price.

## Code map
- `src/app/(app)/`: pages: `intake` (used photo intake, `intake/sealed` for new sealed MacBooks from a catalogue), `inventory` (Stock, plus `inventory/recommend` = Buyer match), `units/[id]`, `sales`, `reports` (Dashboard), `assistant`.
- `src/app/api/`: `assistant/chat` (streaming chat + system prompt), `assistant/actions` (executes confirmed actions), `intake/*`, `inventory`, `units/*`, `sales`, `returns`, `reports` (+ `export`), `market-price`, `recommend`, `voice/token` (30 s Deepgram token), `voice/speak` (OpenAI TTS), `webhooks/website-order`.
- `src/lib/ai/`: `provider.ts` (model choice and fallback), `assistant-tools.ts` (10 tools: check_serial, search_units, recommend_for_buyer, inventory_summary, sales_report, mark_sold, add_macbook, add_sealed_macbook, update_unit, archive_unit), `market-price.ts`.
- `src/lib/catalogue/`: `new-macbooks.ts` (sealed catalogue, product and variant ids), `mac-models.ts`.
- `src/lib/units/`: `create-unit.ts` (draft unit + checks + financials + audit), `create-sealed.ts`.
- `src/lib/recommend/`: **TOPSIS** engine (`topsis.ts`), buyer layer with use-case weights (`buyer.ts`), `load-stock.ts`, tests.
- `src/lib/pricing/`: `suggest-price.ts` (ridge-regression price model ported from `ml/results/price_model_ridge.json`, pure, tested against the Python model's own output), `used-price.ts` (turns a unit's stored fields into the model's input; returns null for sealed units or incomplete specs).
- `src/lib/voice/use-voice.ts`: live voice: `useLiveEars` (mic → `public/voice/pcm-worklet.js` 16 kHz PCM → Deepgram WebSocket), `takeSentences` (speak a streamed reply sentence by sentence), `SpeechQueue` (OpenAI TTS or browser voice, `stop()` for interrupting). Tests in `use-voice.test.ts`.
- DB essentials: `units` (status draft/ready/published/reserved/sold; `internal_code` like MB-2612-014 from rpc `next_internal_code`), `unit_checks`, `unit_financials`, `unit_photos`, `listings` (by `config_key`), `sales`, `audit_log`, `suppliers`, `market_prices`. The trigger `enforce_publish_locks` blocks publishing unless the serial is ≥8 chars, the price is > 0, and the lock checks (activation lock, MDM, firmware password) are all true.

## Done so far (all uncommitted since commit `25c4ba2`)
- Audit fixes, UI redesign, Dashboard, Assistant, sealed-MacBook catalogue, prompt log.
- **Buyer match (TOPSIS)**: engine, API, Assistant tool `recommend_for_buyer`, screen. Grade C (faulty) units are excluded unless `includeFaulty`.
- **Market data**:
  - `data/market/used_listings_bikroy.csv`: 166 used Apple-silicon Bikroy ads with battery, cycles, views, faulty flag.
  - `data/market/new_prices_bd_retail.csv`: 53 BD retail new prices.
  - Raw snapshot in `data/market/snapshots/`.
  - Scripts:
    - `scripts/collect_bikroy.py`: weekly snapshot collector, `--details`, 1 request/s, phone numbers stripped.
    - `scripts/build_used_dataset.py`: snapshot → CSV, with cleaning rules in its docstring.
- **Demo stock** in the LOCAL DB only:
  - `scripts/seed-market-demo.ts` loads the CSVs as units with serial `DEMO-…`, suppliers "DEMO · …", cost 0, and market prices. Undo with `--undo`.
  - Run it with `node --experimental-strip-types scripts/seed-market-demo.ts`.
  - It refuses non-local URLs. Demo data was copied online on 14 Dec 2026 at the owner's request (university project); remove it with `--undo` locally, and online by deleting units whose serial starts with `DEMO-`.
- **Price-prediction experiment** (`ml/price_experiment.py`; venv `ml/.venv`, needs `brew install libomp`):
  - Leave-one-out on 151 ads.
  - **Ridge regression is best: MAE ৳9,050**, against ৳15,247 for the median-of-same-config baseline (p = 0.001). Random forest scored ৳10,692 and XGBoost ৳10,064.
  - The price-warning test: 6% false alarms; 7 of 13 faulty ads flagged.
  - Results are in `ml/results/` (README with tables; `price_model_ridge.json` is the exported model for porting to TS).
- **Real-time voice conversation (English only, owner's decision 13 Dec 2026)**: Deepgram listens, OpenAI only thinks (brain); speaking is always the browser's own voice, never OpenAI, to keep OpenAI cost to text only (owner has limited OpenAI credit, decision 14 Dec 2026).
  - Talk button (mic) in the Assistant starts a hands-free conversation; it ends on tap or after 60 s of silence.
  - Ears: Deepgram Nova-3 live stream (`language=en`, endpointing 400 ms, keyterms for MacBook words). The browser connects with a 30 s token from `/api/voice/token`; the real key never leaves the server.
  - Brain: the chat route gets `voice: true`; it then uses OpenAI (`AI_VOICE_MODEL`) when `OPENAI_API_KEY` is set, else the normal Gemini model, and adds VOICE_RULES (short English spoken replies, "1 lakh 20 thousand taka", codes read as "M B 2612 014", never read full serials, "check the card on screen and tap Confirm"). Verified: a `voice: true` request now answers from OpenAI (`gpt-4.1-mini`) in about 13 s including a tool call.
  - Mouth: always the browser's own English voice. `src/app/(app)/assistant/page.tsx` hardcodes `ttsOpenAI = false`, so `SpeechQueue` never calls `/api/voice/speak`; that route and its OpenAI `gpt-4o-mini-tts` call are still in the code (for GET capability-checks elsewhere) but are not invoked by the UI. Re-enable only if the owner asks, by passing a true flag there instead of a literal `false`.
  - Interrupting: 2+ live words while a reply is speaking stops it. Confirm cards are unchanged; voice never writes data.
  - Tested: Deepgram live stream from Node with the real key (connects in ~0.25 s, correct transcript); browser flow with a simulated Deepgram socket (Gemini answer spoken, interrupting works); the live `/api/assistant/chat` route with `voice: true` (answers from OpenAI, correct spoken-number formatting). **14 Dec 2026: the owner created a Member-role Deepgram key and put it in `.env.local`; `/api/voice/token` now returns 200 with a real 30 s token (verified directly against Deepgram and through the app's own route).** Still not tested: an actual person speaking into a real microphone end to end — the pieces are now unblocked for that, but no one has done it yet.
  - The old one-shot Bangla mic (`/api/voice/transcribe`, Bangla read-aloud) was removed; Bangla voice is postponed. The Bangla number rules in the main system prompt are still there for typed Bangla.
  - **Found and fixed 14 Dec 2026:** `.env.example` had a real Deepgram key value committed in it (copy-pasted from a real key, not a placeholder). Redacted back to `DEEPGRAM_API_KEY=`. The file was never pushed (still untracked), so this didn't reach GitHub, but the owner may want to rotate that Deepgram key out of caution. **13 Dec 2026: it happened again** — the new Member-role key (identical to `.env.local`'s) was found in `.env.example`; the file was rewritten with empty placeholders for every variable. That key should be rotated too.
  - **Latency tuning 14 Dec 2026** (owner said the voice feel wasn't real-time; chose to tune the existing free pipeline rather than pay for a platform like Retell): Deepgram `endpointing` 400→200 ms and `utterance_end_ms` 1200→1000 ms (Deepgram's own recommended floor for conversational agents); `takeSentences` now also speaks at the first comma after a ≥20-char clause, not just at a full stop, so a long single-sentence reply starts playing before it finishes streaming; the voice-mode system prompt no longer carries the Bangla-number-parsing paragraph (dead weight, since Deepgram only transcribes English). Measured warm-server floor after tuning: ~2.0–2.5 s for a plain reply, ~3.9–4.1 s when a tool call is needed — that's real OpenAI round-trip time, not something left to trim for free. A bigger win (a short filler phrase like "Let me check…" while a tool runs) was identified but not built, pending the owner's go-ahead.
- **Suggested price + price warning** (ported `ml/results/price_model_ridge.json` to TypeScript, 14 Dec 2026):
  - `src/lib/pricing/suggest-price.ts`: the ridge model's math (standardize each feature, dot with coefficients, add intercept, exponentiate), verified to match the Python model's own output exactly on two hand-picked examples. `src/lib/pricing/used-price.ts`: maps a unit's stored fields (chip, model_family, display_in, ram_gb, storage_gb, release_label, condition_grade, max_capacity_pct, cycle_count, accessories) to the model's input; returns `null` for sealed units (which use the separate search-grounded market-price lookup) or units still missing specs. 20 tests, including a release-year parsed out of free-text `release_label`.
  - Surfaced in three places: the used-intake "3. Price" step (`src/app/(app)/intake/[unitId]/page.tsx`, a "Suggested price" panel with a quick-fill button, same visual pattern as the sealed flow's "Market price" box); the sold-price inputs on the unit detail page and the Stock screen's quick-sell sheet (live too-cheap/too-expensive warning as you type); the Dashboard's new "Prices to check" card (`src/app/api/reports/route.ts` computes it server-side across all for-sale/on-hold stock).
  - Intel Macs get no suggestion or warning (`suggestedPriceFor` returns null unless the chip names an M-generation): the model was trained only on Apple-silicon ads and would otherwise price an Intel Mac as an M1. Fixed 13 Dec 2026.
  - A grade-C (faulty) unit is never flagged "too cheap" (that's expected for a faulty machine) but is still flagged "too expensive".
  - Added `market_price` to the `UnitRecord` TypeScript type — the DB column already existed (added for the sealed flow) but was missing from the type.
  - Verified end to end against the real + demo stock: `MB-2612-014` (the owner's real M4 Pro, ৳1,20,000) is correctly flagged too-cheap against a ৳1,78,500 suggestion.

## Open decisions and next steps
1. **Voice next steps**: both keys are in and working (Deepgram Member-role key for ears, OpenAI for the brain), and latency has been tuned to its free-pipeline floor (~2–4 s) — next is testing Talk with a real mic (laptop first; phones need HTTPS via Vercel or a tunnel), then the WER/latency/SUS experiment of Chapter 5's thesis plan. Open question for the owner: build the filler-phrase trick to mask tool-call latency, or accept the current floor. Later options: Bangla (Soniox STT/TTS was the researched choice for mixed Bangla-English; ElevenLabs and Gemini Live were also compared), and an STT comparison for the thesis. No LiveKit/Retell unless the owner decides the per-minute cost is worth it.
2. **Weekly Bikroy snapshots** (re-run the collector) to build data for demand forecasting and slow-stock alerts. Not possible yet: only one snapshot exists.
3. **Thesis updates**: 13 Dec 2026 (second pass): RQ4/forecasting moved to future work (Ch. 3 §3.8.2 kept as a marked design), login in Ch. 1/3/4, both voice modes (Ch. 3 §3.9.1–3.9.2, Ch. 4, Ch. 5 voice verification), assistant results §5.4, 71 tests, Appendix B prompts to 13 Dec; owner chose to submit without the extraction/voice-mic/TOPSIS-expert experiments (protocols in §5.5) and to fill the front-matter placeholders themselves. 64 pages, clean build. Earlier: done 13 Dec 2026 for pricing. Chapter 5 now has a measured "Price Recommendation Results" section (§5.3: tables of the leave-one-out results and by chip group, figure `figures/price-pred-vs-actual.png`, drivers, price warning, deployment, limits); Ch. 3 §3.8.1 describes the implemented ridge model and the warning rule; Ch. 4 has a "Suggested Price and Price Warning" subsection; the Abstract and Chapters 1 and 6 treat pricing as implemented and evaluated, test count 68, and no longer say voice is blocked on the Deepgram key. Still to fill: extraction accuracy, forecasting, assistant and voice results (the `\todo` in Ch. 5). 14 Dec 2026 (third pass, humanizer-checked): Flux/greeting/filler/soft barge-in/card safeguard in Ch. 3 §3.9.2; sealed-serial exception in the publish trigger; condition filter in TOPSIS and Buyer Match; Stock paging and labels; Assistant unit-list cards; 86 tests in 15 files (Ch. 4, Table 5.x, Ch. 6); two voice-agent defects in the defects table; repeated agent run (1.3–2.7 s, sealed-add conversation) in Ch. 5. Still 64 pages. Build with `export PATH=/Library/TeX/texbin:$PATH`, then pdflatex → bibtex → pdflatex ×2 in `docs/thesis/` (builds with no errors or overfull boxes).
4. Nothing is committed: TOPSIS, datasets, scripts, ML, voice, pricing and thesis edits. Commit when the owner asks; never commit `.env*` files with keys.

## Known issues
- The bad MB-2612-033 sale was fixed on 14 Dec 2026 (see the online-project notes above).
- Demo units have cost ৳0, so selling one shows its full price as profit.
- Demo units' lock checks are marked passed only so they can be listed; they were never inspected.
- `npm run lint` is broken (old config format).
- Bikroy's internal `/data/serp` API must not be called; the collector reads the public HTML pages (Nuxt `__NUXT_DATA__`).
