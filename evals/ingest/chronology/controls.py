"""Independent post-replay checks of released bugs, kept out of both frozen suites."""

import argparse
from pathlib import Path

from execute import run
from generate import git
from replay import read_suite, store, tests_for

BOUNDARIES = {2894: ("b5464b7", "884af5c"), 3298: ("61f8101", "1458800"),
              3084: ("b64ea07", "ebcd548"), 3572: ("2468b70", "fe3ad76")}

CASES = {
    2894: ("8.1.8", "8.2.0", "8.2.1", """
import click
from click.testing import CliRunner

@click.command()
@click.option("--enabled", is_flag=True, type=bool)
def command(enabled):
    click.echo(repr(enabled))

result = CliRunner().invoke(command, ["--enabled"])
assert result.exit_code == 0
assert result.output.strip() == "True"
"""),
    3298: ("8.1.7", "8.1.8", "8.3.3", """
import click

class ReleaseNumber:
    def __eq__(self, other):
        if isinstance(other, str):
            raise ValueError("A release number cannot be compared to text")
        return NotImplemented

    def __str__(self):
        return "v2"

option = click.Option(["--release"], default=ReleaseNumber(), show_default=True)
label = option.get_help_record(click.Context(click.Command("app")))[1]
assert "v2" in label
"""),
    3084: ("8.2.2", "8.3.0", "8.3.2", """
import click
from click.testing import CliRunner

@click.command()
@click.option("--mode", is_flag=False, flag_value="brief", default="normal", type=str)
def command(mode):
    click.echo(mode)

result = CliRunner().invoke(command, ["--mode"])
assert result.exit_code == 0
assert result.output.strip() == "brief"
"""),
    3572: ("8.3.3", "8.4.0", "8.5.0", """
import click
from click.testing import CliRunner

@click.command()
def command():
    click.prompt(click.style("City", fg="green"))

result = CliRunner().invoke(command, input="Portland\\n", color=False)
assert result.exit_code == 0
assert "City" in result.output and "\\x1b[" not in result.output
"""),
}


def check(repo, suite):
    frozen = tests_for(suite, "click")
    results = {}
    for issue, (before, affected, fixed, code) in CASES.items():
        tags = dict.fromkeys(["8.1.7", before, affected, fixed])
        grades = {}
        for tag in tags:
            rev = git(repo, "rev-parse", tag + "^{commit}")
            grades[tag] = run(repo, "click", rev, {"witness": code})["witness"]
        boundaries = []
        for commit in BOUNDARIES[issue]:
            for name in (commit + "^", commit):
                rev = git(repo, "rev-parse", name)
                scores = run(repo, "click", rev, {**frozen, "witness": code}, workers=3)
                witness = scores.pop("witness")
                failures = {k: v for k, v in scores.items() if v != "pass"}
                boundaries.append(dict(revision=rev, witness=witness, failures=failures))
        if ([entry["witness"] for entry in boundaries] !=
                ["pass", grades[affected], grades[affected], "pass"] or
                grades[affected] not in {"exception", "assertion"} or
                any(grades[key] != "pass" for key in ("8.1.7", before, fixed))):
            raise ValueError(f"Could not reproduce Click #{issue}")
        print(issue, grades, [len(b["failures"]) for b in boundaries], flush=True)
        results[issue] = dict(before=before, affected=affected, fixed=fixed, grades=grades,
                              boundaries=boundaries)
    return results


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("click", type=Path)
    p.add_argument("suite", type=Path)
    p.add_argument("digest")
    p.add_argument("output", type=Path)
    args = p.parse_args()
    store(args.output, check(args.click, read_suite(args.suite, args.digest)))
