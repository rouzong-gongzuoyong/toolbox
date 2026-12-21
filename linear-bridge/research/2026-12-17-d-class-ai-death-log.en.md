# D-Class AI Death Log: Black-Box Experiments on Tool Response Capacity

[繁體中文](2026-12-17-d-class-ai-death-log.md)

Test date: 2026-12-17  
Compiled: 2026-12-21

"Death" means a chat has reached its conversation length limit and cannot continue, not that the model or service has permanently failed. This informal investigation summarizes the LAB-03–05 experiments conducted that day. The original results came from receipts and continuation checks reported by the user from independent test chats. The experiments were not rerun for this write-up.

## Motivation: Why were our chats getting shorter?

While building the Wardrobe V3 database in batches, we used Linear as external working memory. As completed work accumulated, a chat that could originally handle around 20–30 batches could handle fewer than 10, and in the worst cases only 2–3. Before cleanup, the working set contained 89 comments totaling 4,081,527 UTF-16 code units.

What puzzled us was that we were already processing the data in JavaScript through functions.exec, returning only the necessary results to the model rather than putting large comment bodies into its visible context.

**The real question was: does reading tool data consume conversation capacity even when the data is not explicitly passed on to the model? Can we improve practical productivity by changing our tools and data management?**

To isolate other variables from the actual project, we used synthetic data and independent test chats to investigate individual reads, cumulative reads, data content, and possible capacity metrics. We jokingly called these test chats our "D-Class AIs."

## Main findings

- **Not returning the text to the model does not mean zero conversation capacity cost.** Even when JavaScript reports only statistics, a chat can still reach its length limit.
- **Large individual responses and cumulative reads pose different risks.** Pagination avoided some single-response deaths in our experiments, but repeated reads could still exhaust conversation capacity.
- **We found no universal safe-capacity formula.** Different payloads had different survival boundaries. The smallest observed single-response death occurred at 1.4 million UTF-16 code units (not replicated), while highly repetitive data survived at 10 million. A fixed gzip threshold was also contradicted by a prospective test.
- **The original engineering problem improved.** After consolidating completed work into Google Drive and cleaning up the active Linear working set, chats could again handle around 20–25 batches (user-reported, not a controlled causal comparison).

In practice, reducing the actual amount of unnecessary data retrieved should take priority over merely filtering output in the execution layer. The Bridge subsequently introduced a server-side response budget to prevent accidentally oversized individual responses. Ordinary work does not need a fixed cleanup schedule or a dedicated capacity management system as a result.

Our goal was not to reverse-engineer the platform's internal algorithm. With positive feedback from the engineering improvements, we paused the investigation into the underlying mechanism on the day of testing.

## Engineering applications and limitations

- Filtering tool results in JavaScript does not guarantee avoidance of hidden conversation capacity costs.
- The tested models and reasoning settings exhibited similar behavior, but this cannot be generalized to all models, tools, accounts, or versions.
- Counterexamples exist for fixed thresholds based solely on body length, public tokenizers, gzip, or Brotli. The platform's internal accounting mechanism remains unknown.
- The Bridge subsequently implemented a serialized tool-response budget of 1,000,000 UTF-16 code units. A response of 100,574 passed; one of 1,101,332 was blocked. This is an engineering safeguard, not a guarantee of platform safety.
- After cleaning up the active working set, Wardrobe batch throughput recovered from a worst case of 2–3 batches per chat to around 20–25 (user-reported, not a controlled causal comparison).
- The investigation was paused on 2026-12-17. Replication tests that were not performed are not treated as completed.

## Experimental records (for reference)

### Method

Synthetic Linear comments contained 100,000 UTF-16 code units each. Each group used a fresh chat, calling tools through functions.exec and counting comments and their lengths in JavaScript without explicitly returning the bodies to the model. Successful retrieval, successful reporting in the current turn, and successful continuation in the next turn are three distinct criteria. Counts exclude tool wrappers and metadata.

### LAB-03: Mixed Traditional Chinese, English, CSV, and Markdown payloads

