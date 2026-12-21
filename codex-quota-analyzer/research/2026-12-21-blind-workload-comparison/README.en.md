# A Blind Comparison of Codex Engineering Workloads

## Purpose

Compare the implementation responsibilities and actual model consumption of two real engineering tasks, and examine whether their relative workloads can explain the difference in consumption. The following contracts are de-identified restatements, not verbatim originals. For the assessment, assume the same model, reasoning effort, metering and context conditions. Actual conditions may not have been identical. Read both cases and answer the questions before expanding the results. If asking an AI to assess them, copy only the contracts and questions.

> **Blind-assessment instructions:** If the AI has already read the entire README (including the collapsed results section), or has otherwise seen the observed figures, that round does not count as a blind assessment. Open a new temporary chat, paste only the two engineering contracts and the blind-assessment questions, and repeat the assessment. Reveal the results only after the answer is complete.

## Task A

### Objectives and constraints

Establish trusted integrity baselines for Archive/Result collections and individual records, carrying established validity guarantees into routine historical reads and exports without repeating full business validation. Existing formal acceptance requirements, data formats and frozen specifications remain unchanged.

### Core design and implementation

- Preserve full database validation on opening. During the same record-by-record scan, establish transient, generation-bound SHA-256 baselines for both collections and individual records. Use standard incremental hashing, stable ordering and unambiguous framing, covering row identity, ownership, complete payloads and existing digests. Distinguish canonical business digests from raw storage checksums without changing formats.
- For infrequent additions, reuse the existing lease, generation, command gate and SQLite transaction. Verify the old collection, fully validate new records, and ensure that the new baseline reflects the actual, expected valid data. Adopt it only after a successful commit and while the generation remains valid. Recomputing the entire collection is permitted. Rollback, unknown outcomes and loss of authority must preserve truthful receipts and baseline validity; existing corruption must not be incorporated into the trusted baseline. Preserve original bytes for duplicates, identity-conflict handling, and atomicity between archiving and Active removal.
- For history lists, recompute the collection baseline and extract summaries within the same protected read state, without constructing all business objects or repeating full validation. Fail explicitly on anomalies rather than silently dropping records. Retain the full Reader; do not add diagnostic UI or automatic baseline resets.
- For individual details and formal usage, verify actual bytes against the trusted per-record baseline, then decode them into valid values without mutable aliases. Reuse the same value and digest for projections and exports while held. Preserve session, generation, context and publication eligibility; release when finished and invalidate on database closure or a Restore generation change. Non-UI callers must also be safe. Inspect callers before choosing the minimal types and lifetimes.
- Preserve full database validation, creation, opening, migration, Backup, Restore, external Readers, validity checks for new archives, other existing business responsibilities and formal I/O. Do not introduce schema migrations, persistent checksums, VFS extensions, Merkle trees, ledgers, additional authority retention or background monitoring.
- The single business database handle belonging to the formal Session owns and maintains the baseline. Independent handles retain the full Reader and existing transaction and race-condition contracts, without participating in baseline management. Do not add a global registry, cross-handle synchronization, locks or automatic incorporation of unfamiliar records. Stop and report if formal writes genuinely require another handle or cannot be wired simply under existing guarantees. No test-only production switches.
- Distinguish test objectives from fixture preparation. Tests concerned only with product history or exports may prepare data before the Session opens or use the formal addition path, while retaining their assertions. Preserve the purposes of independent-handle readback, dual-handle duplicate/conflict tests, races, maintenance Busy behavior, cross-process crash/reopen and fault injection. If a test verifies a formal product guarantee for same-generation external writes, report it rather than eliminating the case through fixture changes. Add counterexamples involving externally inserted valid sealed rows, modifications/deletions and recomputed database digests. Differences must be rejected rather than incorporated; valid data prepared before opening must remain usable. Document all test adjustments, objectives, reasons, assertions and roster deltas.

### Work slices

A1: Read existing designs and specifications. Inspect all formal Archive/Result callers, including legacy paths and probes, as well as schema, readiness, restore, backup, duplicate and commit paths, handle lifetimes and tests. Resolve ownership, framing, atomic adoption, and verification and consumption of the same bytes. Complete Core design, implementation and focused verification; stop on substantive responsibility conflicts. Record the diff, callers, evidence, candidate design delta and remaining scope, then stop for handoff.

A2: Wire Windows and Android history lists, details, Contribution/Result exports and value retention/release. Perform platform-focused verification, measurements and native validation.

Formal acceptance is a separate stage; the first handoff does not constitute acceptance of the entire slice.

### Verification

