# Codex Quota Analyzer

[繁體中文](README.zh-Hant.md) · [Research / study summary](research/2026-12-21-quota-study.en.md)

**A local, read-only analyzer for historical Codex token and quota snapshots.** It answers questions such as "did my work become more expensive?" by examining the metadata written during ordinary use. It does not consume API/model quota, call OpenAI, or determine the official billing formula.

## Tested environment

The original investigation used the Windows ChatGPT desktop app's Codex engineering chats, with Node.js and locally stored Codex session JSONL files. The generalized analyzer was tested with synthetic fixtures on Windows and against the fixed numerical metadata from that study. Other operating systems, Codex CLI versions, account plans, and future log formats have not been comprehensively verified. The tooling uses standard Node.js APIs and is intended to be portable.

## Run

Install Node.js 22+ and download this folder. No dependencies, credentials, app connection, or network access are required.

```sh
node --test test/analyzer.test.cjs
node run.cjs --sessions examples --out output-demo
node run.cjs --out output-my-codex
```

The default input is `$CODEX_HOME/sessions` (if set) or `~/.codex/sessions`. The output must be a new directory, outside the log directory. Use `--sessions <directory>` for an alternate local collection.

For AI-assisted use, give this folder to an AI with local file/terminal access. Ask it to run the metadata-only analyzer and explain the aggregate result; explicitly tell it **not to upload your session files or share the extracted output**.

## Compare phases

Use explicit boundary timestamps with an offset, not implicit dates. For example:

```sh
node run.cjs --input output-my-codex/extracted.json --out output-comparison --boundary after=2026-01-15T00:00:00+08:00 --compare before,after
```

The date is an example, not an actual platform change date. Repeat `--boundary` to represent transition or uncertain periods. Phase names must be unique. Use `--session <anonymous ID>`, `--model <name>`, `--effort <level>` to narrow summary and matching groups; all known sessions remain in overlap detection. IDs are regenerated per extraction, but stable when reanalyzing that extraction.

Default filters: same session and turn, stable model/effort, stable observed quota windows with reset drift ≤120 seconds, no saturation, no decrease/counter inconsistency, no gap >180 seconds, no known other-local-session overlap. Continuous eligible intervals become blocks; comparison blocks have ≥3 percentage points of primary quota change. Change `--min-pp`, `--max-gap`, `--reset-drift` only with an explicit methodological reason. `--primary-only` allows missing secondary windows, not invented secondary values. Without it both windows must be valid.

Matching compares cached input, uncached input, nonreasoning output, and reasoning output within 0.5–2× each, using nearest log-ratio distance and the same session/model/effort/window types. Baseline blocks can be reused. This is descriptive matching, not an independent randomized experiment.

## Compare task categories

One turn is one observed task invocation; category labels are **manual**, not semantic analysis of prompts by this tool. Inspect your local `turns.csv`. Create a local JSON file (not for sharing) containing only objects such as:

```json
[{"session":"anonymous-session-id","turn":"anonymous-turn-id","category":"implementation_handoff"}]
```

Rerun `node run.cjs --input output-my-codex/extracted.json --out output-labeled --labels labels.json` with the same phase options if needed. Supply only pseudonymous IDs copied from your extracted metadata. Unlabeled turns remain `unclassified`. The tool does not read or print prompts for categorization.

## Outputs and privacy

- `extracted.json`: allowlisted numeric/timestamp metadata, locally pseudonymized IDs with a random per-extraction secret; no prompt/response/command/file content, source paths, API keys, or raw IDs.
- `snapshots.csv`, `requests.csv`, `file-coverage.csv`: observed counts, windows, request token metadata and parse/coverage support.
- `intervals.csv`, `blocks.csv`: cumulative-counter differences, exclusion reasons, overlap and stable-window candidate blocks.
- `turns.csv`: deduplicated request totals, first-to-last quota observations, manual category and strict/workflow eligibility. Request totals include the first request; the first observed quota snapshot may already include that charge.
- `analysis.json`: aggregate summaries, sensitivity thresholds, coverage, exclusions, per-session summary and caveats.
- `matched-pairs.json`: local nearest-composition comparisons if requested.

Even pseudonymized metadata can be sensitive: timestamps, usage patterns, model names, exact quota values and pseudonyms can identify a workflow. Keep generated outputs private and publish only reviewed aggregates. The script never writes to the sessions directory. Files may change during copying; observed partial lines and unreadable files are counted. It reads a file only to its initial byte size.

See [the study](research/2026-12-21-quota-study.en.md) for an example of appropriately limited aggregate reporting. No real session, extracted data, raw IDs, ticket labels, or original per-turn measurements are bundled here.

## Interpretation

The tool does **not** establish an account's absolute quota size, token weights, or current service pricing. Quota snapshots are account-level, potentially rounded, delayed and shared with other clients or devices. Excluding local overlap cannot establish global isolation. A nonzero token count with zero observed change does not prove a request was free. Output token counters in the tested logs already include reasoning; do not add reasoning a second time. A model or plan changing its record schema may make the analysis incomplete or invalid.

Software: [MIT](LICENSE). Original research documents: [CC BY 4.0](research/LICENSE.md).
