# Did Codex start consuming two to three times more quota?

Study date: **2026-12-21 (UTC+08)**. [繁體中文](2026-12-21-quota-study.md)

## Why we investigated

During ordinary software engineering, the user perceived that comparable Codex tasks had started consuming 2–3 times as much of their rolling quota after a December usage-limit change/reset. Rather than assume either a pricing change or a mistaken impression, we examined historical numerical metadata from the Windows ChatGPT desktop application's Codex sessions. No extra model requests were generated for the comparison.

## What we found

There was **no broad 2–3× increase in the observed comparable categories**, although particular tasks were more expensive and the user's experience had real basis. This is observational evidence from one account, not proof that the platform changed or did not change its charging policy.

- Same long-running session, model GPT-6.2 Sol, High reasoning: eligible comparison blocks had **1.725 vs 2.135 percentage points (pp) of 5-hour quota per million input tokens** (approximately +24%). Including low/zero-delta positive-token blocks changed the comparison to 1.715 vs 2.052 pp (+20%).
- Cache hit rate was effectively unchanged: **99.162% vs 99.140%**. The token mix changed: reasoning per million input tokens was about 461 vs 911, and output per million input tokens about 1,972 vs 2,510. Quota-per-input is a normalization, not a billing weight.
- Matching four token components within a factor of two, using nearest log-ratio distance, produced 12 matches. Their median ratio of quota-per-input was 1.072, with range 0.518–2.511. A baseline may be reused and these are not independent pairs or a significance test.
- Some newer engineering turns had fewer model requests but larger requests and more reasoning. Local automatic review requests were present during all the newer full implementation/closeout turns in these selected groups. We cannot infer how review requests were charged, or attribute any particular quota change to them.

## Aggregate interval comparison

The sample covered 40 session files, approximately 166 MB; 5,545 token snapshots, 5,529 request-usage records and 1,046 turn events. There were 5,518 adjacent intervals: 4,735 positive-token eligible intervals, 28 duplicates, seven zero-token quota-change intervals, plus excluded intervals. Contiguous eligible intervals yielded 186 blocks at the ≥3pp threshold and 223 below it. The periods were selected from account observations: before 12/18, uncertain transition on 12/18, interim 12/19, and post-reset from 12/20. The exact service change time is unknown.

| Period (UTC+08) | Blocks | Cached input | Uncached input | Nonreason output | Reasoning | 5h pp | Weekly pp | 5h pp/M input |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before Dec 18 | 51 | 441,954,035 | 3,734,855 | 673,314 | 205,379 | 769 | 119 | 1.7254 |
| Dec 18, uncertain | 7 | 28,579,392 | 417,202 | 43,617 | 21,895 | 70 | 12 | 2.4141 |
| Dec 19, interim | 1 | 7,561,164 | 62,699 | 11,955 | 8,800 | 14 | 2 | 1.8363 |
| Dec 20 onward | 14 | 78,490,122 | 680,672 | 126,609 | 72,133 | 169 | 28 | 2.1346 |

## Compare actual task types

Same main session and model, manually selected task categories; comparison date groups as above. These are medians, not fixed costs. Of 267 turns reviewed, 86 were labeled, 181 unclassified. Full workflow quota observations include possible automatic-review overlap. New full workflow groups had zero strict no-known-local-overlap candidates.

| Task / reasoning | Before n | After n | 5h pp before → after | Requests before → after | Input tokens before → after | Reasoning before → after |
| --- | ---: | ---: | --- | --- | --- | --- |
| Implementation + validation handoff / High | 6 | 9 | 18.5 → 17 | 38.5 → 35 | 11.23M → 9.66M | 4,901 → 7,964 |
| Formal acceptance review + documentation + commit/push / Medium | 5 | 8 | 9 → 7 | 16 → 22.5 | 4.84M → 5.90M | 462 → 76.5 |
| Pure fast-forward push / Low | 16 | no counterpart | 1 → not measured | 4 → not measured | 1.115M → not measured | 0 → not measured |

The user's specific comparison of two implementation-and-handoff tasks (both High) had 46 vs 42 requests, 9.95M vs 15.23M input, 93,568 vs 382,802 uncached input, 2,775 vs 13,876 reasoning, and 18 vs 31 observed pp. This is an example of a real expensive task with different workload, not identical task pricing. Comparing a low-reasoning pure push to a high-reasoning closeout is not like for like.

For manually marked regular-only tasks, High implementation median 17→17 pp (5 vs 8 samples); Medium formal closeout 12.5→7 pp (4 vs 5).

## Method, reproduction, and limitations

Cumulative usage is differenced within the same session, turn, model/effort, phase and valid quota windows. We rejected resets/decreases, saturated snapshots, gaps over 180 seconds, inconsistent counters, and other local-session requests within each interval; reset timestamp drift of up to 120 seconds was permitted. We retained duplicate and quota-only observations as distinct categories. Cutoff was ≥3 primary percentage points for the main comparison. Complete request records were deduplicated by response ID and aggregated separately from first/last quota snapshots. The generalized analyzer was replayed on the original fixed numerical metadata and reproduced 5,518 intervals, 4,735 eligible positive-token intervals, the 51/14 primary comparison groups, matched median 1.072, and the task category medians above.

This was not a controlled billing experiment: work complexity, cache, context length, model/effort, automatic review, shared account usage and reporting delay/rounding can change. Input-normalized ratios do not identify charge weights; the source of an observed account-level delta may be external. No exact before/after policy timestamp is known. We did not burn extra quota to test it.

The original logs, actual session identifiers, project/ticket labels, individual timestamps and private paths are deliberately omitted. The supplied report and aggregate CSV document what was observed; synthetic fixtures test the analysis engine. Independent replication requires a user's own local records.

[CC BY 4.0](LICENSE.md).
