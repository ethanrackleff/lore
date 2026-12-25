from pathlib import Path
import unittest
from unittest.mock import patch

import execute


REVISION = "a" * 40


def snapshot(repo, revision, root, paths):
    package = root / paths[0]
    package.mkdir(parents=True)
    (package / "__init__.py").write_text(f"revision = {revision!r}\n")


class ExecuteTest(unittest.TestCase):
    def test_external_helpers_blocked_before_launch(self):
        for code in ("from click._termui_impl import Editor as E\nassert E()",
                     "assert x.edit_file('file')", "assert click.launch('url')",
                     "from jinja2 import PackageLoader\nassert PackageLoader('jinja2')"):
            self.assertEqual(execute.admissible(code), "restricted")

    def test_screen_before_extraction(self):
        with patch.object(execute, "_snapshot") as extract:
            for project, rev in (("unknown", REVISION), ("click", "main")):
                with self.assertRaises(ValueError):
                    execute.run(Path("."), project, rev, {})
            self.assertEqual(execute.run(Path("."), "click", REVISION, {
                "empty": "", "missing": "x = 1", "banned": "import os\nassert True",
            }), {"empty": "abstain", "missing": "invalid", "banned": "restricted"})
            extract.assert_not_called()

    def test_one_snapshot_and_independent_scripts(self):
        with patch.object(execute, "_snapshot", side_effect=snapshot) as extract:
            statuses = execute.run(Path("."), "click", REVISION, {
                "source": f"import click\nassert click.revision == {REVISION!r}",
                "mutate": "import click\nclick.revision = None\nassert click.revision is None",
                "fresh": f"import click\nassert click.revision == {REVISION!r}",
                "failed": "assert False",
                "raised": "raise RuntimeError('AssertionError')\nassert True",
                "unreached": "def check(): assert True",
                "skipped": "if False: assert True",
                "invalid": "return\nassert True",
                "async": "import asyncio\nassert asyncio.run(asyncio.sleep(0)) is None",
                "output": "print('probe-complete' * 10000)\nif False: assert True",
            }, workers=1)
            extract.assert_called_once()
            self.assertEqual(extract.call_args.args[3], ["src/click"])
            self.assertFalse(extract.call_args.args[2].exists())
        self.assertEqual(statuses, {
            "source": "pass", "mutate": "pass", "fresh": "pass", "failed": "assertion",
            "raised": "exception", "unreached": "invalid", "skipped": "invalid",
            "invalid": "invalid", "async": "pass", "output": "invalid",
        })

    def test_blocked_operations_and_timeout(self):
        with patch.object(execute, "_snapshot", side_effect=snapshot) as extract, \
                patch.object(execute, "TIMEOUT", 1):
            statuses = execute.run(Path("."), "jinja", REVISION, {
                "write": "from pathlib import Path\nPath('out').touch()\nassert True",
                "caught": ("from pathlib import Path\ntry: Path('dir').mkdir()\n"
                           "except PermissionError: pass\nassert True"),
                "network": "from asyncio.base_events import socket\nsocket.socket()\nassert True",
                "infinite": "while True: pass\nassert True",
                "next": "import jinja2\nassert jinja2.revision",
            })
            self.assertEqual(extract.call_args.args[3], ["src/jinja2"])
        self.assertEqual(statuses, {
            "write": "restricted", "caught": "restricted", "network": "restricted",
            "infinite": "timeout", "next": "pass",
        })


if __name__ == "__main__":
    unittest.main()
