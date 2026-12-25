# Can earlier decisions catch regressions before merge?

December 25, 2026 · [Method and replay](PROTOCOL.md) · [Pull requests](cohort.json) · [Frozen checks](suite.json) · [Results](results.json) · [Runnable examples](check.py)

**Neither group raised an alert on 120 real pull requests.** We found four changes that broke a specific behavior even though the project's own tests passed at integration. We reproduced all four and verified that later changes restored the behavior. The tests generated in advance missed all four, including two in code directly covered by the historical decisions.

The practical use for Lore is to **preserve a known failure as a reviewed test**. In the [earlier study](../prevention/README.md), adding a decision helped the same model reproduce 23 of 24 original bugs versus 3 without it. That result tells us how to protect against a repeat. This study found no added protection against new failures.

## What changed when we supplied history?

We chose 20 decisions from [Packaging](packaging.json) and 20 from [Python-Markdown](markdown.json). Each test writer saw the same public API, historical implementation and instructions. One also received the earlier decision and its rationale. Both saw a maintainer example on the third attempt. We froze the checks before inspecting later PRs. We supplied the text directly, so this comparison measures the value of the information independently of search or Notion access.

| What the writer saw | Passed twice at cutoff | Decisions with a passing check | Merges flagged | Early changes flagged | Reproduced failures caught |
| ------------------- | ---------------------: | -----------------------------: | -------------: | --------------------: | -------------------------: |
| Code                |                106/120 |                          39/40 |          0/120 |                  0/80 |                        0/4 |
| Code and decision   |                100/120 |                          37/40 |          0/120 |                  0/80 |                        0/4 |

Across both groups, 206 checks passed admission, covering 39 decisions. Two pairs had identical code across groups. The 80 early changes are a subset of the same 120 PRs. All 26,726 executions across 259 distinct source snapshots passed. Repeated runs of a check on neighboring commits do not give independent evidence about future bugs.

## What the checks missed

For each case, a separate [example](examples.json) passed before integration, failed at integration, still failed just before the repair and passed after it. We wrote these examples after seeing later history. The failures illustrate gaps in the frozen tests. We did not enumerate all defects, so four is neither the total number of bugs nor a basis for estimating a detection rate across projects.

| Change                                                                  | What a caller observed                                               | Visible on first eligible branch change? | Original tests passing at merge | Later change                                                                                                                     |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------- | ------------------------------: | -------------------------------------------------------------------------------------------------------------------------------- |
| [Packaging #696](https://github.com/pypa/packaging/pull/696)            | A dependency matched in a list but disappeared in a set.             | Yes                                      |                          26,719 | [Hash the parsed specifiers](https://github.com/pypa/packaging/commit/d8e08df11bfa50e987375546eda1f0ee3f27bd41)                  |
| [Packaging #793](https://github.com/pypa/packaging/pull/793)            | Calling `canonicalize_version(version="1.4.0")` raised an exception. | No                                       |                          26,845 | [A performance change restored keyword calls](https://github.com/pypa/packaging/commit/cf455270ac9641c2f499213e36561af537fd7edd) |
| [Markdown #1461](https://github.com/Python-Markdown/markdown/pull/1461) | An abbreviation expanded inside inline code.                         | Yes                                      |                           1,010 | [Keep code literal](https://github.com/Python-Markdown/markdown/commit/0ad5b0abf9560255cf9d24234f7de64c0411ab98)                 |
| [Markdown #1503](https://github.com/Python-Markdown/markdown/pull/1503) | Text immediately after a nested HTML block disappeared.              | Yes                                      |                           1,031 | [Preserve trailing text](https://github.com/Python-Markdown/markdown/commit/f2b9fd10f1fc7b0683f226e6a82da8e8375bccf5)            |

Packaging #696 shows how a relevant note can still leave a gap. The note explained why formatting differences should preserve dependency equality. The change expanded the set of equivalent names, exposing an existing mismatch between equality and hashing for a new pair of inputs. The missing check combined a name change with an equivalent version pin and then exercised two ways a caller could look up a dependency.

```python
from packaging.requirements import Requirement

a = Requirement("Demo_Pkg==1.0")
b = Requirement("demo-pkg==1.0.0")
assert (b in [a]) == (b in {a})
```

The assertion allows both objects to be distinct on older versions. Once they compare equal, lookup must agree. For #793 we verified the restored behavior but found no explicit confirmation that the later refactor intended to fix it.

## How often could these decisions apply?

| Project         | Merged PRs | Changed a named file | Changed a named function or class | Changed one with an admitted check | Earlier branch changes |
| --------------- | ---------: | -------------------: | --------------------------------: | ---------------------------------: | ---------------------: |
| Packaging       |         60 |                   44 |                                13 |                                 13 |                     42 |
| Python-Markdown |         60 |                   28 |                                15 |                                 12 |                     38 |
| Total           |        120 |                   72 |                                28 |                                 25 |                     80 |

Only 25 of 120 integrations directly changed a function or class with a surviving check. For early changes the count was 15 of 80. This measure can include documentation edits within a function and miss indirect effects through dependencies. Two failures, #793 and #1461, were outside the selected symbols. The other two involved combinations that the tests did not exercise. In #1503, the earlier decision concerned code spans inside HTML, while the failure involved text following a nested block.

The repositories' own runtime suites passed on 114 of 120 integrations and 74 of 80 early changes. Six Markdown integrations encountered the same two deprecation warnings treated as errors. Five early suites failed and one could not load a misindented test. These are separate control outcomes. None of those counts establishes a number of independent bugs. The [protocol](PROTOCOL.md) records skips and environment limits.

## Run the four confirmed examples

Use a trusted full clone of each repository and Python 3.12 on a POSIX system. The runner reads commits from Git without switching branches. It runs the two examples for the selected project and exits with status 1 if any fail. The first command below should flag #696. The second should pass both checks.

```sh
u=evals/ingest/pull-requests
python3.12 -B "$u/check.py" packaging /path/to/packaging e8f839f7400253998a07a993420ae308bb4f159d
python3.12 -B "$u/check.py" packaging /path/to/packaging d8e08df11bfa50e987375546eda1f0ee3f27bd41
python3.12 -B "$u/check.py" markdown /path/to/markdown 3.3.7
```

Use `--group code` or `--group history` to run the original frozen group instead. The default examples are useful for guarding against repeats and earn no credit in the experiment. No check was installed in a CI workflow or added to the approved vault.

## Cost and scope

The 240 requests used 98,597 input tokens and 117,121 output tokens. The [recorded usage](suite.json) comes to an estimated $2.003368 at [GPT-5.4 rates](https://developers.openai.com/api/docs/models/gpt-5.4). The $25 research allowance closes with $18.843214 estimated usage, $0.536036 held for twelve unresolved earlier requests and $5.620750 unreserved. These figures are estimates rather than an invoice. The earlier $20 study is separate. Replaying the saved tests makes no model calls.
