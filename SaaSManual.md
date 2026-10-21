# QuickD SaaS Readiness Manual

This manual converts QuickD from a polished local Electron utility into a SaaS-ready photography workflow product. It is written as an implementation roadmap: each step has a goal, concrete work, and acceptance criteria so we can vibe-code through the app one point at a time.

## Current Product Position

QuickD is currently a local-first Electron app for fast photo culling. Its strongest value is speed: select/import a shoot, optionally run AI quality scan, cull with keyboard shortcuts, review deletions, and move files to Trash.

To become SaaS-ready, QuickD needs more than a web backend. It needs durable user value: accounts, projects, saved sessions, usage limits, billing, supportable onboarding, trust signals, and a design system that can scale into settings, account, billing, and history screens.

## Target SaaS Shape

The recommended product model is a hybrid desktop SaaS:

- Desktop app remains the core workflow because photographers work with large local files.
- Cloud account handles license, usage limits, projects metadata, presets, device activation, support, and optional sync.
- AI remains local-first where possible, but plan/usage limits can gate advanced scans, batch size, exports, or future cloud AI.
- The app should work in a useful offline mode, then sync/account-check when online.

## Guiding Principles

- Keep culling fast. SaaS features must not slow the main keyboard workflow.
- Preserve local privacy. Do not upload photos by default.
- Make trust visible. Photographers are deleting files; every destructive action must be clear, reversible where possible, and auditable.
- Build monetization around professional value, not annoyance.
- Centralize design and copy before adding many new surfaces.

## Phase 1: Product Contract Cleanup

### 1.1 Fix Feature Promise Mismatches

Goal: Make documented behavior match in-app behavior.

Work:

- Restore AI sensitivity selection in the AI prompt.
- Pass selected sensitivity into `scan()`.
- Update README only after behavior is correct.
- Confirm Windows RAW limitations are clear in both README and UI.

Acceptance criteria:

- User can choose Low, Medium, or High before scanning.
- Selected sensitivity affects scan results.
- README and UI describe the same flow.
- No hard-coded `FIXED_AI_SCAN_SENSITIVITY` remains in app flow.

### 1.2 Localize All User-Facing Screens

Goal: Make bilingual support real across the product.

Work:

- Move hard-coded strings from `AiReviewScreen` into `i18n.tsx`.
- Move remaining hard-coded CTA labels and empty states into i18n.
- Add translations for AI stats, errors, partial scan labels, and review actions.
- Keep technical short labels like `BLINK`, `OVER`, `UNDER` only if they are intentionally universal.

Acceptance criteria:

- Switching EN/ZH changes all main flow screens.
- AI review has no hard-coded English user-facing strings.
- Summary screen CTA text is localized.

### 1.3 Handle Partial Delete Failures

Goal: Prevent false success after destructive operations.

Work:

- Capture `deleteFiles()` result in the renderer.
- Show success, partial success, and failure states.
- List failed files with a short reason.
- Keep “Start over” disabled or secondary until failures are acknowledged.

Acceptance criteria:

- If one file fails to move to Trash, the UI does not say all files were moved.
- User can see which files failed.
- Successful files are still counted correctly.

### 1.4 Replace Donation Positioning

Goal: Move from hobby-app trust signals to professional product trust signals.

Work:

- Remove or hide “Buy me a coffee” from the app workflow.
- Replace with one of:
  - `Upgrade` if billing exists.
  - `Export session report` if no billing yet.
  - No CTA until monetization is ready.
- Keep donation link only in README or About screen if desired.

Acceptance criteria:

- No donation CTA appears in the culling/deletion workflow.
- Summary actions are focused on the user’s job.

## Phase 2: Design System Foundation

### 2.1 Create UI Tokens

Goal: Stop scattering colors, spacing, typography, shadows, and radii across inline styles.

Work:

- Add a central design token file or CSS variable layer.
- Define tokens for:
  - Backgrounds
  - Text levels
  - Borders
  - Accent colors
  - Success/warning/danger/info
  - Radii
  - Shadows
  - Motion durations
  - Typography sizes
