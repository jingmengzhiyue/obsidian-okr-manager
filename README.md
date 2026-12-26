<div align="center">

# Vault OKR Manager

A local-first Obsidian plugin for planning weighted OKRs, monitoring execution health, recording check-ins, and running structured period reviews in Markdown.

![Obsidian](https://img.shields.io/badge/Obsidian-%3E%3D1.7.2-blueviolet)
![Version](https://img.shields.io/badge/version-1.6.1-blue)
![License](https://img.shields.io/badge/license-MIT-green)

[中文文档](./README.zh-CN.md) · [Release notes](./docs/releases/1.6.1.md) · [Features](#features) · [Quick start](#quick-start) · [Health model](#progress-and-health-model) · [Review workflows](#structured-review-workflows) · [Storage](#markdown-storage-model)

</div>

---

![Vault OKR Manager dashboard](assets/OKR.gif)

## Overview

Vault OKR Manager keeps the complete OKR operating cycle inside an Obsidian vault: define objectives, weight key results, record progress, identify execution risk, conduct recurring reviews, close a period, and selectively roll unfinished work forward.

All durable data is stored as readable Markdown and YAML. The plugin uses no external database, cloud service, telemetry, or account, so the vault remains portable and suitable for Obsidian Sync, file backups, and Git-based workflows.

Version 1.4.0 replaces equal-only KR aggregation with relative weights, introduces a schedule-aware health assessment that is intentionally separate from completion progress, and adds weekly review, mid-cycle review, and cycle retrospective workflows. Version 1.5.0 adds optional KR drafts when creating an Objective and safer form interactions. Version 1.6.0 makes period templates and first-time setup easier to reach from the dashboard.

## Features

| Area | Capability |
| --- | --- |
| Planning | Weekly, monthly, quarterly, and yearly periods; one Markdown file per Objective |
| Measurement | Numeric, percentage, score, and Boolean KRs; positive relative KR weights |
| Progress | Automatic KR calculation and weighted Objective aggregation |
| Health | On track, at risk, and off track assessments based on schedule, confidence, blockers, hold state, and overdue state |
| Check-ins | Multiple dated progress records, notes, deltas, and active blocker tracking |
| Reviews | Repeatable weekly reviews, one mid-cycle review, and one retrospective per period |
| Evidence | Immutable progress and health snapshot captured when each review is created |
| Lifecycle | Close, reopen, archive, read-only enforcement, and selective rollover |
| Reuse | Save a period's Objectives and KRs as a Markdown template, then [apply it to an empty period](#6-reuse-a-period-as-a-template) |
| Interface | Dashboard, Objective detail tables, drag-and-drop KR ordering, overdue reminders, and due-date postponement |
| Language | English and Simplified Chinese interface, following the Obsidian app language |
| Privacy | Local-only Markdown storage with no network dependency or telemetry |

## Requirements

| Item | Requirement |
| --- | --- |
| Obsidian | `1.7.2` or later |
| Platform | Windows, macOS, Linux, iOS, Android |
| Plugin ID | `vault-okr-manager` |
| Desktop-only | No |

## Installation

### Community plugins

If the plugin is available in Obsidian's community directory:

1. Open **Settings → Community plugins**.
2. Select **Browse** and search for `Vault OKR Manager`.
3. Install and enable the plugin.

### Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/jingmengzhiyue/obsidian-okr-manager/releases/latest).
2. Create `.obsidian/plugins/vault-okr-manager/` inside the vault.
3. Copy the three files into that directory.
4. Reload Obsidian and enable **Vault OKR Manager** under **Community plugins**.

```text
YourVault/
└── .obsidian/
    └── plugins/
        └── vault-okr-manager/
            ├── main.js
            ├── manifest.json
            └── styles.css
```

## Quick start

### 1. Configure the plugin

Open **Settings → Vault OKR Manager**.

| Setting | Default | Purpose |
| --- | --- | --- |
| Objective directory | `OKR` | Root folder for periods, objectives, templates, and reviews |
| Default period type | `quarter` | Initial period type in the new Objective form |
| Auto-calculate progress | Enabled | Derive KR progress from current and target values |
| Open dashboard on startup | Disabled | Open the dashboard after the workspace is ready |

### 2. Create an Objective and weighted KRs

1. Run **Vault OKR Manager: New objective** from the command palette.
2. Choose a period and provide the title and deadline. Owner is an optional text note in both Objective and KR forms.
3. Save the Objective alone, or use **Add key result** to add one or more draft cards before saving. Drafts save together in the same Markdown file; cancelling discards them. You can still run **New key result** or add a KR from the Objective card later.
4. Set a positive relative weight, including small values such as `0.05`. A value of `1` is the default.

Periods use these formats:

| Type | Format | Example |
| --- | --- | --- |
| Week | `YYYY-Www` | `2026-W20` |
| Month | `YYYY-MM` | `2026-05` |
| Quarter | `YYYY-Qn` | `2026-Q2` |
| Year | `YYYY` | `2026` |

Weights are relative, so `2, 1, 1` means 50%, 25%, and 25%. They do not need to total 100.

Creating from the dashboard starts with its selected period. A deadline follows the period until you edit it, including clearing it; **Restore period default date** resumes automatic defaults. KR owner and deadline inherit from the parent until you edit those fields. No KR is required, and deadlines may lie outside the period.

**Postpone** defaults to today for an overdue Objective, or the day after its existing deadline when it is due today or later. The shortcuts use today, today + 7 days, or today + 30 days. Any valid date later than the original deadline is allowed; a still-overdue date shows a non-blocking hint. Only the Objective deadline changes—its period and KR deadlines are preserved.

Use the explicit save/create button to submit; Enter in ordinary fields does not save. In **Edit Objective**, editing or deleting a KR saves immediately. Cancelling the parent window only discards unsaved Objective fields.

### 3. Record progress

Run **Record progress** or use a KR action. A check-in records the date, progress, current value when applicable, note, blocker, delta, and timestamp. The blocker entered on the latest check-in becomes the KR's active blocker signal; a later check-in with an empty blocker clears it.

### 4. Monitor progress and health

Open the dashboard from the ribbon or run **Open dashboard**. Objective cards and KR rows show completion, weights, normalized weight shares, confidence, and health. Hover a health badge to see the active risk reasons.

### 5. Run reviews and close the period

Run **Period reviews** or choose **Period reviews** from the period menu. Create weekly reviews during execution, a mid-cycle review when priorities need formal adjustment, and a retrospective before closing. Closing without a retrospective remains possible, but requires explicit confirmation.

### 6. Reuse a period as a template

**Save a template**

1. Open the dashboard and select the period you want to reuse.
2. Open the **⋯** (Period actions) menu and choose **Save as template**. The option appears when the period has at least one Objective and is not archived.
3. Enter a unique name, choose the Objectives and KRs to include, and save.

**Apply a template**

1. Open **⋯ → Period templates**. If the selected period is open and empty, or the dashboard shows no periods yet, you can use **Create from template** on the dashboard instead.
2. Check the target period next to the template. The menu suggests the current calendar period; **Create from template** suggests the period you are viewing when its type matches the template.
3. Choose **Apply template**. All Objectives and KRs in the template are created together.

The target period must be open, contain no Objectives, and have the same type as the template, such as quarter to quarter. It does not need to exist yet: to start a new period, type it as the target in **Period templates**.

| Copied from the template | Reset when applied |
| --- | --- |
| Objective and KR titles, descriptions, and owners | Status becomes active |
| KR units, targets, weights, confidence, and order | Current values and progress become `0` |
| | Created date becomes today; deadlines become the end of the target period |
| | Check-ins and blockers start empty |

Templates cannot currently be selected inside the **New objective** form or applied to a period that already has Objectives. To carry over unfinished work with its current progress, use rollover when closing a period instead.

## Progress and health model

Progress and health answer different questions:

- **Progress**: How much of the measurable result is complete?
- **Health**: Given time, confidence, blockers, and status, how likely is execution to remain on track?

### Weighted Objective progress

Cancelled KRs are excluded. For all other KRs:

```text
Objective progress = Σ(KR progress × KR weight) / Σ(KR weight)
```

The result is rounded and clamped to 0–100. Existing files without `weight` are treated as weight `1`, preserving the earlier equal-average behavior until weights are changed.

### KR health score

Expected progress advances linearly from `created` to `due` and is clamped to 0–100. An active KR begins at 100 and receives these deductions:

| Signal | Effect |
| --- | ---: |
| Behind schedule | `expected progress − actual progress` when positive |
| Medium confidence | −5 |
| Low confidence | −15 |
| Active blocker from latest check-in | −20 |
| On hold | −25 and maximum score 79 |
| Overdue and incomplete | Maximum score 59 |

Completed KRs score 100. Cancelled KRs are not applicable. Scores map to:

| Score | Status |
| ---: | --- |
| 80–100 | On track |
| 60–79 | At risk |
| 0–59 | Off track |

Objective health is the weighted aggregation of eligible KR health scores, with Objective-level on-hold and overdue caps applied afterward. A completed Objective scores 100; a cancelled Objective, or one without eligible KRs, is not applicable. Health is a transparent operating signal, not a forecast or a substitute for review judgment.

## Structured review workflows

### Weekly review

Repeatable by date. The form includes summary, wins, blockers, and next steps. Summary and next steps are required.

### Mid-cycle review

One per period. The form includes summary, achievements, risks, adjustments, and decisions. Summary and decisions are required.

### Cycle retrospective

One per period. The form includes summary, outcomes, what worked, what did not work, lessons learned, and follow-up actions. Summary, lessons, and follow-up actions are required.

When a review is created, the plugin captures an immutable snapshot containing every Objective and KR's status, progress, weight, normalized share, health score, expected progress, and risk reasons. Editing the review changes only its narrative sections. It never changes Objectives, KRs, check-ins, or the captured snapshot.

Closed and archived periods are read-only: reviews can be opened but not created, edited, or deleted. Reopening a closed period restores write access.

## Period lifecycle

```text
Open → Closed → Archived
  ↑       ↓          ↓
  └── Reopen     Unarchive → Closed
```

- **Open** periods accept Objective, KR, check-in, and review writes, and can receive an applied template or rolled-over work.
- **Closed** periods are read-only and can be reopened or archived. They can still be saved as a template, which does not change the period.
- **Archived** periods remain discoverable when **Show archived** is enabled and can be unarchived back to Closed.
- Closing can selectively roll unfinished Objectives and KRs into another open period of the same type. The next period is suggested by default.
- Rollover retains KR weights and current progress, sets status to active, resets the created date to today and deadlines to the end of the target period, clears check-in history and active blocker state, and records the source Objective.

## Markdown storage model

With the default root directory, the vault uses this structure:

```text
OKR/
├── 2026-Q3/
│   ├── _period.md
│   ├── O1.md
│   └── Reviews/
│       ├── weekly-2026-08-07.md
│       ├── weekly-2026-08-14.md
│       ├── mid-cycle.md
│       └── retrospective.md
└── Templates/
    └── Product-quarter.md
```

Each Objective file contains Objective metadata and its KR array in YAML frontmatter. KR entries include `weight` and `has-blocker`. Human-readable check-ins remain in a managed Markdown section in the same file.

Review files contain:

- typed review metadata and timestamps in frontmatter;
- a serialized immutable snapshot in frontmatter;
- a readable snapshot table in a managed Markdown block;
- structured narrative sections between stable markers;
- any custom Markdown outside managed blocks, which is preserved when the plugin updates the review.

Do not remove managed markers unless you intend to repair the file manually. Ordinary text outside those markers remains yours.

## Commands

| Command | Purpose |
| --- | --- |
| New objective | Create an Objective in a selected period |
| New key result | Add a weighted KR to an Objective |
| Record progress | Append a check-in and update current progress/blocker state |
| Open dashboard | Open or reveal the OKR dashboard |
| Period reviews | Browse, create, edit, open, or delete period reviews |
| Migrate legacy progress records | Move legacy frontmatter check-ins into readable Markdown sections for open periods |

Additional lifecycle, template, review, edit, delete, reorder, and postpone actions are available from the dashboard and Objective detail view.

## Compatibility and upgrades

- Version 1.4.0 reads 1.3.x Objective files without migration. Missing KR weights default to `1`; active blocker state is derived from the latest check-in when the field is absent.
- Period templates created with schema version 1 remain readable and receive default KR weight `1`.
- The existing legacy check-in migration command remains available and skips closed or archived periods.
- Before downgrading below 1.4.0, back up or commit the vault. Older plugin versions ignore review files and may discard `weight` or `has-blocker` when rewriting an Objective.

## FAQ

### Do weights need to add up to 100?

No. They are relative positive values. The plugin normalizes them for display and calculation.

### Why can progress be high while health is low?

Progress reports completion only. Health also considers how far through the schedule the KR should be, confidence, the latest blocker, hold state, and overdue state.

### Can I edit review Markdown directly?

Yes. Keep the managed markers intact. Text inside structured section markers can be read back into the editor, and custom text outside managed blocks is preserved.

### Does a review change my OKRs?

No. Review creation captures evidence; review editing only changes narrative content.

### Can I close a period without a retrospective?

Yes, after a dedicated warning and explicit confirmation. This makes exceptions possible without making silent omission the default.

### Why can't I apply a template?

The target period must be open, have no Objectives, and match the template's period type. See [Reuse a period as a template](#6-reuse-a-period-as-a-template).

## Development

```bash
npm install
npm run dev
npm test
npm run lint
npm run build
```

The production release bundle consists of `main.js`, `manifest.json`, and `styles.css`. Node.js 20 or later is required for development.

## Privacy and license

Vault OKR Manager does not send vault content to external services and does not include telemetry. Review your own Obsidian Sync, backup, or Git configuration separately because those tools may copy vault files.

Released under the [MIT License](./LICENSE).
