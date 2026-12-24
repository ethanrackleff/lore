"""Exercise the Windows ANSI wrapper on a captured stream without a Windows console."""

import importlib
import sys
from types import SimpleNamespace
from unittest.mock import patch

import pytest


@pytest.fixture(autouse=True)
def windows_color(request, monkeypatch):
    if request.node.name != "test_with_color" or sys.platform == "win32":
        yield
        return

    from click import _compat, utils
    from pip._vendor import colorama

    console = SimpleNamespace(_get_windows_console_stream=lambda *args: None)
    monkeypatch.setitem(sys.modules, "colorama", colorama)
    try:
        with patch.object(sys, "platform", "win32"), patch.dict(
            sys.modules, {"click._winconsole": console}
        ):
            importlib.reload(_compat)
        monkeypatch.setattr(utils, "WIN", True)
        monkeypatch.setattr(utils, "auto_wrap_for_ansi", _compat.auto_wrap_for_ansi)
        yield
    finally:
        importlib.reload(_compat)