- Migrate the most repeated values first.

Acceptance criteria:

- Core colors are declared once.
- New screens can use tokens without copying raw rgba values.
- Existing screens visually remain close to current design.

### 2.2 Create Reusable Components

Goal: Make SaaS screens faster and more consistent to build.

Work:

- Create reusable primitives:
  - `Button`
  - `IconButton`
  - `Card`
  - `Badge`
  - `StatCard`
  - `Modal`
  - `ProgressBar`
  - `SegmentedControl`
  - `Field`
  - `EmptyState`
  - `ErrorNotice`
- Replace duplicate local button/card/stat styles gradually.

Acceptance criteria:

- AI prompt, AI review, summary, and SD import modal share primitives where practical.
- Hover, disabled, and focus states are consistent.
- Components support keyboard focus states.

### 2.3 Replace Emoji UI Icons

Goal: Improve professional SaaS polish.

Work:

- Replace emoji icons in product UI with SVG or lucide-style icons.
- Keep actual text symbols only where meaningful, such as keyboard labels.
- Add accessible labels/titles where needed.

Acceptance criteria:

- No emoji is used as a primary UI icon in app screens.
- Empty/error states look professional and consistent.

### 2.4 Add Reduced Motion Support

Goal: Improve accessibility and comfort.

Work:

- Add `prefers-reduced-motion` handling.
- Reduce or disable scale/blur transitions for users who prefer reduced motion.
- Ensure culling remains understandable without motion.

Acceptance criteria:

- App respects OS reduced motion setting.
- Core workflow remains visually clear.

## Phase 3: SaaS Information Architecture

### 3.1 Define App Navigation

Goal: Prepare the app for account, billing, projects, and settings without cluttering culling.

Work:

- Add an app shell for non-culling screens.
- Keep culling full-screen and distraction-free.
- Add navigation targets:
  - Home
  - Projects
  - Import
  - Settings
  - Account/Billing
  - Help/About

Acceptance criteria:

- Culling view remains optimized for keyboard workflow.
- User can reach account/settings without needing to start a session.
- Navigation does not obscure native window controls.

### 3.2 Create Project Model

Goal: Turn one-off sessions into durable project records.

Work:

- Define local `Project` data:
  - `id`
  - `name`
  - `folderPath`
  - `createdAt`
  - `updatedAt`
  - `imageCount`
  - `status`
  - `deletedCount`
  - `keptCount`
  - `aiFlaggedCount`
  - `elapsedMs`
  - `lastOpenedImagePath`
- Define `SessionDecision` data:
  - `projectId`
  - `path`
  - `decision`
  - `source`: `manual` or `ai`
  - `issues`
  - `timestamp`

Acceptance criteria:

- Starting a cull creates or resumes a project.
- Decisions can be saved locally.
- Closing the app does not lose session state.

### 3.3 Add Projects Home

Goal: Give users continuity and a reason to return.

Work:

- Replace pure folder selector welcome with a home screen containing:
  - Recent projects
  - Start from folder
  - Import from SD card
  - Resume unfinished cull
  - Account/plan status
- Keep first-use state simple.

Acceptance criteria:

- Existing folder selection remains one click.
- Recent projects appear after completing or starting sessions.
- Empty state guides user to start a first project.

## Phase 4: Local Persistence

### 4.1 Choose Local Storage Layer

Goal: Store project/session metadata reliably.

Recommended options:

- SQLite for structured project/session records.
- JSON files for a simpler MVP.

Recommendation: start with SQLite if we expect search, history, sync, or analytics. Use JSON only for a short-lived prototype.

Acceptance criteria:

- Storage location is under Electron app user data directory.
- Data survives app restarts.
- Corrupt or unavailable storage fails gracefully.

### 4.2 Persist Preferences

Goal: Make the app feel like a user-owned tool.

Work:

