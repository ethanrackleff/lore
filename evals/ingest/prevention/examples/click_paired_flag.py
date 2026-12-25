import click
from click.testing import CliRunner

@click.command()
@click.option("--shout/--no-shout", type=bool, default=None)
def cli(shout):
    click.echo(repr(shout))

runner = CliRunner()

result_default = runner.invoke(cli, [])
result_positive = runner.invoke(cli, ["--shout"])
result_negative = runner.invoke(cli, ["--no-shout"])

assert result_default.exit_code == 0, result_default.output
assert result_positive.exit_code == 0, result_positive.output
assert result_negative.exit_code == 0, result_negative.output
assert result_default.output.strip() == "None"
assert result_positive.output.strip() == "True"
assert result_negative.output.strip() == "False"
