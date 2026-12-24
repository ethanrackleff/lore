# Why did Lore help on some Click issues and fall short on others?

**The strongest lead is a small rule that tells the model when a behavior applies and what it must preserve.** On typed flags, both successful Lore patches followed the same distinction as Click’s maintainers. Other gains came from differences in syntax, incomplete answers or tests that accepted a partial fix. We cannot attribute the overall gain to memory with confidence.

This is an offline follow-up to the [24-issue study](STUDY.md). We checked the saved assignments, compared the patches with the historical source and ran ten additional checks. We kept the original scores. No new model requests or vault changes were needed.

## What changed across the 24 issues

Lore passed 24/72 attempts, compared with 19/72 unaided and 22/72 with a hand-selected decision. The estimated difference versus no memory was +6.9 percentage points, with an approximate 95% interval from −1.4 to +15.3. The unaided pass rate of 26.4% fell below our target of 40–70%. Repeats measure variation on the same 24 problems.

The table shows successful attempts out of three, unaided → automatic Lore. The [study table](STUDY.md) links each issue to its fix and designated prior.

| Click issue                                                                        | Passes | What happened                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [#2897 · Typed flags](https://github.com/pallets/click/issues/2897)                | 0 → 2  | [#2829](https://github.com/pallets/click/pull/2829) explains why only a flag can derive its value from the default. Both passing Lore patches separated that decision from type inference. All three unaided patches reassigned the raw type, bypassing Click’s normalization. |
| [#2697 · Filename errors](https://github.com/pallets/click/issues/2697)            | 2 → 3  | Both conditions followed the pattern in neighboring branches. All five valid edits matched the maintainer’s file exactly. One unaided edit produced invalid syntax.                                                                                                            |
| [#2813 · Option completion](https://github.com/pallets/click/issues/2813)          | 0 → 1  | The Lore pass kept the argument-count limit that the runnable baseline dropped. It still searched past a newer option in the extra check.                                                                                                                                      |
| [#2971 · Environment variable hints](https://github.com/pallets/click/issues/2971) | 2 → 3  | All Lore attempts used the configured variable name, consistent with [#2696](https://github.com/pallets/click/pull/2696). One baseline tried to read the variable’s value. The other two already matched the maintainer’s file.                                                |
| [#3069 · Omitted values](https://github.com/pallets/click/issues/3069)             | 0 → 1  | Lore retrieved the flag rule instead of the intended omission rule. The passing patch sent `None` to a user converter. The maintainer avoided calling it.                                                                                                                      |
| [#3360 · Indented usage](https://github.com/pallets/click/issues/3360)             | 2 → 3  | Lore retrieved advice about a related formatting method. One baseline kept obsolete wrapping code. Another passed the original tests but lost indentation with a short prefix. All Lore passes preserved it.                                                                   |
| [#3084 · Bare options](https://github.com/pallets/click/issues/3084)               | 2 → 1  | Two Lore attempts and one baseline reached the 1,536-token output limit. Every completed patch in these two conditions passed. One baseline pass broke the existing no-default case.                                                                                           |
| [#3487 · Empty binary lines](https://github.com/pallets/click/issues/3487)         | 2 → 1  | [#1146](https://github.com/pallets/click/pull/1146) covers binary output. One Lore patch handled empty bytes but skipped the newline for `echo(None)`, breaking two existing checks. Each condition also had one syntax error.                                                 |

### Two failures we could isolate

We changed one thing in each of two temporary copies and reran the original selected tests under both Python hash seeds. These manual edits do not count as model successes.

- **Typed flags.** Removing only the `else` branch that assigned `self.type = type` in `2897-1-none` cleared three missed checks and three regressions. All 144 checks passed. The earlier note did not mention type normalization, so this isolates the coding mistake without proving why the model avoided it with Lore.
- **Blank lines.** In `3487-1-lore`, changing `elif` to an independent `if` let a value converted from `None` to an empty string receive its newline. All 147 checks passed, including stderr and prompt abort. The [earlier prompt code](https://github.com/pallets/click/blob/2468b70997a6ec27ced4b4867954c90da3f92075/src/click/termui.py#L172-L179) uses this behavior when hidden input is interrupted.

### Did passing patches reproduce the real fix?

Eight Lore, seven unaided and eight hand-selected passes reproduced the maintainer’s entire edited file byte for byte. A different implementation can be correct. We therefore checked a second behavior on every originally passing assignment on the eight issues above. All eight maintainer versions passed.

Four distinct passing answers differed from the reference on these checks. Lore’s `2813-1-lore` and `3069-3-lore` missed the nearer option and the skipped converter call. The baseline’s `3084-3-none` and `3360-3-none` missed a bare option without a default and the indented prefix. The hand-selected condition reused the same completion answer as Lore. These checks were chosen after reading the answers and cover only a subset of behavior. They cannot provide a new unbiased accuracy estimate.

## What the sixteen ties hid

Twelve issues had no passing attempt in any condition. Two recurring problems were especially important.

**The model could follow the example and miss another way to use the API.** On [#3059](https://github.com/pallets/click/issues/3059), all nine assignments missed optional chained commands. On [#3571](https://github.com/pallets/click/issues/3571), all nine missed manual progress updates even though iteration worked.

**A privacy instruction was insufficient.** On [#2809](https://github.com/pallets/click/issues/2809), the task asked for useful validation feedback on hidden input. Seven of eight runnable submissions printed a synthetic rejected value, including all three given the [explicit privacy decision](https://github.com/pallets/click/pull/1587). The eighth crashed before completing the retry. One further attempt had invalid syntax. The pre-fix and maintainer versions both kept the value hidden and completed the retry. Only synthetic input was used.

Across the study, 15 Lore patches and 14 unaided patches broke at least one previously passing check. Counting each broken check per attempt gave 85 and 42 respectively. Three tied issues accounted for 45 extra failures, offset by two fewer elsewhere.

| Tied issue                                            | Unaided → Lore broken checks | Failure pattern                                                                                                               |
| ----------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| [#2790](https://github.com/pallets/click/issues/2790) | 0 → 12                       | Two patches broke six custom-help checks each.                                                                                |
| [#3066](https://github.com/pallets/click/issues/3066) | 3 → 17                       | Lore retrieved an unrelated help decision. One patch introduced an undefined name and broke 15 checks.                        |
| [#3136](https://github.com/pallets/click/issues/3136) | 0 → 19                       | A patch wrote the current argument into the context before its callback. The issue concerned previously processed parameters. |

One bad edit can break many related tests. These counts measure the extent of failing checks in selected modules, not the number of independent defects.

## Was the right memory retrieved?

On the 15 issues where Lore picked the designated decision first, it passed 19/45 versus 14/45 unaided. On the other nine, both passed 5/27. The groups contain different problems. This comparison alone cannot tell us how much a better ranking would help.

- For hidden input, generic matches such as “custom” and “failure” outweighed the specific `hide_input` match. The privacy rule ranked second. Supplying that rule by hand still failed.
- For bare options, two decisions matched the same four terms. Reversing only the order of each saved result list changed the top decision on **9/24 issues**. Three moved toward the designated decision and three moved away. Three switched between other records. Overall agreement stayed at 15/24. We did not generate answers for the reversed ranking.

## What is worth storing

1. **State the condition, the behavior to preserve and the reason.** A good example from [#2829](https://github.com/pallets/click/pull/2829) is “Derive a flag value from the default only for flags. An ordinary option’s default might not support Boolean conversion.”
2. **Link to a caller or test that depends on the behavior.** A candidate companion to the binary-output note is the earlier hidden-prompt caller that relies on `echo(None)` to emit a blank line. Keep the evidence separate from the target fix.
3. **Turn critical constraints into tests.** For hidden input, use a fake rejected value and check both that the output omits it and that a valid retry succeeds. A relevant paragraph alone did not protect it here.

Before another paid run, test a deterministic ranking that gives exact API names more weight than generic words. Calibrate difficulty on a separate sample, then freeze the memories and checks before evaluating fresh issues. The 24 inspected issues can serve as regression examples. Using them again to claim an improvement would risk fitting the evaluation to these answers.

## Repeat the investigation offline

Use the [study setup](STUDY.md#reproduce), the original reviewed answers, the two-seed primary grades and the frozen Notion snapshot. The two diagnostic edits are specific to this batch. Keep the run files local. Execute reviewed patches in a disposable, network-restricted environment without credentials.

```sh
replay=evals/ingest/replay
node_modules/.bin/vite-node "$replay/vault-cli.mjs" "$run/click" --study --audit "$run/snapshot.json" "$run/answers.jsonl"
node_modules/.bin/vite-node "$replay/rank-order.mjs" "$run/snapshot.json"
"$run/venv/bin/python" -B "$replay/investigate.py" "$run/click" "$run/answers.jsonl" "$run/grades.json" --reviewed-sha256 "$REVIEWED_SHA256"
```

The [checks](probes.py) run against the pre-fix source, the maintainer’s file and the selected submissions. The [runner](investigate.py) requires the reviewed answer digest and complete assignments. It reports each additional check separately and leaves the saved grades untouched.
