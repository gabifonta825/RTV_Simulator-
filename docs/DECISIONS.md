# Architectural & Product Decisions (`DECISIONS.md`)

Log of confirmed product, simulation-rule, and technical decisions for the RuPaul's Drag Race Simulator. Every entry follows **Context / Decision / Alternatives Considered / Rationale**.

---

## ADR-001: Client-Side Static SPA Stack & Tooling
- **Context:** The simulator runs on `localhost` first and must be deployable as a static public site with zero backend, strict TypeScript safety, TDD testability, and reliable wide-table PNG export.
- **Decision:** Use **Vite + React 19 + TypeScript (strict)**, **Vitest + React Testing Library + `jsdom`**, **Zod**, **`lucide-react`**, **CSS Modules + CSS custom properties**, and **`html-to-image`**.
- **Alternatives Considered:**
  - Next.js / SSR framework (unnecessary complexity for a 100% client-side SPA).
  - Tailwind CSS (viable, but CSS Modules + semantic custom properties give cleaner control over exact status-cell colors and cloned off-screen PNG export).
  - `html2canvas` (less faithful SVG/CSS rendering and heavier maintenance than `html-to-image`).
- **Rationale:** Lightweight, fast dev/test loop, first-class static builds on Vercel/Netlify/GitHub Pages/Cloudflare Pages, and crisp off-screen PNG output.

---

## ADR-002: Pure Engine Decoupling (`src/engine/`) & Injectable Randomness
- **Context:** Complex tie-breaking, lip sync, and cascading re-simulation rules require 100% deterministic, fast unit tests.
- **Decision:** Place all simulation, scoring, placement, lip sync, finale, cascade, sorting, and narrative copy logic inside `src/engine/` with **zero React/DOM imports** and **zero raw `Math.random()` calls**. Pass an explicit `Rng` interface (`nextInt(min, max)`) into every randomizing function.
- **Alternatives Considered:**
  - Keeping simulation rules inside React hooks/reducers (hard to test, tightly coupled to UI state).
  - Spying on `Math.random` in tests (brittle and hides implicit nondeterminism).
- **Rationale:** Pure functions with explicit `Rng` injection guarantee reproducible tests, easy debugging, and clean future extensibility to other reality TV formats.

---

## ADR-003: Strict TDD (`Red → Green → Refactor`) & Wireframe Fidelity
- **Context:** The simulation has many subtle edge cases and must faithfully reflect the hand-drawn wireframes in `design/`.
- **Decision:** Enforce strict `Red → Green → Refactor` TDD for all engine and persistence modules. Never add, remove, or alter visual elements or features from `design/` without explicit user confirmation.
- **Alternatives Considered:**
  - Test-after development (higher risk of missing tie-breaking edge cases).
  - Freely redesigning UI layouts (violates user constraints).
- **Rationale:** Writing failing tests from `SPEC.md` first prevents regressions across interdependent rules and keeps implementation strictly faithful to the approved design.

---

## ADR-004: English-Only Project, Wireframe Typo Fixes & Header Branding
- **Context:** The repo README previously had minor typos and two wireframes had small spelling mistakes (`avarage`, `slighlty`), while header text differs intentionally between the Starting Page (`DRAG RACE SIMULATOR`) and inner pages (`RPDR SIMULATOR`).
- **Decision:** Write all code, UI copy, comments, tests, and docs in English. Fix `avarage` → `average` and `slighlty` → `slightly`. Keep `DRAG RACE SIMULATOR` on Starting Page and `RPDR SIMULATOR` top-right on inner pages, with an unofficial fan-made disclaimer tracked for public release.
- **Alternatives Considered:**
  - Bilingual UI / Portuguese comments (explicitly ruled out by user).
  - Changing inner headers to `DRAG RACE SIMULATOR` (less faithful to `design/2.jpeg`–`7.jpeg`).
- **Rationale:** Consistent English codebase and faithful adherence to the wireframes.

---