Cover normal empty and multi-record collections, valid additions, duplicate/conflict, rollback/commit outcomes, generation/reopen, changes to payloads, row identity, ownership and digests, and missing or extra rows. Detect differences even when stored database digests have been recomputed. Distinguish private/business data and raw/canonical responsibilities. Verify and consume the same data without mutable aliases. Do not incorporate previously corrupted collections. Do not weaken readiness or rejection of externally rehashed invalid data. Preserve concurrency and process verification. Require fixed source, test identities, locked full regression, platform builds and native evidence. Delegate deterministic long-running tests to the existing runner. At appropriate stages, compare old and new path latency, read volume and allocations without arbitrary performance gates. No authorization to push, merge, release or modify frozen specifications or formal designs.

## Task B

### Objectives and constraints

The existing shared scoped Readers and precise Writers from stages A–D have already passed acceptance. Wire them into routine Windows and Android workflows. The high-frequency data and screen model, scoped reads/writes and integration design have already been resolved. Proceed directly with integration; do not reopen architectural research or introduce new product semantics.

### Implementation

- On entering a cabinet, use the existing Active/Config location Reader and snapshot to obtain its ordering, referenced Metadata, quantities, Pending entries and markers. Overview screens read only necessary store-level summaries. Preserve full Readers for chooser/Config searches that genuinely require the entire Pool. Do not present a partial snapshot as complete state.
- Ordinary unmodified card navigation within a valid workspace performs zero SQL. On a confirmed successful ordinary Quantity/Pending edit, update the currently held confirmed data directly and advance to the next card, without full pre/post reads or requiring the Writer to return the same value. Preserve NULL/0 semantics, original positioning, correct return to a card and non-NULL progress (zero counts; Pending does not). Do not reconstruct cards already left or fabricate counters or timestamps.
- Entering an unchanged value from an external source remains a human operation. When marker effects are uncertain or an entire cabinet undergoes a marker transition, use the formal Writer and reproject the cabinet and necessary summaries; the UI must not reimplement marker rules. For Pending additions/removals, card insertion, Config aliases/renaming/reordering and infrequent structural changes, prefer rereading the affected cabinet and summaries over elaborate per-record diffs. Preserve full preview/confirmation, archiving and Sync responsibilities. Returning, re-entering or explicitly refreshing naturally reads current Metadata; do not introduce global proactive refresh.
- Preserve context/owner, stale-draft, busy, retirement/leaving a store/recreation/Restore, known-commit/unknown-outcome/readback-failure and no-automatic-resubmission guarantees. Distinguish ordinary local navigation from business responsibilities such as leaving a cabinet, switching stores or completing work. Holding data does not imply additional freshness guarantees. Android cross-cabinet Pending presentation order must not discard other cabinets. Windows retains stable IDs, summaries and navigation gates. Integrate each platform naturally rather than forcing a shared ViewModel.
- Do not redo stages A–D or add caches, registries, tracking, generic receipts, database validation mechanisms, schemas or locks. Add only the minimal scoped data shape if existing interfaces cannot meet actual needs. Subsequent platform features, UI redesign and deeper optimization are out of scope.

### Preliminary exploration already completed

Windows Active card loading, reading, acceptance and movement methods still use full-workspace reads and reprojection. Other Active callers and post-Config execution also perform full readbacks. Android card acceptance already has a partial fast path for unchanged values, but reads before and after modifications still cover the entire store. Config save/load and Active overview also require integration. Existing SQLite location snapshots, shared Active/Config commands and Android wrappers are already available. The original contract identifies specific files and methods (de-identified here). Inspect only actual callers, legitimate full-read requirements and necessary summaries; do not inventory the entire project again.

### Verification and handoff

Windows and Android work may be completed separately and combined for one formal regression run. If the scope becomes too large, preserve a safe completed boundary and report. Focused verification must demonstrate no reads during ordinary navigation, one Writer invocation and no full read on ordinary success, scoped reads on cabinet entry, return to the original card, NULL/0/progress, unchanged external values and whole-cabinet transitions, Pending/card insertion/reordering/aliases, full-Pool chooser, Metadata on return, exceptions/uncommitted/unknown/known-commit failures, loss of authority/page recreation and existing complete business paths. Use existing test seams, caller observation or SQLite traces without adding production hooks. Test read timing may be adjusted without weakening responsibilities.

Require fixed source, locked Release builds, Core ordinary/dedicated tests, independent sanity checks, exact Hosting test identities, artifacts and dedicated isolation. Preserve initial failures. Delegate native validation on both platforms to an independent agent: use representative fixtures to verify cabinet entry, navigation, quantity changes, returning to the original card, 0/NULL, whole-cabinet external markers, Pending, Config, re-entry, completion/archiving and database audit. Supplement with affected page-exit/root/attachment/store-switch cases. Use automated tests for fault timing; do not claim validation on untested physical devices.

### Performance confirmation