- Save:
  - Language
  - Default import destination
  - AI sensitivity default
  - Whether to show AI prompt automatically
  - Preferred zoom level
  - Keyboard layout hints
  - Theme preference, if added

Acceptance criteria:

- Preferences persist across restarts.
- Settings screen can edit them.

### 4.3 Resume Unfinished Sessions

Goal: Avoid losing work after app close/crash.

Work:

- Save decisions after each keep/delete/undo.
- Save current image index.
- On app launch, show resumable projects.
- Handle missing moved/deleted files gracefully.

Acceptance criteria:

- User can close during a cull and resume.
- Resume shows accurate progress.
- Missing files do not crash the session.

## Phase 5: Account and Authentication

### 5.1 Define Auth Strategy

Goal: Add accounts without blocking local usage.

Recommended model:

- Anonymous/local mode for first run.
- Sign in for paid plan, sync, multi-device activation, and support.
- Device token stored securely.

Implementation options:

- Hosted auth provider such as Clerk/Auth0/Supabase Auth.
- Custom auth only if required later.

Acceptance criteria:

- User can use the app before sign-in.
- Signed-in state persists securely.
- Sign-out does not delete local projects.

### 5.2 Add Account Screen

Goal: Give users a clear place to manage plan and identity.

Work:

- Show:
  - Email/account ID
  - Current plan
  - Usage summary
  - Device activation status
  - Manage billing button
  - Sign out

Acceptance criteria:

- Account screen works in offline, signed-out, and signed-in states.
- Billing controls are hidden or disabled when unavailable.

### 5.3 Device Activation

Goal: Support paid desktop licensing.

Work:

- Generate a device ID.
- Register device against account.
- Enforce plan-specific device limits.
- Allow deactivation from account portal later.

Acceptance criteria:

- A signed-in account can activate the current desktop app.
- App can show activation status offline using cached entitlement.

## Phase 6: Billing and Entitlements

### 6.1 Define Plans

Goal: Decide what users pay for.

Possible plan model:

- Free:
  - Manual culling
  - Limited AI scans per month
  - No session history beyond recent local projects
- Pro:
  - Unlimited/manual high-volume usage
  - Higher AI scan limits
  - Session history
  - Export reports
  - Presets
  - Multiple devices
- Studio:
  - Team seats
  - Shared presets
  - Central billing
  - Priority support

Acceptance criteria:

- Product has a simple plan matrix.
- Each gated feature maps to an entitlement key.

### 6.2 Implement Entitlement Checks

Goal: Keep feature gating centralized.

Work:

- Create entitlement model:
  - `canUseAiScan`
  - `aiScansRemaining`
  - `canUseBatchImport`
  - `canExportReports`
  - `canUseHistory`
  - `maxDevices`
- Add local cached entitlement with expiry.
- Never scatter plan logic directly across components.

Acceptance criteria:

- UI reads entitlement state from one service/hook.
- Offline grace period works.
- Gated actions explain how to unlock.

### 6.3 Add Billing Portal Flow

Goal: Let users subscribe and manage payment.

Work:

- Add backend endpoint to create billing portal/session.
- Open checkout or billing portal in external browser.
- Refresh entitlement after successful checkout.

Acceptance criteria:

- User can upgrade from inside app.
- App recognizes upgraded plan after return/refresh.

## Phase 7: Backend Service

### 7.1 Create API Service

Goal: Provide the SaaS control plane.

Core endpoints:

- `POST /auth/device`
- `GET /me`
- `GET /entitlements`
- `POST /usage/ai-scan`
- `GET /projects`
- `POST /projects`
- `PATCH /projects/:id`
- `POST /billing/checkout`
- `POST /billing/portal`
- `POST /webhooks/stripe`

Acceptance criteria:

- API can identify user and device.
- Entitlements can be fetched securely.
- Stripe webhook updates account plan.

### 7.2 Add Minimal Cloud Data Model

Goal: Store only metadata needed for SaaS behavior.

Tables:

- `users`
- `accounts`
- `subscriptions`
- `devices`
- `entitlements`
- `usage_events`
- `projects`
- `project_summaries`

