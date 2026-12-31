# Specification (`SPEC.md`) — RuPaul's Drag Race Simulator

> Single source of truth for product behavior, screen flow, simulation rules, edge cases, data schemas, and deployment readiness.

---

## 1. Product Overview & Scope

- **Product:** A 100% client-side **RuPaul's Drag Race Simulator** web application running on `localhost` first and designed for static public hosting (Vercel, Netlify, GitHub Pages, or Cloudflare Pages).
- **v1 Scope:** Single show format (RuPaul's Drag Race) covering cast setup, episode-by-episode competitive simulation, interactive placement editing with cascading re-simulation, save/load `.json` persistence, Top 4 decision, Season Finale, and full-table PNG export.
- **Non-Goals for v1:** No user accounts, backend API, server-side storage, multiplayer, audio/video assets, or additional reality TV shows. Keep the folder structure modular so other shows could be added later under separate engine/UI namespaces without coupling.
- **Reference Wireframes:** All screens follow the hand-drawn wireframes inside `design/` (`1.jpeg`–`7.jpeg` and `Home_button.jpeg`) faithfully. Only the confirmed spelling typos (`avarage` → `average`, `slighlty` → `slightly`) are fixed.

---

## 2. Screen Flow & Wireframe Specification

### Navigation Overview

```text
Starting Page (design/1.jpeg)
 ├── Load a Simulation (.json) ──► Resumes exact saved screen/state
 └── Start a New Simulation ─────► Settings (design/2.jpeg)
                                      └── Start Simulation ──► Episode 1 Flow

Per-Episode Flow (strictly forward-only via NEXT >):
  [Top 4 Decision Modal — only when starting an episode with exactly 4 active contestants & top4Decision unset]
  1. Performance Summary (design/3.jpeg)
  2. SAFE Announcement (design/4.jpeg)   ← skipped if 0 contestants are SAFE
  3. Critiques, WIN & BTM 2 (design/5.jpeg)
  4. Lip Sync (design/6.jpeg)
  5. Episode Results Table (design/7.jpeg)
       ├── Save Simulation (.json)
       └── Next Episode ──► Next Episode Flow OR Season Finale Flow

Season Finale Flow:
  1. Finalists Announcement (+ Final Lip Sync if tied on unrounded PPE)
  2. Crowning Announcement
  3. Final Results Table (with Finale column)
       ├── Save Simulation (.json)
       └── Export as PNG
```

### 2.1 Starting Page (`design/1.jpeg`)
- Main heading: `DRAG RACE SIMULATOR`
- Subheader: `STARTING PAGE` with the `Home` icon rendered as **disabled** (non-interactive).
- Two side-by-side action cards:
  1. `LOAD A SIMULATION` (upload icon) — opens a `.json` file picker, validates the save file (see Section 7), and resumes from the exact saved state (episode/sub-screen/finale/results). Invalid files display a dismissible inline alert banner (`role="alert"`) above the action area without altering app state (ADR-020).
  2. `START A NEW SIMULATION` (document icon) — navigates to `Settings`.

### 2.2 Settings (`design/2.jpeg`)
- Header: Enabled `Home` button (left), `SETTINGS` + gear icon (center), `RPDR SIMULATOR` (top-right).
- Control: `* Number of contestants` numeric stepper (`min: 8`, `max: 18`, `default: 14`).
  - Changing the count dynamically shows `x` rows (`1` to `x`). Increasing adds empty rows; decreasing trims trailing rows (or retains state safely in the session while reducing visible cast count only on submit — trimmed rows must not crash validation).
- Each contestant row `i` (`1..x`):
  - Label: `i - Name`
  - Required text input for name.
  - Validation rules: trim leading/trailing whitespace, collapse consecutive internal whitespace to a single space, max **40 characters**, non-empty, and **case-insensitive unique** across the active `x` rows. Show clear inline validation errors (immediately for duplicates, >40 characters, or invalid photos; on blur for empty required rows) and visually disable `START SIMULATION` while invalid alongside a concise helper summary (ADR-020).
  - Optional `Photo` upload control: accepts `image/jpeg`, `image/png`, `image/webp` up to **5 MB** raw size (rejects `image/svg+xml` and unsupported types with an inline error). Once uploaded, displays a small thumbnail preview and a remove (`×`) button. When absent, displays a built-in head-and-shoulders silhouette SVG matching the wireframe frames.
- Primary button: `START SIMULATION`.

### 2.3 Inner Header (All Screens After Starting Page)
- Left: `Home` button (enabled).
- Center: Screen title (`SETTINGS`, `EPISODE X`, `EPISODE X RESULTS`, or `SEASON FINALE`).
- Right: `RPDR SIMULATOR` (rendered as a compact 2-line `RPDR / SIMULATOR` label).
- Remains single-row down to `360px` mobile viewports with tighter responsive typography (ADR-018).

### 2.4 Home Confirmation Modal (`design/Home_button.jpeg`)
- Triggered **every time** `Home` is clicked during an active simulation, and on `Settings` **only if any field was modified** (otherwise navigates immediately to Starting Page).
- Copy:
  > Are you sure you want to return to the starting page?  
  > (You can't load the same simulation again if you haven't saved it)
- Buttons: `YES, RETURN ✓` (resets state and returns to Starting Page) and `NO, GO BACK` (closes modal and preserves current state).
- Keyboard & dismissal: `Escape` closes the modal (`NO, GO BACK`); focus is trapped inside the modal while open. Clicking the dimmed backdrop outside the modal does **not** close it (ADR-019).

### 2.5 Per-Episode Screens (`design/3.jpeg`–`7.jpeg`)
Navigation across Screens 1–4 is **strictly forward-only** via the `NEXT >` button. **Exact numeric scores are NEVER displayed on Screens 1–4.**

1. **Performance Summary (`design/3.jpeg`):**
   - Header: `EPISODE X`
   - Groups active contestants by challenge score tier from best to worst: `amazing`, `good`, `slightly above average`, `average`, `below average`, `very bad`.
   - Render **only non-empty tiers**.
   - Within each tier, order contestants by **cast/entry order** (matching their Settings row order) so challenge score rankings are **not spoiled** before Critiques.
   - Each square double-bordered portrait frame displays a subtle centered contestant name beneath the frame alongside the group caption (consistent across narrative screens so silhouette-only casts stay readable; ADR-018).
   - Caption beneath each tier row uses exact English list formatting (Section 6).
   - Footer: `NEXT >`.

2. **SAFE Announcement (`design/4.jpeg`):**
   - Header: `EPISODE X`
   - Portrait grid of all `SAFE` contestants (up to 4 portraits per row, ordered by cast order) + caption: `"[Names], you are safe!"`.
   - **Auto-skip rule:** Skip this screen entirely whenever `0` contestants earn `SAFE` (covers Final 4 and any Final 5/6+ tie that leaves zero `SAFE` contestants).
   - Footer: `NEXT >`.

3. **Critiques, WIN & BTM 2 (`design/5.jpeg`):**
   - Header: `EPISODE X`
   - Four stacked blocks (portraits + caption):
     1. Positive critiques: all `WIN` and `HIGH` contestants.
     2. Negative critiques: all `LOW` and lip-syncing (`BTM 2` / `ELIM`) contestants.
     3. Challenge winner(s): all `WIN` contestants.
     4. Bottom contestant(s): all lip-syncing contestants.
   - If a group is empty (e.g., no `LOW`s at Final 4/5, or the theoretical all-tied case with 0 `WIN`s), omit the empty sub-group gracefully.
   - Footer: `NEXT >`.

4. **Lip Sync Screen (`design/6.jpeg`):**
   - Header: `EPISODE X`
   - Stacked blocks:
     1. Callout: portraits of lip-syncing contestants + `lipsync FOR YOUR... LIFE!!!` line.
     2. Lip sync performance tier summary: **NO numeric scores.** Group contestants who share the same tier (`both did` / `all did`); if participants landed in different tiers, show separate lines ordered highest tier to lowest tier.
     3. `Shantay` block (omitted on all-sashay outcomes).
     4. `Sashay` block (omitted on all-shantay / draw outcomes).
   - Footer: `NEXT >`.

5. **Episode Results Table (`design/7.jpeg`):**
   - Header: `EPISODE X RESULTS`
   - Toolbar above table: legend clarifying lip sync cells (`Challenge / Lip Sync`, shown when scores are visible) and an accessible `Show challenge scores` toggle switch (defaults to **ON**, persists in session state across episode navigation and edits without mutating `scoreBook` or `SaveFileV1`).
   - Cumulative season results table (detailed formatting, colors, sorting, and editing in Sections 4 and 5).
   - Any manual-edit, save, or export error appears as a dismissible inline alert banner (`role="alert"`) directly above the footer actions (ADR-020).
   - Footer: `SAVE SIMULATION` (download icon, left) and `NEXT EPISODE >` (right, single line with chevron after the label; ADR-021).
   - Exact numeric stats (challenge scores, lip sync scores, and PPE) appear **ONLY** on this screen and the Final Results Table (and can be hidden in the table via `Show challenge scores`).

### 2.6 Top 4 Decision Modal
- **Trigger:** Shown **only** when starting a new episode with **exactly `4` active contestants** and `top4Decision` is still `null`.
  - If a double sashay at Final 5 drops active contestants from `5 → 3`, this modal is **not** triggered; the season proceeds straight to a Top 3 Finale.
  - If a double sashay at Final 4 drops active contestants from `4 → 2`, the season proceeds straight to a Final 2 Finale.
- Copy: `"4 contestants remain! How would you like to conclude the season?"`
- Choices:
  - `"One More Episode (Top 3)"` → sets `top4Decision = 'top3'` and simulates the next competitive episode.
  - `"Finish Now (Top 4)"` → sets `top4Decision = 'top4'` and proceeds directly to the Season Finale.
  - `"Cancel"` (and `Escape`) → closes the modal without setting `top4Decision`, staying on `Episode X Results` (ADR-017, ADR-019). Clicking the dimmed backdrop does **not** close the modal.
- Once chosen, `top4Decision` is **permanently fixed** for the season, including during cascading re-simulation.

### 2.7 Season Finale Narrative & Final Results Table
- **Narrative screens (forward-only via `NEXT >`):**
  1. Finalists announcement displaying all remaining finalists.
  2. **Final Lip Sync screen** *(shown only when 2+ finalists tie for the highest unrounded PPE)*: displays lip sync callout, tier summary (no numeric scores), and winner announcement.
  3. Crowning announcement: `"[Name], congratulations, you are the winner of this season!"`.
- **Final Results Table:**
  - Same table structure as Episode Results Table plus a trailing `Finale` column.
  - Any manual-edit, save, or export error appears as a dismissible inline alert banner (`role="alert"`) directly above the footer actions (ADR-020).
  - Footer: `SAVE SIMULATION` (left) and `EXPORT AS PNG` (right, replacing `NEXT EPISODE >`).

---

## 3. Simulation Rules & Scoring Engine

All randomness uses an injected `Rng` (`nextInt(min, max)`, inclusive). Raw `Math.random()` is forbidden inside `src/engine/`.

### 3.1 Score Range & Performance Tiers
Both **challenge scores** and **lip sync scores** are integers in `[1, 36]`:

| Score Range | Tier Label |
| --- | --- |
| `31–36` | `amazing` |
| `25–30` | `good` |
| `19–24` | `slightly above average` |
| `13–18` | `average` |
| `7–12` | `below average` |
| `1–6` | `very bad` |

### 3.2 Placements & PPE (Points Per Episode)

| Placement | Points | Notes |
| --- | --- | --- |
| `WIN` | `5` | Highest challenge placement |
| `HIGH` | `4` | Top critiques (non-winner) |
| `SAFE` | `3` | Safe contestants |
| `LOW` | `2` | Negative critiques (saved from lip sync) |
| `BTM 2` | `1` | Competed in lip sync and stayed (used for all surviving lip-syncers, including 3+-way) |
| `ELIM` | `0` | Eliminated in lip sync |

- **PPE Formula:** `totalPoints / competitiveEpisodesCompetedIn`.
- **Excluded:** Blank post-elimination cells and the Season Finale column do **not** contribute to PPE.
- **Precision:** **All internal comparisons and tie-breakers use exact unrounded floating-point values** (or exact rational cross-multiplication where desired). Display **always** formats PPE to **2 decimal places** (`.toFixed(2)`, e.g., `5.00`, `4.00`, `3.33`).
- **Pre-episode PPE in Episode 1:** `null` (no prior episodes). All contestants are treated as tied/equal in PPE during Episode 1.

### 3.3 Baseline Placement Distributions (Before Ties)

| Active Count (`N`) | Baseline Placements |
| --- | --- |
| `N >= 7` | 1 `WIN`, 2 `HIGH`, `N - 6` `SAFE`, 1 `LOW`, 1 `BTM 2`, 1 `ELIM` |
| `N = 6` | 1 `WIN`, 1 `HIGH`, 1 `SAFE`, 1 `LOW`, 1 `BTM 2`, 1 `ELIM` |
| `N = 5` | 1 `WIN`, 1 `HIGH`, 1 `SAFE`, 1 `BTM 2`, 1 `ELIM` *(no `LOW`)* |
| `N = 4` | 1 `WIN`, 1 `HIGH`, 1 `BTM 2`, 1 `ELIM` *(no `SAFE`, no `LOW`)* |

*(Note: Before the lip sync resolves, the 2+ bottom contestants are provisionally designated as lip-sync participants; after the lip sync, survivors receive `BTM 2` and eliminated contestants receive `ELIM`.)*

### 3.4 Challenge Placement & Tie-Breaking Algorithm

Let `active` be the `N` active contestants sorted into distinct **score groups** from highest score to lowest score, where each group shares the exact same challenge score. Whenever a tie-breaker needs PPE, compare **pre-episode unrounded PPE** (in Episode 1, all contestants tie on PPE).

#### Step 1 — Reserve Mandatory Lip Sync Participants (`>= 2` Contestants)
Every competitive episode **must** have at least `2` contestants in the lip sync. Reserve them from the lowest score groups first:

1. Start from the lowest score group `G_last`:
   - **If `|G_last| === 1`:** Put that contestant in the lip sync, then inspect `G_prev` (2nd-lowest score group):
     - If `|G_prev| === 1`: put that contestant in the lip sync (standard 2-way).
     - If `|G_prev| >= 2` (**tie for 2nd-lowest score**): rank `G_prev` by pre-episode unrounded PPE ascending. Select the contestant(s) tied at the **lowest unrounded PPE** to enter the lip sync (creates a 3+-way lip sync if 2+ share that lowest PPE, including in Episode 1). All remaining higher-PPE contestants in `G_prev` are saved from the lip sync (and marked as *saved-from-bottom*).
   - **If `|G_last| === 2`:** Both enter the lip sync (standard 2-way).
   - **If `|G_last| >= 3` (tie for absolute lowest score):** Rank `G_last` by pre-episode unrounded PPE ascending. Let `cutoffPpe` be the PPE of the 2nd contestant in that sorted order (index `1`). Select **all** contestants in `G_last` with `ppe <= cutoffPpe` (or all of `G_last` in Episode 1) to enter the lip sync (creating a 3+-way lip sync if more than 2 share `<= cutoffPpe`). All remaining strictly higher-PPE contestants in `G_last` are saved from the lip sync (and marked as *saved-from-bottom*).
2. **Low-count / all-tied safety check:** Reserving lip sync first guarantees `>= 2` contestants enter the lip sync even at `N = 4, 5, 6`. If every active contestant ties on the exact same challenge score AND the same pre-episode PPE, all `N` contestants enter the lip sync (`0 WIN`, `0 HIGH`, `0 SAFE`, `0 LOW`).

Let `remaining` be all active contestants NOT selected for the lip sync, still grouped by distinct score descending.

#### Step 2 — Assign `LOW` (Bottom Saved Contestants)
- **Standard (`N >= 7`):**
  - If any contestants were *saved-from-bottom* (from a tie in `G_last` or `G_prev`), **all** of them receive `LOW`, pushing out the next-lowest score group (which becomes eligible for `SAFE` or higher). *(If all `N >= 7` contestants tied on the exact same score with differing PPEs so the sole remaining group was *saved-from-bottom*, it still receives `LOW` with `0 WIN`.)*
  - Otherwise, if `remaining` has only 1 score group (`R_0 === R_last`), leave it for Step 3 to earn `WIN` (`0 LOW`). When `remaining` has 2+ distinct score groups, the lowest remaining score group (`R_last`) receives `LOW` — if multiple contestants tie for 3rd-lowest score, **all** of them receive `LOW`.
- **Low count (`N = 6`):**
  - If any contestants were *saved-from-bottom*, they receive `LOW` (subject to not displacing `WIN`/`HIGH` — see Step 3, higher placement wins).
  - Otherwise, `LOW` is filled only after `WIN`, `HIGH`, and `SAFE` rules below (so if a tie for `HIGH` leaves only 1 middle contestant, that contestant gets `SAFE` and there are `0 LOW`).
- **Low count (`N = 5` and `N = 4`):** No `LOW` placement by default. Any contestant *saved-from-bottom* flows into `remaining` and receives the highest eligible placement (`SAFE` at `N = 5`, `HIGH` at `N = 4` if not higher).

#### Step 3 — Assign `WIN`, `HIGH`, and `SAFE` to `remaining`
Process remaining score groups from highest (`R_0`) downward, never overwriting a contestant already pulled into the mandatory lip sync:

- **Standard (`N >= 7`):**
  - `R_0` (highest score): All earn `WIN`.
    - If `|R_0| === 1`: continue assigning `HIGH`.
    - If `|R_0| === 2`: leave **1** `HIGH` rank slot (`HIGH` goes to `R_1` — all tied in `R_1` earn `HIGH`).
    - If `|R_0| >= 3`: **`0` `HIGH`s** are awarded.
  - `HIGH` assignment (only if `WIN` count `< 3` and `R_1` exists and is not already assigned `LOW`):
    - If `|R_0| === 1` and `|R_1| >= 2` (**tie for 2nd highest**): **all** contestants in `R_1` earn `HIGH`; the 3rd-highest score group (`R_2`) becomes `SAFE` (unless already assigned `LOW`).
    - If `|R_0| === 1` and `|R_1| === 1`: `R_1` earns `HIGH`, and **all** contestants in `R_2` (if present and not assigned `LOW`) earn `HIGH` (allowing > 2 total `HIGH`s on a tie for 3rd highest).
    - If `|R_0| === 2`: **all** contestants in `R_1` (if present and not assigned `LOW`) earn `HIGH`.
  - All other unassigned contestants in `remaining` earn `SAFE`.

- **Low count (`N = 6`, baseline `WIN - HIGH - SAFE - LOW - BTM 2 - ELIM`):**
  - Top cap is **2** (`WIN + HIGH` baseline = 2).
  - `R_0` earns `WIN`.
    - If `|R_0| >= 2`: **`0` `HIGH`s** (next highest receives `SAFE` rather than `HIGH`).
    - If `|R_0| === 1`: `R_1` (all tied contestants in `R_1`) earns `HIGH`.
  - Priority order for remaining slots from highest score downward: `SAFE` (at least 1 slot if any contestant remains) → `LOW` (lowest remaining unassigned contestant(s), unless saved-from-bottom already occupied `LOW`).
  - Example (`[30, 25, 25, 20, 15, 10]`): `30 = WIN`, `25/25 = HIGH`, `20 = SAFE` (`0 LOW`), `15/10 = BTM 2/ELIM`.
  - Example (`[30, 30, 25, 20, 15, 10]`): `30/30 = WIN`, `25 = SAFE` (`0 HIGH`), `20 = LOW`, `15/10 = BTM 2/ELIM`.

- **Low count (`N = 5`, baseline `WIN - HIGH - SAFE - BTM 2 - ELIM`):**
  - `R_0` earns `WIN`.
    - If `|R_0| >= 2`: **`0` `HIGH`s**.
    - If `|R_0| === 1`: `R_1` earns `HIGH`.
  - Any unassigned contestants in `remaining` earn `SAFE` (no `LOW`).

- **Low count (`N = 4`, baseline `WIN - HIGH - BTM 2 - ELIM`):**
  - `R_0` earns `WIN`.
    - If `|R_0| >= 2`: **`0` `HIGH`s**.
    - If `|R_0| === 1`: `R_1` earns `HIGH`.
  - *(No `SAFE`, no `LOW`.)*

### 3.5 Unified Lip Sync Resolution Algorithm (`M >= 2` Participants)

Each lip-syncing contestant gets an integer `lsScore` in `[1, 36]`. Let `prePpe` be the contestant's unrounded PPE **before** this lip sync (`null` in Episode 1).

Define eligibility predicates:
- `sashayEligible(c)` = `c.lsScore < 7 && (episodeNumber === 1 || c.prePpe < 3)`
- `shantayEligible(c)` = `c.lsScore > 30 && (episodeNumber === 1 || c.prePpe >= 3)`

Evaluate in exact order:

1. **Double / Multi Sashay:**
   - Let `sashayers = participants.filter(sashayEligible)`.
   - If `sashayers.length >= 2`:
     - **Min-2-Finalists Safety Guard:** Maximum allowed eliminations is `maxElims = Math.max(0, activeCount - 2)`.
     - If `sashayers.length > maxElims`: sort `sashayers` by `lsScore` ascending → `prePpe` ascending (`null` equal) → `name` A–Z, and eliminate only the first `maxElims` contestants (e.g., a 3-way triple-sashay attempt at Final 4 eliminates 2 so a Final 2 remains).
     - All eliminated contestants receive `ELIM`; all other lip-sync participants receive `BTM 2`.

2. **Double / Multi Shantay (All Stay):**
   - Otherwise, let `minScore = Math.min(...participants.map(p => p.lsScore))`.
   - Let `lowestGroup = participants.filter(p => p.lsScore === minScore)`.
   - Let `shantayers = participants.filter(shantayEligible)`.
   - If `shantayers.length >= 2` AND **every** contestant in `lowestGroup` is in `shantayers`:
     - **All** lip-sync participants stay and receive `BTM 2`.

3. **Standard Elimination / Tie Resolution:**
   - Otherwise, inspect `lowestGroup`:
     - If `lowestGroup.length === 1`: that contestant is `ELIM`; all others are `BTM 2`.
     - If `lowestGroup.length >= 2` (tie for lowest score not resolved by multi-shantay):
       - In Episode 1 (all `prePpe === null`): **no one is eliminated**; all receive `BTM 2`.
       - In Episode `>= 2`: find the minimum `prePpe` among `lowestGroup`. If a **unique** contestant has that minimum `prePpe`, she is `ELIM` and all others are `BTM 2`. If `2+` tie for minimum `prePpe`, **no one is eliminated** and all receive `BTM 2`.

*Note on 2-way equivalence:* For `M = 2`, the rules above match the exact classic spec:
- Both `< 7` & (`Ep 1` or both `PPE < 3`) → Double Sashay.
- Both `> 30` & (`Ep 1` or both `PPE >= 3`) → Double Shantay.
- Equal scores otherwise → lower unrounded PPE is `ELIM`, or draw (both stay) if PPE is also tied / Episode 1.
- Otherwise → lower lip sync score is `ELIM`.

### 3.6 Season Finale Rules
- Triggered when:
  - Active count drops to `<= 3` (including `5 → 3` double sashay or `4 → 2` double sashay), OR
  - Active count is `4` and `top4Decision === 'top4'`.
- **No final challenge score** is generated.
- Rank finalists by exact **unrounded cumulative PPE** from prior competitive episodes.
- **Unique highest PPE:** That finalist is `WINNER` (gold); all other finalists are `RUNNER UP` (silver).
- **Tie for highest PPE (`2+` finalists):**
  - All tied top-PPE finalists compete in a **Final Lip Sync** (integer score `1..36` each via injected `Rng`).
  - Finalists who did **not** tie for highest PPE do not lip sync and receive `ELIM` (bronze).
  - Double shantay and double sashay rules do **not** apply to the Final Lip Sync; it **cannot end in a draw**.
  - If the highest final lip sync score is tied, **re-roll all Final Lip Sync participants' scores together** using the injected `Rng` until a unique highest score emerges (so `WINNER` strictly outscores every `RUNNER UP` on the Final Results Table).
  - Unique highest final lip sync score → `WINNER` (gold).
  - Other final lip sync participants → `RUNNER UP` (silver).
- The Finale does **not** modify any contestant's `PPE`.

---

## 4. Results Table Formatting, Status Colors & Sorting

### 4.1 Columns & Cell Formats
- `Contestants`: avatar thumbnail (or silhouette SVG) + contestant name.
- `Episode 1 .. Episode K`:
  - Non-lip-sync placement: `WIN (36)`, `HIGH (32)`, `SAFE (22)`, `LOW (14)` (or placement label only when `Show challenge scores` is toggled **OFF**).
  - Lip-sync placement: `BTM 2 (12 / 28)` or `ELIM (10 / 15)` (`challengeScore / lipSyncScore`). If a contestant was manually overridden to `BTM 2` or `ELIM` without a recorded `lipSyncScore`, display `BTM 2 (12)` or `ELIM (10)`. When `Show challenge scores` is toggled **OFF**, display `BTM 2` or `ELIM` only while keeping cell dimensions, column alignment, and underlying `scoreBook` values intact.
  - Post-elimination cell: **gray and completely blank** (no text, dash, or placeholder symbol).
- `Finale` (only on Final Results Table):
  - Decided purely by PPE: `WINNER`, `RUNNER UP`.
  - Decided by Final Lip Sync: `WINNER (31)`, `RUNNER UP (24)`, `ELIM` (bronze, for finalists outside the tie). When `Show challenge scores` is toggled **OFF**, display `WINNER`, `RUNNER UP`, `ELIM` without score parentheses.
- `PPE`: Always formatted to 2 decimal places (`5.00`, `4.00`, `3.33`).

### 4.2 Status Color Semantics (WCAG-Accessible Tokens)
Defined as CSS custom properties in `src/styles/tokens.css`, ensuring ≥ 4.5:1 text contrast on every status cell. The app uses a Drag Race-inspired pink and magenta theme (`#F9C6DC` page background, `#FDE4EE` / `#FFF2F7` pink surfaces, `#C2185B` magenta headers/primary actions/active toggle, `#880E4F` hover/emphasis, `#2D0B1E` / `#5C2240` high-contrast plum text) while keeping all 10 table placement/status cell colors distinct and unchanged (ADR-021):

| Placement | Visual Color |
| --- | --- |
| `WIN` | Green |
| `HIGH` | Light Green |
| `SAFE` | Yellow |
| `LOW` | Orange |
| `BTM 2` | Red |
| `ELIM` (episode) | Dark Red (light text) |
| Post-elimination cell | Gray (blank) |
| `WINNER` (Finale) | Gold |
| `RUNNER UP` (Finale) | Silver |
| `ELIM` (Finale, before final lip sync) | Bronze |

### 4.3 Sorting & Tie-Breakers

- **Default sort (competitive episode Results screen):** Sort by **latest simulated episode**, descending.
  - Surviving contestants appear above eliminated contestants.
  - Eliminated contestants (including anyone `ELIM` in the latest episode) are **pinned at the bottom** in reverse elimination order (most recently eliminated highest within the bottom block; Episode 1 eliminations at the very bottom).
  - Within survivors: `challengeScore` desc → unrounded `PPE` desc → `name` A–Z (case-insensitive).
  - Within contestants eliminated in the *same* episode: `challengeScore` desc → unrounded `PPE` desc → `name` A–Z.
- **Default sort (Final Results Table):**
  - `WINNER` → `RUNNER UP` (by final lip sync score desc if applicable, then unrounded `PPE` desc, then `name` A–Z) → bronze `ELIM` finalists (by unrounded `PPE` desc, then `name` A–Z) → earlier eliminated contestants pinned at the bottom in reverse elimination order.
- **Interactive column header sort (Episode `1..K` or `PPE`):**
  - First click on an inactive column sorts **descending**; clicking the active column toggles between **descending** and **ascending**.
  - **Eliminated contestants are NOT pinned** to the bottom when sorting by an earlier episode or by `PPE`.
  - **Blank post-elimination cells** always sink to the **bottom** regardless of ascending/descending direction.
  - **Episode column comparator:** `challengeScore` (toggle dir) → unrounded `PPE` (**flips with toggle dir**) → `name` (**always A–Z**, case-insensitive).
  - **`PPE` column comparator:** unrounded `PPE` (toggle dir) → `name` (**always A–Z**, case-insensitive).
  - Clicking back to the **latest episode** in **descending** order restores the default pinned-elimination view.

---

## 5. Interactive Editing & Cascading Re-Simulation

### 5.1 Persistent `ScoreBook`
- Store generated scores keyed by `(contestantId, episodeNumber)`:
  - `challengeScore?: number`
  - `lipSyncScore?: number`
- Existing scores are **never discarded** when an earlier episode is re-simulated; new scores are generated **only when missing and required**.

### 5.2 Manual Placement Editing UX
- Clicking any **competitive episode** cell opens an inline popover/select listing: `WIN`, `HIGH`, `SAFE`, `LOW`, `BTM 2`, `ELIM`.
- Blank post-elimination cells and `Finale` cells are **not** editable (to bring back an eliminated contestant, change her placement in her `ELIM` episode).
- **Minimum-2-survivors guard:** Any manual `ELIM` edit that would leave fewer than `2` surviving contestants after the edited episode is rejected/disallowed (returning a typed validation error from the engine).
- **Non-`ELIM` ↔ non-`ELIM` edits:**
  - Modify **only** that single cell's placement.
  - Other placements in that episode do **not** auto-rebalance.
  - Changing a non-lip-sync cell to `BTM 2` or `ELIM` does **not** fabricate a synthetic `lipSyncScore`; any previously stored `lipSyncScore` in `ScoreBook` is preserved.
  - All PPE values recalculate immediately.
- **`ELIM` transition edits** (`ELIM` → non-`ELIM` **or** non-`ELIM` → `ELIM`):
  - If later simulated episodes or a Finale exist, display a confirmation modal (`"Re-simulate later episodes?"` — `"Changing this elimination in Episode X will re-simulate later episodes and clear any manual overrides in episodes after Episode X."`) with `YES, APPLY CHANGE` and `CANCEL` buttons (ADR-019). Clicking the dimmed backdrop does **not** close the modal.
  - Once confirmed, execute cascading re-simulation across episodes `e + 1 .. lastSimulated`.

### 5.3 Cascading Re-Simulation Rules
Starting from the edited episode `e`:
1. Preserve the edited episode `e`'s manual placements (including its new `ELIM` set).
2. Clear any prior manual placement overrides in episodes `> e`.
3. Recompute active contestants entering episode `e + 1`.
4. Loop through existing simulated episode numbers `k = e + 1 .. previousLastCompetitiveEpisode`:
   - Check finale stop condition against the **locked `top4Decision`**:
     - Stop if `activeCount <= 3`, OR (`activeCount === 4 && top4Decision === 'top4'`).
     - If stopped early, truncate competitive episodes `>= k` (do not delete stored `ScoreBook` entries — keep them preserved in case the user edits back!).
   - Otherwise, re-run competitive episode `k` using existing `ScoreBook` entries for `(contestantId, k)`, generating challenge or lip sync scores via injected `Rng` **only where missing and required**.
5. After the loop:
   - If the active count satisfies the finale condition (`<= 3`, or `4 && top4Decision === 'top4'`) and a Finale previously existed: **re-run the Finale** with the updated finalists/PPE.
   - If the active count **exceeds** the finale threshold (`> 4`, or `4 && top4Decision === 'top3'`): **clear the old Finale** (if any) without auto-creating brand-new unseen episodes, so the user can continue via `NEXT EPISODE >`.
   - `top4Decision` is **never** changed by cascading re-simulation.

---

## 6. English Copy Specification

### 6.1 List Formatting Helper
- `1` item: `"A"`
- `2` items: `"A and B"`
- `3+` items: `"A, B and C"` (no Oxford comma, matching `design/3.jpeg`)

### 6.2 Episode Narrative Templates
- **Performance Summary (`design/3.jpeg`):**
  - `"[Names] did [tier]"` (e.g., `"X, Y and Z did amazing"`, `"Q did good"`, `"W, H, K and J did slightly above average"`).
- **SAFE Announcement (`design/4.jpeg`):**
  - `"[Names], you are safe!"`
- **Critiques, WIN & BTM 2 (`design/5.jpeg`):**
  - Positive critiques: `"[Names] got positive critiques"`
  - Negative critiques: `"[Names] got negative critiques"`
  - Single `WIN`: `"[Name], congratulations, you are the winner of this week's challenge"`
  - Multi `WIN`: `"[Names], congratulations, you are the winners of this week's challenge"`
  - `2` bottom: `"[A] and [B], I'm sorry my dears but you are both up for elimination"`
  - `3+` bottom: `"[Names], I'm sorry my dears, you are all up for elimination"`
- **Lip Sync (`design/6.jpeg`):**
  - Callout: `"[Names], the time has come for you to lipsync FOR YOUR... LIFE!!!"`
  - Tier summary:
    - All same tier (`2`): `"[A] and [B] both did [tier]"`
    - All same tier (`3+`): `"[Names] all did [tier]"`
    - Split tiers (ordered highest tier to lowest tier, one row per non-empty tier):
      - `1` contestant in tier: `"[A] did [tier]"`
      - `2` contestants in tier: `"[A] and [B] both did [tier]"`
      - `3+` contestants in tier: `"[Names] all did [tier]"`
  - Shantay outcomes:
    - `1` stays: `"[A], shantay, you stay!"`
    - `2` stay (double shantay / draw / partial): `"[A] and [B], shantay, you both stay!"`
    - `3+` stay (all stay): `"[Names], shantay, you all stay!"`
  - Sashay outcomes:
    - `1` eliminated: `"[A], sashay, away!"`
    - `2` eliminated (double sashay / partial): `"[A] and [B], I'm sorry my dears, you must both sashay away!"`
    - `3+` eliminated: `"[Names], I'm sorry my dears, you must all sashay away!"`

### 6.3 Top 4 & Season Finale Templates
- **Top 4 Prompt:**
  - Title/prompt: `"4 contestants remain! How would you like to conclude the season?"`
  - Buttons: `"One More Episode (Top 3)"` | `"Finish Now (Top 4)"`
- **Finalists Announcement:** `"Finalists: [Names]"` (plus `"It's time for our Grand Finale!"` header).
- **Final Lip Sync (only on PPE tie):**
  - `"[Names], you are tied at the top! The time has come for you to lipsync FOR THE CROWN!!!"`
  - Tier summary using the same tier-grouping formatter (no numeric scores).
- **Crowning Announcement:** `"[Name], congratulations, you are the winner of this season!"`

---

## 7. Persistence Schema, Photo Processing & PNG Export

### 7.1 Save File Format (`.json`, `schemaVersion: 1`)

```json
{
  "schemaVersion": 1,
  "savedAt": "2026-12-26T16:45:00.000Z",
  "screen": "results",
  "currentEpisode": 5,
  "contestants": [
    {
      "id": "c-1",
      "order": 0,
      "name": "Example Queen",
      "photoDataUrl": "data:image/webp;base64,..."
    }
  ],
  "scoreBook": {
    "c-1:1": { "challengeScore": 28 },
    "c-1:2": { "challengeScore": 11, "lipSyncScore": 26 }
  },
  "episodes": [
    {
      "episodeNumber": 1,
      "activeContestantIds": ["c-1"],
      "placements": { "c-1": "HIGH" },
      "lipSyncContestantIds": [],
      "eliminatedIds": [],
      "manualOverrideIds": [],
      "outcomeType": "single_elim"
    }
  ],
  "top4Decision": null,
  "finale": null
}
```

### 7.2 Save Import & Validation Security
- Max imported `.json` file size: **10 MB**.
- Validate strictly with **Zod** (`schemaVersion === 1`, strict objects rejecting unexpected extra properties, valid ISO-8601 `savedAt` timestamp, valid integer score ranges `1..36`, `8..18` contestants with contiguous `order` `0..N-1`, unique IDs, and pre-normalized case-insensitive unique names of `1..40` chars).
- Active simulation screens only: allow `performance`, `safe`, `critiques`, `lipsync`, `results`, `finale_finalists`, `finale_lipsync`, `finale_crowning`, and `finale_results` (reject `'start'` and `'settings'`). Require `episodes.length >= 1`, `currentEpisode === episodes.length` (including on `finale_*` screens), `finale === null` on episode screens, `finale !== null` on `finale_*` screens, `finale.hadFinalLipSync === true` on `'finale_lipsync'`, and at least one `'SAFE'` placement in the latest episode on `'safe'`.
- Consistent cross-references: sequential episodes (`1..K`), active sets matching prior survivors (`>= 4` active, `>= 2` survivors, rejecting 4 active when `top4Decision === 'top4'` while allowing `'top3'` or `null`), canonical `scoreBook` keys (`contestantId:episodeNumber`) for known contestants (preserving truncated entries `> K` and earlier-eliminated contestants), required `challengeScore` for active contestants and `lipSyncScore` for `lipSyncContestantIds` (manual non-lip-sync `BTM 2`/`ELIM` overrides do not require `lipSyncScore`), and consistent `finale` finalists/placements/Final Lip Sync tie-break results. `outcomeType` may diverge from `eliminatedIds` when `manualOverrideIds` is non-empty.
- Photo data URLs inside imported saves must match strict validation allowing **only** `data:image/jpeg;base64,...`, `data:image/png;base64,...`, or `data:image/webp;base64,...` with valid non-empty Base64 payloads. Explicitly reject `image/svg+xml`, `http://`, `https://`, and `javascript:` URLs.
- Reject malformed or oversized files gracefully with a user-facing error message.

### 7.3 Client-Side Photo Upload & Compression
- Allowed raw MIME types: `image/jpeg`, `image/png`, `image/webp`. Explicitly reject `image/svg+xml` and all other types.
- Max raw upload size: **5 MB**.
- Process locally via HTML5 Canvas: center-crop to a square and resize to **`160 × 160` px**, encode as `image/webp` at quality `0.8` (automatic fallback to `image/jpeg` at quality `0.8` if browser does not support WebP encoding). Target ~5–15 KB per contestant (~200 KB max for 18 contestants).

### 7.4 Full-Table PNG Export
- Triggered by `EXPORT AS PNG` on the Final Results Table (replaces `NEXT > EPISODE`).
- Implemented via `html-to-image` inside an isolated adapter (`src/utils/exportTablePng.ts`).
- Clones the rendered results table off-screen with `overflow: visible` and explicit `width = scrollWidth` at `pixelRatio: 2`, capturing **every column and row** with zero horizontal clipping.

---

## 8. Future Public Deployment, Security, Accessibility & Hygiene

- **Static Hosting:** Pure client-side SPA compatible with Vercel, Netlify, GitHub Pages, and Cloudflare Pages. No hard-coded `localhost` URLs; use Vite's relative-safe routing/state (no server-side catch-all needed since navigation is in-memory screen state).
- **Privacy:** Local-only processing; no telemetry, analytics, or external image/save uploads.
- **Responsiveness:** Clean adaptation from mobile widths (`360px`) to desktop (`1440px+`), with horizontal scroll wrapper (`overflow-x: auto`) and sticky `Contestants` column on wide season tables.
- **Accessibility:** WCAG AA text contrast (≥ 4.5:1) on all status badges/cells, semantic `<table>` / `<thead>` / `<th scope="col">` with `aria-sort`, keyboard navigation & focus management for modals and popovers, descriptive `aria-label`s on icon-only buttons (`Home`, photo upload, remove photo, sort indicators).
- **Resilience:** Top-level React `ErrorBoundary` with a clean recovery action back to the Starting Page.
- **Metadata & SEO:** Descriptive `<title>`, favicon, meta description, and Open Graph tags in `index.html`.
- **Legal & Branding Hygiene:** Keep an unofficial fan-made disclaimer in `README.md` (and footer upon public release). Never bundle copyrighted show photos, logos, or trademarked assets in the repository.
- **Project Hygiene:** Keep `README.md` accurate, select a license before public release, maintain clean Git history with atomic commits.
