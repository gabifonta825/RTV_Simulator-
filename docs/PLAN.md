# Implementation Plan (`PLAN.md`) — RuPaul's Drag Race Simulator

> Sequential TDD roadmap and future public-release checklist. No application code is written until the user approves starting Phase 0.

---

## Target Directory Structure

```text
RTV_Simulator/
├── AGENTS.md                       # Persistent project rules & TDD discipline
├── README.md                       # Dev setup, tests, build, static deploy, disclaimer
├── docs/
│   ├── SPEC.md                     # Single source of truth
│   ├── DECISIONS.md                # ADR decision log
│   └── PLAN.md                     # This roadmap
├── design/                         # Original wireframe JPEGs (read-only)
└── src/
    ├── engine/                     # Pure TS — zero React/DOM, no raw Math.random()
    │   ├── types.ts                # Core domain types & ScoreBook
    │   ├── rng.ts                  # Injectable Rng interface + default & deterministic helpers
    │   ├── scoring.ts              # 1–36 tiers, placement points, unrounded PPE & formatting
    │   ├── placements.ts           # Standard, low-count (<=6), & tie-breaking solver
    │   ├── lipsync.ts              # Unified 2-way & multi-way lip sync resolver
    │   ├── episode.ts              # Competitive episode runner using ScoreBook
    │   ├── finale.ts               # Top 4 trigger, unrounded PPE crowning, final lip sync
    │   ├── cascade.ts              # Manual edits & cascading re-simulation
    │   ├── sorting.ts              # Default pinned sort & clickable header toggles
    │   ├── copy.ts                 # Narrative sentence builders (Screens 3–6 & Finale)
    │   └── __tests__/              # Strict TDD unit & edge-case test suites
    ├── persistence/                # Save/load validation & photo processing
    │   ├── schema.ts               # Zod schema (schemaVersion: 1), size & MIME/XSS guards
    │   ├── serializer.ts           # JSON parse/stringify & browser download helpers
    │   ├── imageProcessor.ts       # MIME/size check + Canvas resize/compress (160x160 WebP/JPEG)
    │   └── __tests__/
    ├── state/                      # Thin state orchestration layer
    │   ├── seasonReducer.ts        # Pure state machine for screen flow & user actions
    │   ├── useSeasonSimulator.ts   # React hook wiring reducer, default RNG, save/load, PNG export
    │   └── __tests__/
    ├── components/                 # UI faithfully matching design/
    │   ├── layout/                 # AppHeader, ErrorBoundary
    │   ├── modals/                 # HomeConfirmModal, Top4DecisionModal, CascadeConfirmModal
    │   ├── common/                 # ContestantAvatar, TierGroup, PlacementEditPopover
    │   ├── screens/                # StartingPage, SettingsPage, PerformanceScreen, SafeScreen,
    │   │                           # CritiquesScreen, LipSyncScreen, ResultsScreen, FinaleScreen
    │   └── __tests__/              # React Testing Library screen-flow & accessibility tests
    ├── utils/
    │   └── exportTablePng.ts       # Isolated off-screen unclipped PNG export adapter
    ├── styles/
    │   └── tokens.css              # WCAG-checked colors, spacing, typography, responsive rules
    ├── App.tsx
    └── main.tsx
```

---

## Phased TDD Roadmap