Do not upload photo files by default.

Acceptance criteria:

- Project metadata can sync without image uploads.
- Usage events can enforce limits.
- Subscription changes update entitlements.

### 7.3 Sync Local Project Metadata

Goal: Let users see history across devices without compromising privacy.

Work:

- Sync project names, counts, timestamps, scan settings, and summary stats.
- Do not sync local file paths across devices unless clearly marked as local-only.
- Mark cloud-synced records with device origin.

Acceptance criteria:

- Signed-in user can see project history metadata.
- App handles offline queue and later sync.
- No photo binaries are uploaded.

## Phase 8: SaaS UX Surfaces

### 8.1 First-Run Onboarding

Goal: Explain value without blocking fast start.

Work:

- Add a short first-run flow:
  - Local privacy promise
  - Choose language
  - Choose default AI sensitivity
  - Optional sign in
  - Start first project
- Allow skip.

Acceptance criteria:

- New user can start culling within one minute.
- Sign-in is optional unless accessing paid features.

### 8.2 Settings Screen

Goal: Make behavior configurable.

Sections:

- General
- Import
- AI Scan
- Keyboard
- Privacy
- Account
- About

Acceptance criteria:

- AI prompt behavior and sensitivity are configurable.
- Import destination can be changed.
- Privacy/offline behavior is clearly explained.

### 8.3 Upgrade and Limit States

Goal: Make monetization feel professional.

Work:

- Add non-disruptive upgrade prompts.
- Show usage limits before hard failure.
- Add clear blocked states for paid features.

Acceptance criteria:

- Free users understand what is limited.
- Upgrade path is one click from gated features.
- Main culling workflow is not interrupted unexpectedly.

### 8.4 Session Report Export

Goal: Add professional value and a useful paid feature.

Work:

- Export a session summary:
  - Project name
  - Date/time
  - Total images
  - Kept/deleted counts
  - AI issue counts
  - Time spent/saved estimate
  - Failed deletion list, if any
- Support PDF or CSV later.

Acceptance criteria:

- Summary report can be generated after a cull.
- Report does not include private images unless user explicitly chooses thumbnails.

## Phase 9: Trust, Privacy, and Compliance

### 9.1 Privacy Language

Goal: Make local-first behavior explicit.

Work:

- Add privacy screen/section explaining:
  - Photos stay local by default.
  - What metadata syncs.
  - What model downloads occur.
  - What usage events are sent.
- Link from AI prompt and settings.

Acceptance criteria:

- User can understand what leaves their machine.
- AI model download is disclosed.

### 9.2 Audit Trail for Destructive Actions

Goal: Make deletion safer.

Work:

- Save deletion attempts with:
  - File path
  - Timestamp
  - Result
  - Source: manual/AI
  - Related RAW pair, if moved
- Add recent deletion history in project summary.

Acceptance criteria:

- App can show what was moved to Trash.
- Partial failures are retained in history.

### 9.3 Signing and Notarization

Goal: Reduce installation friction.

Work:

- Add macOS Developer ID signing.
- Add macOS notarization.
- Add Windows code signing.
- Update README install instructions after signing works.

Acceptance criteria:

- macOS install no longer requires right-click Gatekeeper bypass.
- Windows installer has publisher trust.

## Phase 10: Reliability and QA

### 10.1 Expand Test Coverage

Goal: Protect critical workflow behavior.

Priority tests:

- AI sensitivity selection wiring.
- i18n coverage for major screens.
- Delete partial failure UI.
- Project persistence.
- Resume session.
- Entitlement gating.
- Import folder naming and collision behavior.

Acceptance criteria:

- Critical logic has unit tests.
- App workflow has at least smoke coverage.

### 10.2 Add App-Level Error Handling

Goal: Avoid silent failures.

Work:

- Add renderer error boundary.
- Add global IPC error handling conventions.
- Add user-visible error notices.
- Add logs suitable for support.