## ADR-005: Unrounded PPE Comparisons & Fixed 2-Decimal Display Formatting
- **Context:** Rounding PPE before comparing can create false ties or flip tie-breakers (e.g., `3.333...` vs `3.330`). Meanwhile, `design/7.jpeg` sketched integer values (`5`, `4`, `3`).
- **Decision:** Always compute and compare PPE using exact **unrounded** values across competitive episodes competed in (excluding Finale). Always **display** PPE formatted to exactly 2 decimal places (`.toFixed(2)`, e.g., `5.00`, `4.00`, `3.33`).
- **Alternatives Considered:**
  - Variable decimals (`5`, `3.33`, `3.5`) — hurts column scanability and alignment.
  - Comparing rounded 2-decimal PPE — violates confirmed tie-breaking accuracy.
- **Rationale:** Exact internal comparisons prevent rounding bugs while `.toFixed(2)` delivers clean tabular alignment.

---

## ADR-006: Challenge Placement & Tie-Breaking Rules (`N >= 7` and `N <= 6`)
- **Context:** Ties can occur at `WIN`, 2nd/3rd `HIGH`, 3rd-lowest `LOW`, 2nd-lowest, and absolute lowest scores, including at low contestant counts (`4`, `5`, `6`).
- **Decision:**
  1. Always reserve the mandatory `>= 2`-contestant lip sync **first**, pulling lowest-PPE tied contestants down if needed (and sending everyone to lip sync with `0 WIN` if all active contestants tie on both score and PPE).
  2. For ties at the absolute lowest score (`3+`), select the 2 lowest unrounded PPE contestants plus any tied at that 2nd-lowest PPE cutoff (all enter in Ep 1); strictly higher-PPE contestants are saved to `LOW`.
  3. For ties at 2nd-lowest score (`2+` with unique absolute lowest), lowest unrounded PPE contestant(s) enter the lip sync (all tied enter, including Ep 1); higher-PPE contestants are saved to `LOW` (pushing out 3rd-lowest).
  4. For `N >= 7`: `2` tied `WIN` → `1` `HIGH` rank; `3+` tied `WIN` → `0 HIGH`; tie for 2nd highest → all tied `HIGH`, 3rd becomes `SAFE`; tie for 3rd highest → all tied `HIGH`.
  5. For `N <= 6`: top cap is 2 (`2+` tied `WIN` → `0 HIGH` at `N = 4, 5, 6`); prioritize highest placement (`N = 6` with 2 `HIGH`s leaves middle queen `SAFE` and `0 LOW`).
