"""Minimal stand-in for Decky Loader's `decky` module, used by the backend tests."""
import logging
import os
import tempfile

DECKY_PLUGIN_SETTINGS_DIR = os.environ.setdefault(
    "DECKY_PLUGIN_SETTINGS_DIR", tempfile.mkdtemp(prefix="decky-terminal-test-")
)
DECKY_PLUGIN_RUNTIME_DIR = DECKY_PLUGIN_SETTINGS_DIR
DECKY_PLUGIN_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DECKY_USER_HOME = os.path.expanduser("~")
HOME = DECKY_USER_HOME

logger = logging.getLogger("decky-test")

# Every decky.emit() call, as (event, args), so tests can assert on it.
emitted = []


async def emit(event, *args):
    emitted.append((event, args))