Acceptance criteria:

- Failed API/storage/import/delete operations surface useful messages.
- Support logs do not expose unnecessary private photo data.

### 10.3 Performance Guardrails

Goal: Keep the original speed promise.

Work:

- Measure:
  - Folder load time
  - First image display time
  - AI scan throughput
  - Memory during large folders
  - RAW conversion latency
- Add lightweight performance logging in dev.

Acceptance criteria:

- SaaS/account features do not block local image loading.
- Large folders remain responsive.

## Phase 11: Marketing and Conversion Readiness

### 11.1 Fix Public Metadata

Goal: Remove trust leaks before paid launch.

Work:

- Align README release URL with `electron-builder` publish repo.
- Update screenshots.
- Add pricing/support links when available.
- Remove obsolete claims.

Acceptance criteria:

- README points to the correct release location.
- Install instructions match signed app behavior.

### 11.2 Create Landing Page Requirements

Goal: Prepare a web presence without overbuilding.

Sections:

- Hero: QuickD name and direct value proposition.
- Demo video or GIF of culling flow.
- AI quality scan explanation.
- Privacy/local-first section.
- Pricing.
- Download.
- FAQ.

Acceptance criteria:

- Landing page explains why photographers should trust it.
- Download and pricing are clear above the fold or one click away.

### 11.3 Add In-App Feedback Path

Goal: Improve support and retention.

Work:

- Add feedback/support link.
- Include app version, OS, entitlement state, and logs opt-in.
- Avoid attaching file paths or image data unless user explicitly approves.

Acceptance criteria:

- User can report issues from inside the app.
- Support payload respects privacy.

## Recommended Implementation Order

Use this order if we want steady progress without overbuilding:

1. Phase 1.1: AI sensitivity wiring.
2. Phase 1.2: Full localization of current flow.
3. Phase 1.3: Delete partial failure handling.
4. Phase 1.4: Replace donation CTA.
5. Phase 2.1 and 2.2: Design tokens and primitives.
6. Phase 4.1 to 4.3: Local persistence and resumable projects.
7. Phase 3.1 to 3.3: App shell and Projects home.
8. Phase 8.2: Settings screen.
9. Phase 5.1 to 5.3: Auth and device activation.
10. Phase 6.1 to 6.3: Billing and entitlements.
11. Phase 7.1 to 7.3: Backend and metadata sync.
12. Phase 8.1, 8.3, 8.4: Onboarding, upgrade states, reports.
13. Phase 9 and 10: Trust, signing, QA, reliability.
14. Phase 11: Marketing/conversion readiness.

## First Vibe-Coding Tickets

These are small enough to implement one by one.

### Ticket A: Restore AI Sensitivity

- Add local state for selected sensitivity in `App.tsx`.
- Add sensitivity segmented control to `AiPromptModal`.
- Use existing i18n labels.
- Pass selected value into `scan(session.images, selectedSensitivity)`.
- Add/adjust tests if possible.

### Ticket B: Localize AI Review

- Add AI review strings to `Strings` in `i18n.tsx`.
- Replace hard-coded text in `AiReviewScreen`.
- Add Chinese translations.
- Verify both languages visually.

### Ticket C: Delete Result Handling

- Change `onConfirmDelete` contract to return delete results.
- Update `SummaryScreen` to show complete/partial/failed states.
- Keep failed file details visible.

### Ticket D: Remove Donation CTA From Workflow

- Remove BMC button from summary.
- Optionally add an `About` screen later with credits/support links.

### Ticket E: Create UI Tokens

- Add CSS variables to `index.css`.
- Migrate repeated background/text/border colors.
- Keep visual output close to current app.

## Decision Log To Fill Later

Use this section to record product decisions before implementation gets too large.

- SaaS backend provider:
- Auth provider:
- Billing provider:
- Local storage choice:
- Free plan limits:
- Pro plan price:
- Whether photo upload will ever be supported:
- Offline entitlement grace period:
- Device activation limit:
- Supported languages at launch:
