"""Keep a synthetic interrupt from terminating the remaining pytest checks."""

import pytest


@pytest.hookimpl(wrapper=True)
def pytest_runtest_call(item):
    try:
        return (yield)
    except KeyboardInterrupt as exc:
        if (item.name != "test_abort_exceptions_with_disabled_standalone_mode[KeyboardInterrupt]"
                or exc.args != ("catch me!",)):
            raise
        pytest.fail("The command let the test interrupt escape instead of chaining it")