- **Alternatives Considered:**
  - Random tie-breaking on lowest-score ties (contradicts the user's PPE-based bottom-two tie rule).
  - Allowing `1`-person or `0`-person lip syncs at Final 4/5/6 (violates mandatory `BTM 2` rule).
- **Rationale:** One consistent PPE-based principle governs every bottom tie and guarantees every competitive episode produces a playable lip sync.

---

## ADR-007: Unified 2-Way & Multi-Way Lip Sync Rules
- **Context:** Multi-way lip syncs (3+ contestants), Episode 1 (no prior PPE), and late-game double sashays introduce partial threshold and cast-size edge cases.
- **Decision:** Use one unified resolver for all `M >= 2` lip syncs:
  - In Episode 1 (`prePpe === null`), bypass the `PPE >= 3` / `PPE < 3` gates.
  - **Multi-sashay:** If `2+` participants satisfy `score < 7 && (Ep 1 || prePpe < 3)`, eliminate all qualifying — **capped at `activeCount - 2`** so at least 2 active contestants always remain (cap tie-broken by `lsScore` asc → `prePpe` asc → name A–Z).
  - **Multi-shantay:** Otherwise, if `2+` qualify (`score > 30 && (Ep 1 || prePpe >= 3)`) AND every contestant tied for the lowest score qualifies, **all stay** (`BTM 2`).
  - **Standard / Tie:** Otherwise eliminate the unique lowest scorer; on a tie, eliminate the unique lowest pre-lip-sync PPE, or no one if PPE is also tied (including Episode 1).
- **Alternatives Considered:**
  - Blocking double shantay/sashay in Episode 1 (contradicts confirmed user rule).
  - Separate ad-hoc branches for 2-way vs 3-way (prone to inconsistent edge-case behavior).
- **Rationale:** Unified logic is compact, easy to verify with exhaustive unit tests, and prevents impossible end states (`< 2` finalists).

---

## ADR-008: Season Finale Rules, Fixed Top 4 Decision & Final Lip Sync Re-Roll
- **Context:** Late-season double sashays (`5 → 3` or `4 → 2`), cascading re-simulation, and PPE ties at the Finale need unambiguous behavior.
- **Decision:** Show the Top 4 prompt only when starting an episode with exactly `4` active contestants and `top4Decision === null`. Store `top4Decision` permanently so cascades never re-prompt or change it. Crowning uses unrounded PPE with no final challenge score. Ties for highest PPE trigger a Final Lip Sync where double shantay/sashay are disabled and tied top scores are re-rolled with injected `Rng` until a unique winner emerges. Non-winning lip sync participants receive `RUNNER UP` (silver); non-participating finalists receive `ELIM` (bronze). Finale does not alter `PPE`.
- **Alternatives Considered:**
  - Secondary tie-breaker by win count instead of re-rolling (would risk displaying equal final lip sync scores next to `WINNER` and `RUNNER UP`).
  - Re-prompting Top 4 on cascade (explicitly ruled out by user).
- **Rationale:** Guarantees a decisive, visually self-explanatory winner on every season finale.

---

## ADR-009: Persistent `ScoreBook`, Manual Edits & Cascading Re-Simulation
- **Context:** Users can manually override any competitive placement cell, including flipping `ELIM` status in earlier episodes, which reshapes subsequent episodes.
- **Decision:** Persist generated scores in `scoreBook` keyed by `(contestantId, episodeNumber)`. Non-`ELIM` ↔ non-`ELIM` edits update only that cell and PPE immediately without cascading. Any `ELIM` transition (`ELIM` → non-`ELIM` or non-`ELIM` → `ELIM`) triggers a cascade across subsequent simulated episodes (with confirmation warning if episodes `> e` exist), clearing prior manual overrides in episodes `> e`, preserving existing scores and generating only missing ones. If finale threshold is reached earlier, truncate extra competitive episodes (retaining `scoreBook` data) and re-run Finale if one existed; if cast exceeds finale threshold after the last simulated episode, clear the old Finale without auto-generating unseen episodes.
- **Alternatives Considered:**
  - Trying to carry forward stale manual overrides from episodes `> e` after an `ELIM` change (risks impossible states like overriding an eliminated queen).
  - Deleting `scoreBook` entries on truncation (loses score preservation if the user reverses the edit).
- **Rationale:** Preserves maximum continuity while keeping the simulated timeline strictly consistent.

---

## ADR-010: Results Table Formatting & Sorting Behavior
- **Context:** The Results table must display challenge and lip sync scores cleanly, keep eliminated queens pinned in the default view, and support intuitive ascending/descending sorting on any column.
- **Decision:** Format lip sync cells as `BTM 2 (challenge / lipSync)` and `ELIM (challenge / lipSync)` with a legend/tooltip; Finale cells show `WINNER`/`RUNNER UP`/`ELIM` (plus `(lsScore)` on final lip sync). Default sort shows latest episode descending with eliminated contestants (including latest-episode `ELIM`) pinned at the bottom in reverse elimination order. Non-default sorts (earlier episode or `PPE`) do **not** pin eliminated contestants, always push blank post-elimination cells to the bottom, sort episode columns by `challengeScore` → unrounded `PPE` (direction flips with toggle) → `name` (always A–Z).
- **Alternatives Considered:**
  - Treating blank cells as `0` during ascending sort (buries actual low scores below empty cells).
  - Flipping alphabetical tie-breaker to Z–A on ascending sort (surprising UX).
- **Rationale:** Produces predictable, readable rankings in both default and analytical sort modes.

---

## ADR-011: Narrative Screen Flow, Non-Spoiler Order & Conditional `SAFE` Skip
- **Context:** `design/3.jpeg` lists `X, Y and Z did amazing` even though `Y` won (`36`) in `design/7.jpeg`. Also, ties at Final 5/6+ can occasionally leave zero `SAFE` contestants.
- **Decision:** Keep Screens 1–4 strictly forward-only (`NEXT >`) with no numeric scores. Order contestants within each Performance Summary tier by **cast/entry order** to prevent spoiling the winner. Skip the `SAFE` Announcement screen whenever `0` contestants are `SAFE` (not only at Final 4). Show the `Home` confirmation modal every time during a simulation, and on `Settings` only when modified.
- **Alternatives Considered:**
  - Allowing Back navigation across episode beats (adds complexity not present in `design/`).
  - Rendering an empty `"No one is safe"` screen (awkward dead step).
- **Rationale:** Preserves dramatic pacing faithful to the wireframes and eliminates empty states.

---

## ADR-012: Save File Schema (`schemaVersion: 1`), Zod Security & Photo Compression
- **Context:** Save files are user-imported `.json` files that embed optional user photos as Base64 data URLs and must be safe against XSS, malformed inputs, and bloated payloads.
- **Decision:** Version saves with `schemaVersion: 1`, enforce a **10 MB** import limit and strict Zod validation. Accept only `image/jpeg`, `image/png`, and `image/webp` on both upload (max **5 MB** raw) and save import — explicitly rejecting `image/svg+xml`. Resize/center-crop uploaded photos client-side via Canvas to `160 × 160` px WebP (JPEG fallback) at quality `0.8`.
- **Alternatives Considered:**
  - Storing raw full-resolution images in JSON (could produce 50+ MB save files and crash browser memory).
  - Allowing SVG uploads (stored XSS vector).
- **Rationale:** Small portable save files (~200 KB max for 18 queens) with strong client-side security.

---

## ADR-013: Full-Width PNG Export via Off-Screen Clone Adapter
- **Context:** Seasons with 14–18 contestants produce wide tables (`12–16+` episodes) that overflow horizontally; naive screenshots clip columns outside the viewport.
- **Decision:** Isolate PNG export in `src/utils/exportTablePng.ts` using `html-to-image`. Clone the table off-screen with `overflow: visible` and explicit `width = scrollWidth` at `pixelRatio: 2`. Place `EXPORT AS PNG` on the Final Results Table footer replacing `NEXT > EPISODE` (keeping `SAVE SIMULATION` on the left).
- **Alternatives Considered:**
  - Direct capture of the scrolling container (clips overflowing columns).
  - Manual Canvas table drawing (doubles layout maintenance and drifts from CSS).
- **Rationale:** Single source of truth for table styling with reliable, unclipped high-DPI exports.

---

## ADR-014: Settings Validation Rules & Built-In Placeholder Avatar
- **Context:** Duplicate, blank, or overly long names break narrative copy and Results table layout; optional photos need a clean fallback matching the wireframes.
- **Decision:** Trim whitespace, collapse repeated internal spaces, enforce max **40 characters**, and require non-empty **case-insensitive unique** names across active rows with inline errors. Render a clean built-in head-and-shoulders silhouette SVG matching `design/` whenever no photo is uploaded.
- **Alternatives Considered:**
  - Auto-generating placeholder names when left blank (conflicts with required Name field).
  - Using external avatar URLs (breaks offline/local usage and introduces privacy/dependency risk).
- **Rationale:** Clean offline UX, predictable copy formatting, and unambiguous contestant identification.

---

## ADR-015: Phase 1 Edge-Case Clarifications (Placements, Final Lip Sync & Manual Edits)
- **Context:** Before starting Phase 1 TDD implementation, four minor edge cases were identified that were not explicitly pinned down in `SPEC.md`: (1) manual `ELIM` edits leaving fewer than 2 survivors, (2) manual edits changing a non-lip-sync cell to `BTM 2` or `ELIM` without a recorded `lipSyncScore`, (3) 3+-way Final Lip Sync top-score tie re-rolls, and (4) `N >= 7` scenarios where `remaining` (after reserving lip sync) collapses to a single score group (`R_0 === R_last`).
- **Decision:**
  1. **Manual `ELIM` edit min-2-survivors guard:** Reject/disallow any manual `ELIM` edit that would leave fewer than `2` surviving contestants after the edited episode (returning a typed validation error from the engine).
  2. **Manual `BTM 2` / `ELIM` edit without `lipSyncScore`:** Do not fabricate a synthetic `lipSyncScore` when manually overriding a non-lip-sync cell to `BTM 2` or `ELIM`. Render `BTM 2 (challengeScore)` or `ELIM (challengeScore)` when absent, while keeping any previously stored `lipSyncScore` preserved in `ScoreBook` (displaying `challenge / lipSync` only when placement is `BTM 2`/`ELIM` and a `lipSyncScore` exists).
  3. **3+-way Final Lip Sync top-score tie re-roll:** Whenever the highest Final Lip Sync score is tied, re-roll **all** Final Lip Sync participants together using the injected `Rng` until a unique highest score emerges (identical behavior to re-rolling tied participants for 2-way ties).
  4. **`N >= 7` single remaining score group (`R_0 === R_last`):** Award `WIN` (`0 LOW`) when the group was **not** *saved-from-bottom* (strictly outscored the bottom, e.g., `[30, 30, 30, 30, 30, 10, 10]`). Keep `LOW` (`0 WIN`) when the group *was* *saved-from-bottom* (all `N >= 7` contestants tied on the exact same score with differing PPEs).
- **Alternatives Considered:**
  - Allowing manual edits to eliminate down to 1 or 0 contestants (creates impossible Finale states).
  - Generating fake lip sync scores on manual override (invents a lip sync that never occurred in the simulation).
  - Re-rolling only the tied top scorers in a 3-way Final Lip Sync (risks displaying `WINNER (15)` beating `RUNNER UP (20)` on the Final Results Table).
  - Always awarding `LOW` or always awarding `WIN` on a single remaining group at `N >= 7` (either demotes contestants who clearly outscored the bottom or awards `WIN` to contestants who tied the entire cast on score).
- **Rationale:** Keeps every competitive and finale state mathematically coherent, preserves visual clarity on the Results table, and aligns cleanly with the existing PPE and all-tied rules.

---

## ADR-016: Phase 2 Save File Contract & Validation Invariants
- **Context:** Before implementing `src/persistence/schema.ts`, three save-contract details needed explicit confirmation (which `screen` values are valid in `.json` saves, what `currentEpisode` represents on `finale_*` screens, and whether strict object keys and pre-normalized contestant names are enforced), along with documenting how engine-aligned behaviors (`ScoreBook` preservation, manual overrides, and cascaded 4-contestant states) interact with import validation.
- **Decision:**
  1. **Active simulation screens only:** Imported `.json` saves allow only the 9 active simulation screens (`performance`, `safe`, `critiques`, `lipsync`, `results`, `finale_finalists`, `finale_lipsync`, `finale_crowning`, `finale_results`); reject `'start'` and `'settings'`. Require `episodes.length >= 1`, `finale === null` on episode screens, `finale !== null` on `finale_*` screens, `finale.hadFinalLipSync === true` on `'finale_lipsync'`, and at least one `'SAFE'` placement in the latest episode on `'safe'`.
  2. **`currentEpisode` invariant:** Require `currentEpisode === episodes.length` across both competitive episode screens and `finale_*` screens (since the Season Finale is not a numbered competitive episode).
  3. **Strict object validation & normalized names:** Reject unexpected extra properties at every save object level using strict Zod objects (`z.strictObject`), and require saved `Contestant.name` values to already be normalized per `SPEC.md` 2.2 (trimmed, single internal spaces, `1..40` characters, case-insensitive unique).
  4. **Engine-aligned invariants:**
     - `scoreBook` preserves entries for truncated episodes (`episodeNumber > episodes.length`) and earlier-eliminated contestants as long as `contestantId` exists and the key/scores are valid.
     - Manually overridden `BTM 2` / `ELIM` cells outside `lipSyncContestantIds` do not require a `lipSyncScore` (ADR-015).
     - `outcomeType` is not rejected when it diverges from `eliminatedIds` while `manualOverrideIds` is non-empty.
     - `activeContestantIds.length === 4` is valid when `top4Decision` is `'top3'` or `null` (possible after cascading an existing episode down to 4 active contestants before `top4Decision` is set) and invalid when `top4Decision === 'top4'`.
- **Alternatives Considered:**
  - Allowing `'start'` or `'settings'` screens inside save files (unnecessary and weakens save integrity checks; loading always resumes an active simulation).
  - Using `currentEpisode === episodes.length + 1` on `finale_*` screens (inconsistent with `episodes` containing only competitive episodes `1..K`).
  - Silently stripping unknown properties or re-normalizing malformed names on import (masks tampered or corrupted save files instead of rejecting them clearly).
- **Rationale:** Guarantees that any validated save file can be hydrated directly into the Phase 3 state machine without crashes, impossible screen states, or silent data loss while staying 100% faithful to `src/engine/` behaviors.

---

## ADR-017: Phase 3.1 Pure Reducer Contract & Modal/Sort Lifecycle
- **Context:** Before implementing `src/state/seasonReducer.ts`, five state-machine details needed explicit confirmation so the reducer remains 100% pure (zero `Math.random`, `Date.now`, `localStorage`, React, or DOM side effects) and integrates cleanly with `src/engine/` and `src/persistence/`.
- **Decision:**
  1. **RNG injection via action payloads:** Actions that trigger engine simulation (`START_SIMULATION`, `NEXT_EPISODE`, `CHOOSE_TOP4_DECISION`, `CONFIRM_CASCADE_EDIT`) accept `rng: Rng` in their payload, allowing `seasonReducer` to call pure `src/engine/` functions directly while Phase 3.2's `useSeasonSimulator.ts` supplies the production RNG.
  2. **Top 4 decision modal cancel & guards:** Support `CANCEL_TOP4_DECISION` (closes the modal and stays on `'results'` with `top4Decision: null` so the user can save or edit before permanently locking `top4Decision`). Guard `CHOOSE_TOP4_DECISION` as a no-op unless the modal is open, `screen === 'results'`, `top4Decision === null`, and exactly 4 survivors remain.
  3. **Save hydration & error handling:** Restrict `LOAD_SAVE_DATA` (runs pure `validateSaveData`) and `LOAD_SAVE_ERROR` (records pre-parse `PersistenceError` from file reading) to `screen === 'start'`. Valid saves hydrate `SeasonState`, clear errors/modals, and reset `resultsSort`; invalid saves set `loadError` without mutating simulation state.
  4. **Settings draft trimming & dirtiness check:** Clamp `contestantCount` to `8..18` (default `14`), retain hidden trailing draft rows when decrementing (validating and submitting only the visible `0..contestantCount - 1` slice), and compute `Settings` dirtiness purely against the blank default (`contestantCount !== 14` or any active row has a non-empty name or photo).
  5. **Results sorting state, modal exclusivity & post-cascade screen reconciliation:** Track `resultsSort: ResultsSortState` in the reducer via `TOGGLE_RESULTS_SORT` (delegating to `toggleResultsSort` on `'results'` / `'finale_results'`). Reset `resultsSort` via `getDefaultResultsSort` when entering `'results'` / `'finale_results'`, hydrating a save, or completing a cascading edit that changes `episodes.length` or `finale` presence (preserve it on single-cell non-cascading edits). When a cascading edit from `'finale_results'` clears `finale`, transition `screen` back to `'results'` with `currentEpisode = episodes.length`. Represent modals as a single discriminated `activeModal` union so two modals can never open simultaneously.
- **Alternatives Considered:**
  - Computing episode results outside the reducer in the React hook (splits state transition invariants across two files and complicates deterministic unit testing).
  - Keeping `resultsSort` only in component state (prevents consistent reset semantics on hydration, next episode, and cascading edits).
  - Making the Top 4 modal non-dismissable (blocks users who want to save or undo an `ELIM` edit before locking `top4Decision`).
- **Rationale:** Preserves strict functional purity and single-source-of-truth invariants across all screens, modals, edits, saves, and sorting behaviors before building UI components.

---

## ADR-018: Phase 4.1 Visual Theme, Portrait Naming, Frame Treatment & Responsive Header
- **Context:** Before implementing Phase 4.1 layout and common UI components (`ErrorBoundary`, `AppHeader`, `ContestantAvatar`, `TierGroup`, `PlacementEditPopover`), four visual and responsive details left open by `SPEC.md` and `design/` needed confirmation: overall palette, whether individual contestant names appear beneath portrait frames on narrative screens, portrait frame treatment, and narrow mobile (`360px`) layout for the 3-part inner header.
- **Decision:**
  1. **Visual Theme:** Use a light UI with subtle Drag Race-inspired rose/magenta brand accents (primary buttons, subtle header and frame accents), while keeping all 10 existing WCAG AA status cell color tokens in `src/styles/tokens.css` unchanged.
  2. **`TierGroup` Portrait Labels:** Display a subtle centered contestant name beneath each portrait frame alongside the group caption below (so silhouette-only casts remain immediately readable).
  3. **`ContestantAvatar` Frame Style:** Render a square portrait frame with subtle double-border/matte styling echoing `design/3.jpeg`–`7.jpeg` and a clean built-in geometric head-and-shoulders silhouette SVG when no photo is provided or loading fails.
  4. **Inner `AppHeader` at Mobile (`360px`):** Keep the `Home` button (left), screen title (center), and compact 2-line `RPDR / SIMULATOR` label (right) on a single row down to `360px` using tighter responsive typography.
- **Alternatives Considered:**
  - Pure light-neutral theme without brand accent colors (less thematic distinction for primary actions).
  - Dark-mode studio theme (diverges further from the bright paper-style wireframes).
  - Omitting individual names beneath portrait frames on narrative screens (harder to tell silhouettes apart when photos are absent).
  - Single-border flat square frames or stacking `RPDR SIMULATOR` onto a separate mobile row (less faithful to `design/2.jpeg`–`7.jpeg`).
- **Rationale:** Keeps the UI faithful to the hand-drawn wireframes while adding restrained, WCAG-AA brand character and clear readability on both desktop and `360px` mobile viewports.

---

## ADR-019: Phase 4.2 Modal Dismissal Policy, Cascade Warning Copy & Top 4 Cancel Control
- **Context:** Before implementing Phase 4.2 modals (`HomeConfirmModal`, `Top4DecisionModal`, `CascadeConfirmModal`), three UX and copy details needed explicit confirmation: whether clicking the dimmed backdrop dismisses modals, the exact copy for the cascading re-simulation confirmation dialog, and whether `Top4DecisionModal` should expose an explicit `Cancel` button alongside `Escape`.
- **Decision:**
  1. **No backdrop dismissal:** Clicking the dimmed backdrop outside `HomeConfirmModal`, `Top4DecisionModal`, or `CascadeConfirmModal` does **not** close the modal. Modals close only via their explicit buttons (or `Escape` per `SPEC.md` 2.4 and `PLAN.md` 4.2).
  2. **`CascadeConfirmModal` copy:**
     - Heading: `"Re-simulate later episodes?"`
     - Body: `"Changing this elimination in Episode X will re-simulate later episodes and clear any manual overrides in episodes after Episode X."`
     - Buttons: `YES, APPLY CHANGE` (confirm) and `CANCEL` (cancel).
  3. **`Top4DecisionModal` cancel control:** Include an explicit `Cancel` button (calling `onCancel`, wired to `CANCEL_TOP4_DECISION` per ADR-017) alongside `"One More Episode (Top 3)"` and `"Finish Now (Top 4)"`.
- **Alternatives Considered:**
  - Closing modals on dimmed backdrop click (risks accidental dismissal on consequential decisions like Home reset, permanent Top 4 choice, and cascading re-simulation).
  - Relying solely on `Escape` to cancel `Top4DecisionModal` (less discoverable for mouse and touch users).
- **Rationale:** Prevents accidental dismissals of consequential season-state confirmations while keeping every cancel/back path clearly visible and keyboard-accessible.

---

## ADR-020: Phase 4.3 Settings Submit Gating & Dismissible Inline Error Banners
- **Context:** Before implementing Phase 4.3 screens (`StartingPage`, `SettingsPage`, `PerformanceScreen`, `SafeScreen`, `CritiquesScreen`, `LipSyncScreen`, `ResultsScreen`, `FinaleScreen`) and wiring `App.tsx`, two UX choices needed explicit confirmation: whether `START SIMULATION` should be visually disabled while Settings contains invalid rows, and how load, save, export, and manual-edit error states should be surfaced.
- **Decision:**
  1. **`SettingsPage` submit gating:** Visually disable `START SIMULATION` (`disabled`) whenever `validateSettingsDraft(settings)` returns any errors. Keep inline validation clear by showing `too_long`, `duplicate`, and `invalid_photo` errors immediately, showing `required` errors once a row is blurred, and displaying a concise helper summary above the button while invalid.
  2. **Dismissible inline error banners:** Surface `loadError` (Starting Page), `manualEditError`, `saveError`, and `exportError` (Results / Final Results) as dismissible inline alert banners (`role="alert"`, styled with `--color-danger-bg`, `--color-danger-border`, and `--color-danger`) directly above the relevant footer/action area.
- **Alternatives Considered:**
  - Leaving `START SIMULATION` enabled and showing inline errors only after click (less immediate visual feedback about readiness).
  - Toast notifications or browser `alert()` dialogs for errors (less accessible, easy to miss, and inconsistent with the inline wireframe layout).
- **Rationale:** Gives immediate, accessible feedback about Settings validity and ensures every persistence or editing failure can be read and dismissed in context without blocking the rest of the screen.

---

## ADR-021: Challenge Score Visibility Toggle, Pink & Magenta Theme & `NEXT EPISODE >` Button Order
- **Context:** After initial release, the user requested three targeted UI updates while keeping all simulation logic, persistence schema, and existing status colors intact: (1) an on/off toggle above the Results table to hide/show score values persistently across episode navigation, (2) a Drag Race-inspired pink and magenta color scheme using reusable theme tokens with strong contrast, and (3) fixing the Next Episode button from `NEXT > EPISODE` to `NEXT EPISODE >` on a single line.
- **Decision:**
  1. **Score visibility toggle:** Add `showChallengeScores: boolean` (default `true`) to pure `SimulatorState` in `src/state/seasonReducer.ts` (outside `SeasonState` / `SaveFileV1` so save compatibility remains unchanged) with a `TOGGLE_SHOW_CHALLENGE_SCORES` action. Render an accessible `role="switch"` control labeled `"Show challenge scores"` in a toolbar outside the PNG export container above the Results / Final Results table. Pass `showChallengeScores` to `formatEpisodeCellText` and `formatFinaleCellText` so toggling OFF hides score parentheses while keeping placements, contestant names, PPE, cell dimensions, column alignment, and `scoreBook` data intact across episode transitions and edits.
  2. **Pink & magenta theme tokens:** Update `src/styles/tokens.css` to replace neutral white backgrounds with Drag Race pink (`--color-bg: #f9c6dc`, `--color-surface: #fde4ee`, `--color-surface-elevated: #fff2f7`, `--color-surface-muted: #f5b7d2`, `--color-surface-subtle: #fbcfe2`), magenta headers/accents/toggle (`--color-accent: #c2185b`, `--color-accent-hover: #880e4f`, `--color-accent-active: #6a093c`, `--color-table-header-bg: #c2185b`), and high-contrast plum text (`--color-text: #2d0b1e`, `--color-text-muted: #5c2240`). Keep all 10 existing WCAG-AA status cell color tokens unchanged. Resolve PNG export background dynamically from `--color-surface` (with `#fde4ee` fallback).
  3. **`NEXT EPISODE >` button layout:** Replace `<span>NEXT</span><ChevronRight /><span>EPISODE</span>` with `<span>NEXT EPISODE</span><ChevronRight />`, enforce `white-space: nowrap`, and keep the chevron icon non-shrinking (`flex-shrink: 0`) with horizontal gap spacing.
- **Alternatives Considered:**
  - Component-local `useState` for the score toggle (would reset whenever `<ResultsScreen />` unmounts between episodes).
  - Adding `showChallengeScores` to `SaveFileV1` (unnecessary breaking change to the strict `schemaVersion: 1` save contract).
  - Changing table status cell colors alongside the theme (explicitly ruled out so placement indicators stay distinct and unmistakable).
- **Rationale:** Satisfies all three user-requested updates with minimal, clean architectural changes, strict WCAG AA/AAA text contrast, persistent UX across episodes, and intact save/export/simulation behavior.