Reuse existing runners and fixtures with isolated synthetic databases and fixed valid business workloads: vary Archive/Result history volume; vary unrelated cabinets/stores and unreferenced Pool size; observe ordinary navigation, saving, cabinet entry/return and necessary infrequent flows. Record data sizes, operation counts, fixed source/build, correct business outcomes, raw elapsed measurements and summaries. Reuse historical measurements only when inexpensive. Separate opening/Backup from routine operations. Support conclusions with actual read invocations and scope; do not present a microbenchmark as UI latency, impose arbitrary timing gates or automatically optimize. Delegate repeated measurements to scripts and native operations to the agent; Codex must not wait alongside them.

Implementation and self-review → focused verification → fixed source/roster → checkpoint → formal acceptance and native handoff; stop at ACCEPTED. Formal closeout separately updates documentation and performs a fast-forward push under existing policy. No authorization for release or subsequent engineering work.

## Blind assessment questions

Assuming identical execution conditions and setting A=100, estimate B's architectural reasoning, exploration cost, model request count, cumulative input, reasoning tokens and overall quota consumption. Provide ranges and reasons, and identify factors that cannot be determined from the contracts. Compare implementation and focused verification, excluding formal closeout/push and separate preliminary research from the estimate.

<details>
<summary>Reveal observed results (answer the questions first)</summary>

### Actual environment and comparison boundaries

- **Execution environment:** Codex in the Windows ChatGPT desktop app, using a local workspace, the same engineering repository and the same existing Codex conversation. Both implementation tasks used GPT-6.2 Sol / High.
- **Observation dates:** A took place on 2026-12-13 and B on 2026-12-21 (UTC+8), before and after the anomalous quota-consumption behavior observed in the local logs, respectively. This is an observational time split, not a confirmed official metering-change date.
- **Comparison scope:** Two implementation-and-verification-handoff turns per task, including focused-verification preparation and handoff work actually performed by Codex. Separate preliminary design turns, later formal closeout and pushes are excluded. Long deterministic tests were handed off to an existing local runner, and native validation to another agent; their entire elapsed time is not counted as Codex model work.
- **Data sources and measurement:** Local Codex JSONL usage snapshots and actual Git changes. Here, pp means percentage points of the five-hour quota. The table follows the remaining-quota display: a drop from 100% to 85% is −15pp (the local used_percent instead rises from 0% to 15%). We sum each turn's last-minus-first remaining-quota change, not estimated API prices. Consumption ratios and increases below use the absolute magnitude of the deductions. Warm segments are limited to the same quota window, exactly one model request between adjacent snapshots, both the preceding and intervening requests with at least 95% cached input and no more than 20,000 uncached input tokens, and no intervening context compaction. Excluded segments can include cold reads, compaction and adjacent requests; they do not establish causal costs.
- **Control limitations:** The same model, reasoning setting and conversation do not guarantee identical context, caching or metering conditions. Shared account usage, snapshot reporting delays and rounding to percentage points can also affect observations.

The Git and local-log figures below were checked and compiled by the user's AI assistant; they are neither official metering documentation nor an independent third-party replication. Original engineering materials, personally identifying information and full conversation logs are not published with this report.

| Metric | A (2026-12-13) | B (2026-12-21) |
|---|---:|---:|
| Changed files | 47 | 35 |
| Lines added/deleted | 1,031 | 1,120 |
| Model requests | 111 | 114 |
| Input tokens (approx.) | 24.30M | 25.83M |
| Reasoning tokens | 11,113 | 25,995 |
| Sum of within-turn remaining-quota changes | −43pp | −62pp |
| Warm-segment remaining-quota change | −39pp | −46pp |
| Warm-segment input (approx.) | 21.88M | 23.89M |
| Warm-segment remaining-quota change (pp per million input tokens) | −1.78 | −1.93 |

B/A ratios: requests 1.027, input 1.063, reasoning 2.339, quota consumption 1.442. After excluding segments involving large cold reads, compaction and adjacent requests, warm-segment quota consumption increased by approximately 18%, input by 9%, and pp per million input tokens by 8%. Of the 19pp difference, 12pp falls within the excluded segments and 7pp within warm segments. Excluded-segment consumption is not equivalent to the causal cost of compaction itself.

Prior subjective estimates: the assistant initially predicted B/A=65% from an engineering comparison table, then 60% (45–75%) after reading the issue descriptions, with reasoning tokens estimated at 30–50%. The actual comparison data had not yet been revealed, but the assistant knew the research background and B's issue description contained a closeout summary. This was therefore not a strictly independent blind test.

### Interpretation and limitations

A single observational comparison of different tasks cannot establish causation from the quota changes or determine the official metering formula. Changed lines and files are not equivalent to engineering difficulty. Request and input differences are modest; reasoning consumption and segments adjacent to cold reads/compaction warrant investigation. Warm-segment metering differences may still be affected by token composition, reporting delays and shared-quota interference. Actual turn boundaries, model/effort, cold-read exclusion rules, Git scope and original logs must be checked to establish whether the comparison uses consistent measurement boundaries. No statistical significance conclusion is claimed.

</details>
