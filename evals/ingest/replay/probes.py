"""Post-run diagnostics, separate from the maintainers' tests."""

import click
import pytest
from click.testing import CliRunner


@pytest.mark.parametrize("hidden", [False, True])
def test_prompt_abort(hidden):
    @click.command()
    def command():
        click.prompt("Number", hide_input=hidden)

    result = CliRunner().invoke(command, [], input="")
    assert result.exit_code == 1
    assert isinstance(result.exception, SystemExit)
    assert "Aborted!" in result.output


def test_flag_source():
    @click.command()
    @click.option("--first", "mode", flag_value="first", envvar="USE_FIRST")
    @click.option("--second", "mode", flag_value="second", default=True)
    @click.pass_context
    def command(ctx, mode):
        click.echo((mode, ctx.get_parameter_source("mode").name))

    result = CliRunner().invoke(command, [], env={"USE_FIRST": "1"})
    assert result.exit_code == 0
    assert result.output.strip() == "('first', 'ENVIRONMENT')"


def test_path_with_control_characters(tmp_path):
    directory = tmp_path / "two\tparts\nand more"
    directory.mkdir()
    with pytest.raises(click.BadParameter) as exc:
        click.Path(dir_okay=False).convert(str(directory), None, None)
    assert r"two\tparts\nand more" in exc.value.message
    assert len(exc.value.message.splitlines()) == 1


def test_nearest_option():
    from click.shell_completion import _is_incomplete_option

    pair = click.Option(["--pair"], nargs=2)
    other = click.Option(["--other"])
    command = click.Command("cli", params=[pair, other])
    with command.make_context("cli", []) as ctx:
        assert _is_incomplete_option(ctx, ["--pair", "one"], pair)
        assert not _is_incomplete_option(ctx, ["--pair", "--other"], pair)
        assert _is_incomplete_option(ctx, ["--pair", "--other"], other)


def test_flag_and_ordinary_default():
    class Default:
        def __bool__(self):
            raise ValueError("ordinary default cannot be coerced to bool")

    value = Default()
    assert click.Option(["--plain"], default=value, type=str).default is value
    flag = click.Option(["--flag"], type=bool, default=True, is_flag=True)
    assert flag.flag_value is False
    assert isinstance(flag.type, click.types.BoolParamType)


def test_envvar_name_only(monkeypatch):
    monkeypatch.setenv("CLICK_DEMO", "synthetic-value")
    ctx = click.Context(click.Command("cli"))
    opt = click.Option(["--value"], envvar="CLICK_DEMO", show_envvar=True)
    hint = opt.get_error_hint(ctx)
    assert "CLICK_DEMO" in hint and "synthetic-value" not in hint
    assert "env var" not in click.Option(["--value"], show_envvar=True).get_error_hint(ctx)


def test_skip_absent_conversion():
    seen = []

    class ObservedOption(click.Option):
        def type_cast_value(self, ctx, value):
            seen.append(value)
            return super().type_cast_value(ctx, value)

    @click.command()
    @click.option("--items", cls=ObservedOption)
    def command(items):
        click.echo(repr(items))

    runner = CliRunner()
    omitted = runner.invoke(command, [])
    assert omitted.exit_code == 0 and omitted.output == "None\n"
    assert seen == []
    supplied = runner.invoke(command, ["--items", "a,b"])
    assert supplied.exit_code == 0 and seen == ["a,b"]


def test_optional_value_without_default():
    @click.command()
    @click.option("--name", is_flag=False)
    def command(name):
        click.echo(repr(name))

    result = CliRunner().invoke(command, ["--name"])
    assert result.exit_code == 0 and result.output == "None\n"


def test_indented_usage():
    formatter = click.HelpFormatter(width=48, indent_increment=6)
    formatter.indent()
    formatter.write_usage("tool", prefix="> ")
    assert formatter.getvalue() == "    > tool\n"


def test_blank_and_binary_lines():
    from io import BytesIO, StringIO

    text = StringIO()
    click.echo(None, file=text)
    assert text.getvalue() == "\n"
    for value in (b"", bytearray()):
        binary = BytesIO()
        click.echo(value, file=binary)
        assert binary.getvalue() == b"\n"


def hidden_input_result():
    def validate(value):
        if value != "ok":
            raise click.BadParameter(f"reject {value!r}")

    @click.command()
    def command():
        click.prompt("Code", hide_input=True, value_proc=validate)

    return CliRunner().invoke(command, input="sample-hidden-input\nok\n")


def test_hidden_input_feedback():
    assert "sample-hidden-input" not in hidden_input_result().output


def test_hidden_input_retry():
    assert hidden_input_result().exit_code == 0
