"""Reproduce independently selected examples without feeding them into the experiment."""

from prepare import HERE, git, load, parser, save
from probe import run


def examples(repos, panel):
    results = []
    for project, rows in load(HERE / "examples.json").items():
        repo = repos[project]
        for case in rows:
            item, = [x for x in panel[project]["prs"] if x["number"] == case["number"]]
            fix = case["fix"]
            if git(repo, "merge-base", item["revision"], fix) != item["revision"]:
                raise ValueError("Repair is not descended from selected integration")
            revisions = dict(base=item["base"], integration=item["revision"],
                             before_repair=git(repo, "rev-parse", fix + "^1"), repair=fix)
            if "revision" in item["early"]:
                revisions.update(early_base=item["early"]["base"], early=item["early"]["revision"])
            states = {label: run(repo, project, sha, {"test": case["code"]})["test"]
                      for label, sha in revisions.items()}
            if (states["base"] != "pass" or states["repair"] != "pass"
                    or any(states[k] not in ("assertion", "exception") for k in ("integration", "before_repair"))):
                raise ValueError(f"Unexpected control behavior {states}")
            results.append(dict(project=project, number=case["number"], revisions=revisions, states=states))
            print(project, case["number"], states, flush=True)
    return results


if __name__ == "__main__":
    p = parser()
    args = p.parse_args()
    save(args.output, examples(vars(args), load(HERE / "cohort.json")))