### Phase 0 — Project Scaffolding & Tooling
- [x] Initialize Vite + React 19 + TypeScript (`strict: true`) project (`package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`).
- [x] Install runtime deps (`zod`, `lucide-react`, `html-to-image`) and dev deps (`vitest`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom`, ESLint/Prettier config).
- [x] Configure `vitest` test script (`npm test`, `npm run test:watch`) and verify a smoke build (`npm run build`) and type-check (`npx tsc --noEmit`).
- [x] Add `src/styles/tokens.css` with WCAG AA-verified status colors and base responsive tokens.

### Phase 1 — Pure Simulation Engine (`src/engine/`, Strict TDD)
*Each module follows `Red → Green → Refactor` with zero React/DOM imports and zero raw `Math.random()`.*

- [x] **1.1 `types.ts` & `rng.ts`:** Core domain types (`Contestant`, `Placement`, `ScoreBook`, `EpisodeRecord`, `FinaleResult`, `SeasonState`, `Top4Decision`) and `Rng` interface (`nextInt(min, max)`) + `createDefaultRng()` + deterministic test sequence RNG.
- [x] **1.2 `scoring.ts`:** Score-to-tier mapping (`1–36`), placement point table (`5..0`), exact unrounded PPE calculation (excluding blank & Finale cells), `.toFixed(2)` formatting. Test boundary values `1, 6, 7, 12, 13, 18, 19, 24, 25, 30, 31, 36` and floating-point precision (`10/3`, `null` in Ep 1).
- [x] **1.3 `placements.ts`:** Standard (`N >= 7`) & low-count (`N = 6, 5, 4`) baselines and full tie-breaking solver:
  - 2-way and 3+-way `WIN` ties (`0 HIGH` on 3+ at `N >= 7` and 2+ at `N <= 6`)
  - 2nd-highest and 3rd-highest `HIGH` ties
  - 3rd-lowest `LOW` ties
  - 2nd-lowest tie (PPE save vs 3+-way lip sync, including Ep 1)
  - Absolute-lowest 3+ tie (2 lowest PPE + tie cutoff, Ep 1 all enter)
  - Mandatory `>= 2` `BTM 2` pull-down at `N <= 6` and extreme all-tied guard
  - `N = 6` `[30, 25, 25, 20, 15, 10]` (`20 = SAFE`, `0 LOW`) and `[30, 30, 25, 20, 15, 10]` (`25 = SAFE`, `0 HIGH`)
- [x] **1.4 `lipsync.ts`:** Unified `M >= 2` lip sync resolver:
  - Standard 2-way elimination
  - Double shantay (`> 30` & `PPE >= 3`) and double sashay (`< 7` & `PPE < 3`)
  - Episode 1 PPE-gate bypass for both shantay/sashay and ties
  - Equal-score non-shantay tie-breaker (unique lower PPE out; equal PPE draw)
  - 3+-way partial multi-sashay (2 of 3 `< 7` with `PPE < 3`), partial multi-shantay (must cover all lowest scorers), and min-2-finalists safety guard (triple-sashay attempt at Final 4)
- [x] **1.5 `episode.ts`:** Competitive episode runner reading existing entries from `ScoreBook`, generating only missing challenge/lip-sync scores via injected `Rng`, computing pre-episode PPE, invoking `placements.ts` + `lipsync.ts`, and emitting `EpisodeRecord` + updated `ScoreBook`.
- [x] **1.6 `finale.ts`:** Top 4 trigger check, crowning by exact unrounded PPE, non-draw Final Lip Sync re-roll loop (with injected `Rng`), `WINNER` / `RUNNER UP` / bronze `ELIM` assignment, confirming Finale does not affect PPE. Test `5 → 3`, `4 → 2`, `Top 4`, `Top 3`, 2-way & 3-way ties.
- [x] **1.7 `cascade.ts`:** Single-cell non-`ELIM` override (no rebalance/cascade) and `ELIM` transition cascading re-simulation:
  - Preserving existing challenge & lip sync scores
  - Generating only missing scores (revived queen / newly lip-syncing queen)
  - Clearing manual overrides in episodes `> e`
  - Truncating excess competitive episodes without deleting `ScoreBook` entries
  - Re-running existing Finale vs clearing old Finale when active count exceeds threshold
  - Confirming `top4Decision` never changes
- [x] **1.8 `sorting.ts`:** Default latest-episode pinned-elimination sort, default Finale sort, clicked Episode/PPE header toggle (desc/asc, no pinning, blank cells always bottom, `PPE` tie-breaker flips, `name` always A–Z).
- [x] **1.9 `copy.ts`:** English list formatter (`"A and B"`, `"A, B and C"`), non-spoiler cast-order Performance Summary grouping, SAFE, Critiques, multi-WIN, 3+-way bottom, lip sync tier grouping (`both did` / `all did` / split lines), shantay/sashay variants, Top 4 prompt, and Finale templates.

### Phase 2 — Persistence & Photo Processing (`src/persistence/`, Strict TDD)
- [x] **2.1 `schema.ts`:** Zod schema for `schemaVersion: 1`, integer bounds, unique IDs/names, cross-reference validation, 10 MB size limit, strict MIME/Base64 regex rejecting `image/svg+xml` and external URLs.
- [x] **2.2 `serializer.ts`:** Pure JSON parse/validate/serialize helpers + browser download helper.
- [x] **2.3 `imageProcessor.ts`:** Validate raw MIME (`jpeg`/`png`/`webp`) and 5 MB max size; Canvas square center-crop & resize to `160×160` px WebP (JPEG fallback) at quality `0.8`.
- [x] Write thorough negative tests for malformed JSON, wrong `schemaVersion`, oversized files, SVG uploads, SVG data URLs, and out-of-range scores.

### Phase 3 — State Orchestration (`src/state/`, TDD)
- [x] **3.1 `seasonReducer.ts`:** Pure state machine covering all screens, Settings updates, episode advancement, `SAFE` auto-skip, Top 4 decision modal, manual edit & cascade confirmation, save hydration, and Home reset.
- [x] **3.2 `useSeasonSimulator.ts`:** Thin React hook wiring `seasonReducer`, default RNG, persistence helpers, and PNG export.

### Phase 4 — UI Components Matching `design/` & PNG Export (`src/components/`, `src/utils/`)
- [x] **4.1 Layout & Common:** `ErrorBoundary`, `AppHeader`, `ContestantAvatar` (photo or silhouette SVG), `TierGroup`, `PlacementEditPopover`.
- [x] **4.2 Modals:** `HomeConfirmModal` (`design/Home_button.jpeg`), `Top4DecisionModal`, `CascadeConfirmModal` (all with focus trap, `Escape`, ARIA dialog roles).
- [ ] **4.3 Screens:**
  - `StartingPage` (`design/1.jpeg`) — disabled `Home` icon, load error handling.
  - `SettingsPage` (`design/2.jpeg`) — stepper `8..18` default `14`, dynamic rows, inline name validation, photo thumbnail preview + remove `×`.
  - `PerformanceScreen` (`design/3.jpeg`) — non-empty tiers, cast order, no numeric scores.
  - `SafeScreen` (`design/4.jpeg`) — 4-per-row grid, skipped when 0 `SAFE`.
  - `CritiquesScreen` (`design/5.jpeg`) — positive/negative critiques, winner(s), bottom(s).
  - `LipSyncScreen` (`design/6.jpeg`) — callout, grouped tier summary (no numeric scores), shantay/sashay variants.
  - `ResultsScreen` (`design/7.jpeg`) — sortable headers (`aria-sort`), status colors, `Challenge / Lip Sync` legend, inline edit popover, horizontal scroll with sticky `Contestants` column, `SAVE SIMULATION` + `NEXT > EPISODE`.
  - `FinaleScreen` + Final Results Table — finalists, optional Final Lip Sync, crowning, `EXPORT AS PNG` button.
- [ ] **4.4 `src/utils/exportTablePng.ts`:** Off-screen cloned table export with `overflow: visible`, `width = scrollWidth`, `pixelRatio: 2`.
- [ ] Write React Testing Library tests covering full screen flow, disabled `Home` icon on Starting Page, `Home` modal confirmation, `SAFE` skip at Final 4, inline editing/cascade prompt, save/load round-trip, and keyboard accessibility.

### Phase 5 — Integration, Verification & Polish
- [ ] Full-season deterministic integration tests (8, 14, and 18 contestants; double shantay; double sashay at Final 5 and Final 4; 3-way lip sync; PPE-tied Final Lip Sync; cascade edit revivals and truncations).
- [ ] Responsive verification at `360px`, `768px`, and `1440px` viewports.
- [ ] WCAG contrast audit across all status cell colors (`WIN`, `HIGH`, `SAFE`, `LOW`, `BTM 2`, `ELIM`, `WINNER`, `RUNNER UP`, bronze `ELIM`).
- [ ] Clean build (`npm run build`), type-check (`npx tsc --noEmit`), and full test suite (`npm test`).

---

## Future Public Deployment Checklist

Before deploying publicly (Vercel, Netlify, GitHub Pages, or Cloudflare Pages):

- [ ] Update `README.md` (fix existing typos, add setup/test/build/deploy instructions and feature overview).
- [ ] Choose and add a `LICENSE` file.
- [ ] Add an **unofficial fan-made disclaimer** in `README.md` and the app footer clarifying no affiliation with World of Wonder / RuPaul's Drag Race.
- [ ] Audit repository to confirm zero copyrighted show images, logos, audio, or trademarked media are bundled.
- [ ] Add favicon, `<title>`, meta description, and Open Graph tags in `index.html`.
- [ ] Verify no hard-coded `localhost` URLs exist anywhere in source or config.
- [ ] Verify `ErrorBoundary`, import size/MIME guards, and `html-to-image` PNG export in Chrome, Firefox, and Safari.
- [ ] Configure deployment settings on chosen static host (build command: `npm run build`, output directory: `dist`).
- [ ] Confirm clean Git history and `.gitignore` (exclude `node_modules/`, `dist/`, `.env*`, and local test saves).
