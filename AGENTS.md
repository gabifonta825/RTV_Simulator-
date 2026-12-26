# AGENTS.md — Project Rules & Engineering Guidelines

This file defines persistent rules for all contributors and AI coding agents working on the **RuPaul's Drag Race Simulator** (`RTV_Simulator`).

---

## 1. Language & Copy Rule

- **English only:** All UI copy, source code, identifiers, comments, commit guidance, tests, `README.md`, `docs/`, and `AGENTS.md` **must** be written in English.
- **Confirmed wireframe typo fixes:** Fix only the agreed spelling typos from the hand-drawn sketches:
  - `avarage` → `average`
  - `slighlty` → `slightly`
- Keep all other confirmed show copy faithful to `design/` and `docs/SPEC.md`.

---

## 2. Wireframe Fidelity Rule

- Treat the wireframes inside `design/` (`1.jpeg`–`7.jpeg` and `Home_button.jpeg`) as **read-only reference artifacts**. Never modify, rename, or delete files inside `design/`.
- **Do NOT add, remove, or alter features, layouts, buttons, or visual elements** from `design/` without consulting the user and receiving explicit confirmation first.
- Suggestions for improvements are welcome, but **always ask before implementing** anything that deviates from `design/` or `docs/SPEC.md`.
- Exact numeric stats (challenge scores, lip sync scores, and PPE) must appear **only** on the Results table — never on the Performance Summary, SAFE Announcement, Critiques, or Lip Sync screens.

---

## 3. Documentation Discipline

- **`docs/SPEC.md`** is the single source of truth for screen flow, rules, edge cases, copy templates, save schema, accessibility, and deployment constraints. Keep it updated whenever confirmed behavior changes.
- **`docs/DECISIONS.md`** records every confirmed product, rule, or technical decision using the format:
  - **Context**
  - **Decision**
  - **Alternatives Considered**
  - **Rationale**
- **`docs/PLAN.md`** defines the phased TDD implementation roadmap and future public-release checklist. Follow phases sequentially and update completion status as work progresses.

---

## 4. Strict TDD (`Red → Green → Refactor`)

- All simulation engine modules (`src/engine/`) and persistence/validation modules (`src/persistence/`) **must** be built using strict TDD:
  1. **Red:** Write failing unit/edge-case tests first that specify exact expected behavior from `docs/SPEC.md`.
  2. **Green:** Write the minimal implementation required to make the tests pass.
  3. **Refactor:** Clean up and simplify while keeping the test suite green.
- Every rule edge case documented in `docs/SPEC.md` (ties at `N >= 7` and `N <= 6`, Episode 1 gate bypass, multi-way lip syncs, minimum-2-finalists guard, final lip sync re-roll, cascading re-simulation, sorting edge cases, and invalid save/image inputs) must have dedicated tests.

---

## 5. Injectable Randomness

- **Never call raw `Math.random()` inside `src/engine/`.**
- All random integer generation must flow through the injected `Rng` interface (`nextInt(min: number, max: number): number`, inclusive of both bounds).
- Provide a default production RNG wrapper at the state/app boundary (`src/state/` or `src/engine/rng.ts`) and deterministic mock/seeded RNG helpers for unit tests.

---

## 6. Architecture Boundaries

Keep modules strictly decoupled so pure simulation logic remains independent of React and the DOM:

- `src/engine/` — **Pure TypeScript only.** Zero imports from `react`, `react-dom`, DOM globals (`window`, `document`), or browser APIs.
- `src/persistence/` — Zod save-file schema validation, JSON import/export serialization, and client-side Canvas image compression.
- `src/state/` — Thin orchestration layer: pure state-machine reducer (`seasonReducer.ts`) and React hook (`useSeasonSimulator.ts`) wiring default RNG, persistence, and PNG export.
- `src/components/` — Presentational and screen components faithful to `design/`. **No simulation math, tie-breaking rules, or sort comparators inside UI components**; call pure functions from `src/engine/`.
- `src/utils/exportTablePng.ts` — Isolated adapter for off-screen, unclipped full-table PNG export.
- `src/styles/tokens.css` — Centralized design tokens, status colors (WCAG-checked), spacing, and responsive breakpoints.

---

## 7. Security, Privacy, Accessibility & Deployment Hygiene

- **Static SPA readiness:** Keep the app 100% client-side with **no hard-coded `localhost` URLs** and no backend dependencies.
- **XSS safety:** Never use `dangerouslySetInnerHTML`, `innerHTML`, or unsanitized HTML rendering.
- **Save import safety:** Enforce strict Zod validation (`schemaVersion: 1`) and a **10 MB** max file size on imported `.json` saves.
- **Image upload & import safety:** Accept only `image/jpeg`, `image/png`, and `image/webp`. Explicitly **reject `image/svg+xml`** on both photo upload and save-file import. Resize/center-crop uploaded photos client-side to `160×160` px WebP (JPEG fallback) at quality `0.8` (max **5 MB** raw input).
- **Privacy:** All data processing happens locally in the user's browser; never upload user photos or saves to external servers.
- **Accessibility & responsiveness:** Use semantic HTML, keyboard-accessible controls, visible focus states, appropriate ARIA labels/roles, WCAG-checked text contrast on all status cells, and ergonomic horizontal scrolling for wide season tables.
- **Error resilience:** Wrap the app root in a React `ErrorBoundary`.
- **Legal & asset hygiene:** Do not commit copyrighted show photos, logos, audio, or trademarked media into the repository. Include an unofficial fan-made disclaimer before public release (see `docs/PLAN.md`).