| Model | Reads per turn | Final PASS count | Cumulative body UTF-16 | Result |
|---|---|---:|---:|---|
| 6.2 High | 1×10 comments | 55 | 55,000,000 | Capacity exhausted |
| 6.2 High | 1×20 | 28 | 56,000,000 | Capacity exhausted |
| 6.2 High | 1×21/22/23/25/30 | 1 each | 2.1/2.2/2.3/2.5/3 million | Single-read death in each case |
| 6.2 High | 1×101 (including historical comment) | 1 | 10,000,468 | Single-read death |
| 6.2 Instant | 1×21 | 1 | 2,100,000 | Single-read death |
| 6.2 Instant | 1×20 | 28 | 56,000,000 | Capacity exhausted |
| 6.2 Instant | 2×15, same page repeated | 21 | 63,000,000 | Capacity exhausted |
| 6.2 Instant | 2×10, actual pagination | 28 | 56,000,000 | Capacity exhausted |
| 6.2 Instant | 2×15, actual pagination | 19 | 57,000,000 | Capacity exhausted |
| 6 High | 1×21 | 1 | 2,100,000 | Single-read death |
| 6 High | 28 separate exec calls in one turn, 20 comments each | 28 | 56,000,000 | Died when asked to reply OK |

Another 6.2 High group with limit=50 failed to parse the response and reached the conversation limit on the next turn. The actual body length is unknown, so this group is excluded from quantitative results.

The 101-comment verification group successfully compared all 100 synthetic comments character for character and produced a report, but the system explicitly indicated the conversation length limit on the next turn. The ordinary cumulative-read groups could last continue at around 54,000,000 code units; this does not establish a fixed platform capacity. Pagination reduces individual response peaks but does not eliminate cumulative costs.

### LAB-04: Content and arrangement comparisons (6.2 Instant)

| Payload | Survived | Single-read death |
|---|---|---|
| A: Pseudorandom ASCII alphanumeric | 10 comments; 19 comments ×2 | 20 comments ×2; 21 comments |
| B: Pseudorandom Traditional Chinese BMP characters | 13 comments (3.9 million UTF-8 bytes) | 14 comments (4.2 million UTF-8 bytes) |
| C: Highly repetitive ASCII | 100 comments (10 million UTF-16), next-turn OK | Not observed |

A and B used 62-character pools and Xorshift32; C used a fixed repeating sequence of 62 characters. B's 1.3/1.4 million UTF-16 boundary was not replicated. Fixed body lengths in UTF-16, UTF-8, or JSON string length alone cannot explain the results.

### LAB-05: Prospective test contradicting the gzip hypothesis (6.2 Instant)

Both groups contained 22 all-ASCII comments using the same character blocks, with repetition distances of 1,000 and 75,000 bytes respectively.

| Metric | A | B |
|---|---:|---:|
| UTF-16 / UTF-8 | 2,200,000 | 2,200,000 |
| Total JSON string length | 2,200,044 | 2,200,044 |
| o200k_base tokens | 1,493,091 | 1,493,094 |
| cl100k_base tokens | 1,576,272 | 1,576,264 |
| gzip bytes | 1,262,665 | 1,654,534 |
| Brotli bytes | 1,250,507 | 1,247,532 |
| Prediction before testing | Survive | Die |
| Actual result | Survived | Survived ×2 |

A survived its first test but had an identifier verification anomaly. After correcting the verification method, all 22 identifiers passed and the chat continued. B survived both formal tests, and a separate exact-text verification passed 22/22. The original candidate gzip threshold of (1,428,801, 1,486,181] bytes was contradicted; we did not adjust it after seeing the results. Offline measurements are taken from the original experimental design and were not recalculated.

## Sources and archival scope

Sources: LAB-03, LAB-04 A/B/C, and LAB-05 A/B research comments in the private Linear Notebook lab (all dated 2026-12-17), and the synthetic experiment specifications. This document is a compiled account rather than a verbatim archive of the original receipts. Large synthetic payloads, private links, and construction ID inventories have not been copied here.
