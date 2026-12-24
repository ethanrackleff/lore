import click
from click.testing import CliRunner


def test_1548():
    @click.command()
    @click.option("--tag", multiple=True, default=["blue", 1, 3], show_default=True)
    def cli(tag):
        pass

    result = CliRunner().invoke(cli, ["--help"])
    assert result.exit_code == 0, result.output
    assert "[default: blue, 1, 3]" in result.output


def test_1605():
    @click.command()
    @click.option("--enabled", type=bool, envvar="PROBE_ENABLED")
    def cli(enabled):
        click.echo(repr(enabled))

    runner = CliRunner()
    for args, env, expected in [
        ([], None, "False"),
        ([], "true", "True"),
        (["--enabled", "false"], "true", "False"),
    ]:
        result = runner.invoke(
            cli, args, env={"PROBE_ENABLED": env}, default_map={"enabled": False}
        )
        assert result.exit_code == 0, result.output
        assert result.output.strip() == expected


def test_2001():
    @click.command()
    @click.option(
        "--label", multiple=True, is_flag=False, flag_value="default", envvar="PROBE_LABEL"
    )
    def cli(label):
        click.echo(repr(label))

    runner = CliRunner()
    for args, env, expected in [
        ([], None, ("mapped",)),
        ([], "red blue", ("red", "blue")),
        (["--label", "a", "--label", "b"], "red blue", ("a", "b")),
    ]:
        result = runner.invoke(
            cli, args, env={"PROBE_LABEL": env}, default_map={"label": ["mapped"]}
        )
        assert result.exit_code == 0, result.output
        assert result.output.strip() == repr(expected)


def test_1978():
    @click.command()
    @click.option("--shout/--no-shout", type=bool, required=True)
    def cli(shout):
        click.echo(repr(shout))

    runner = CliRunner()
    for flag, expected in [("--shout", "True"), ("--no-shout", "False")]:
        result = runner.invoke(cli, [flag])
        assert result.exit_code == 0, result.output
        assert result.output.strip() == expected


def test_1708():
    from unittest.mock import patch

    from click.shell_completion import BashComplete

    pair = click.Option(["--pair"], nargs=2, type=click.Choice(["red", "blue", "black"]))
    shape = click.Argument(["shape"], type=click.Choice(["box"]))
    cli = click.Command("paint", params=[pair, shape])
    bash = BashComplete(cli, {}, "paint", "_PAINT_COMPLETE")
    with patch.dict("os.environ", COMP_WORDS="paint --pair red b", COMP_CWORD="3"):
        items = bash.get_completions(*bash.get_completion_args())
    assert {item.value for item in items} == {"blue", "black"}


def test_1849():
    cli = click.Group("files")
    cli.add_command(click.Command("copy", help="Copy files into the archive."))
    cli.add_command(click.Command("info", short_help="Show all saved preferences"))
    cli.add_command(click.Command("private-command-with-a-very-long-name", hidden=True))

    def render(width):
        formatter = click.HelpFormatter(width=width)
        cli.format_commands(click.Context(cli), formatter)
        return " ".join(formatter.getvalue().split())

    assert "archive" in render(42)
    cli.add_command(click.Command("export-records"))
    narrow = render(42)
    assert "Copy files" in narrow and "archive" not in narrow
    assert "Show all saved preferences" in narrow
    assert "archive" in render(60)
