import asyncio
import json
import os
import unittest
from unittest import mock

from tests import helpers  # noqa: F401  (sets sys.path)
import decky
from decky_terminal import DeckyTerminal, environment
from decky_terminal.terminal import Terminal


DEFAULT_PROFILE = {"name": "Default", "keys": ["esc", "tab", "ctrl", "alt", "left", "up", "down", "right"]}
FRESH_CONFIG = {"__version__": 1, "extra_keys_profiles": [DEFAULT_PROFILE], "extra_keys_profile": 0}
OLD_ROW = ["esc", "tab", "shift+tab", "fn", "left", "up", "down", "right", "ctrl+c", "ctrl+d", "ctrl+r", "ctrl+z", "ctrl", "alt"]


class ConfigTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.dt = DeckyTerminal()
        self.path = self.dt.get_config_filename()

    async def asyncTearDown(self):
        if os.path.exists(self.path):
            os.remove(self.path)

    async def test_corrupt_file_falls_back_to_default(self):
        for content in ('{"use_display": tr', "[1, 2]", ""):
            with open(self.path, "w") as f:
                f.write(content)
            self.assertEqual(await self.dt.get_config(), FRESH_CONFIG)

    async def test_concurrent_appends_keep_every_key(self):
        await asyncio.gather(*(self.dt.append_config({"k%d" % i: i}) for i in range(10)))
        with open(self.path) as f:
            config = json.load(f)
        self.assertEqual({k: config[k] for k in config if k.startswith("k")}, {"k%d" % i: i for i in range(10)})
        self.assertFalse(os.path.exists(self.path + ".tmp"))

    async def _load(self, config):
        with open(self.path, "w") as f:
            json.dump(config, f)
        loaded = await self.dt.get_config()
        with open(self.path) as f:
            self.assertEqual(json.load(f), loaded, "the migration is written, so it happens once")
        return loaded

    async def test_new_install_gets_only_the_default_profile(self):
        self.assertEqual(await self.dt.get_config(), FRESH_CONFIG)
        # a setting saved later is not taken for one from before profiles
        await self.dt.append_config({"extra_keys": True})
        self.assertEqual((await self.dt.get_config())["extra_keys_profiles"], [DEFAULT_PROFILE])

    async def test_config_from_before_profiles_gets_a_migrated_profile(self):
        custom = {"label": "wq", "send": ":wq\\r"}
        config = await self._load({"__version__": 1, "extra_keys": True, "extra_keys_nano": True,
                                   "custom_keys": [custom, {"label": 1}, None, "esc"]})
        self.assertEqual(config["extra_keys_profiles"], [
            DEFAULT_PROFILE,
            {"name": "Migrated", "keys": OLD_ROW[:12] + ["ctrl+o", "ctrl+x", "ctrl", "alt", custom]},
        ])
        self.assertEqual(config["extra_keys_profile"], 1)
        self.assertTrue(config["extra_keys"])

    async def test_migrated_profile_drops_tab_keys_that_were_off(self):
        config = await self._load({"__version__": 1, "extra_keys_tab": False})
        self.assertEqual(config["extra_keys_profiles"][1]["keys"], [k for k in OLD_ROW if k not in ("tab", "shift+tab")])

    async def test_config_without_extra_keys_settings_gets_only_default(self):
        config = await self._load({"__version__": 1, "font_size": 14})
        self.assertEqual(config["extra_keys_profiles"], [DEFAULT_PROFILE])
        self.assertEqual(config["font_size"], 14)

    async def test_existing_profiles_are_left_alone(self):
        profiles = [{"name": "Mine", "keys": ["esc"]}]
        config = await self._load({"__version__": 1, "extra_keys_tab": False, "extra_keys_profiles": profiles, "extra_keys_profile": 0})
        self.assertEqual(config["extra_keys_profiles"], profiles)

    async def test_reset_config_drops_every_key(self):
        await self.dt.append_config({"font_size": 14, "custom_keys": [{"label": "q", "send": "q"}]})
        self.assertTrue(await self.dt.reset_config())
        self.assertEqual(await self.dt.get_config(), FRESH_CONFIG)


class LoginEnvTest(unittest.TestCase):
    def test_clean_env(self):
        os.environ["LD_LIBRARY_PATH"] = "/leftover"
        try:
            env = environment.terminal_env(use_display=True)
        finally:
            del os.environ["LD_LIBRARY_PATH"]
        self.assertNotIn("LD_LIBRARY_PATH", env)
        self.assertEqual(env["TERM"], "xterm-256color")
        self.assertEqual(env["DISPLAY"], ":0")
        self.assertTrue(env["LANG"])
        self.assertEqual(env["HOME"], environment.home_dir())
        self.assertNotIn("DISPLAY", environment.terminal_env())

    def test_legacy_env(self):
        service = {k: v for k, v in os.environ.items() if k != "DISPLAY"}
        service.update(LD_LIBRARY_PATH="/leftover", DECKY_TEST_SERVICE_VAR="kept", TMUX_TMPDIR="/elsewhere", TMUX="/tmp/x,1,0")
        with mock.patch.dict(os.environ, service, clear=True):
            env = environment.legacy_env(use_display=True)
            no_display = environment.legacy_env()
        self.assertNotIn("LD_LIBRARY_PATH", env)
        self.assertNotIn("TMUX_TMPDIR", env)
        self.assertNotIn("TMUX", env)
        self.assertEqual(env["DECKY_TEST_SERVICE_VAR"], "kept")
        self.assertEqual(env["TERM"], "xterm-256color")
        self.assertEqual(env["XDG_RUNTIME_DIR"], "/run/user/%d" % os.getuid())
        self.assertEqual(env["DISPLAY"], ":0")
        self.assertNotIn("DISPLAY", no_display)

    def test_shell_command(self):
        self.assertEqual(DeckyTerminal._shell_command("/bin/bash"), ["/bin/bash", "-l"])
        self.assertEqual(DeckyTerminal._shell_command("/bin/bash", login=False), ["/bin/bash"])
        self.assertEqual(DeckyTerminal._shell_command("/usr/bin/python3"), ["/usr/bin/python3"])


class LifecycleTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.dt = DeckyTerminal()

    async def asyncTearDown(self):
        await self.dt.unload()
        path = self.dt.get_config_filename()
        if os.path.exists(path):
            os.remove(path)

    async def test_failed_start_is_not_registered(self):
        with self.assertRaises(OSError):
            await self.dt.create_terminal(cmdline="/nonexistent/shell")
        self.assertEqual(self.dt.get_terminal_ids(), [])

    async def test_create_returns_id_and_unload_stops_all(self):
        await self.dt.append_config({"login_shell": False})
        ids = [await self.dt.create_terminal(cmdline="/bin/sh") for _ in range(2)]
        self.assertEqual(sorted(ids), sorted(self.dt.get_terminal_ids()))
        self.assertEqual(self.dt.get_terminal(ids[0]).command, ["/bin/sh"])
        terminals = list(self.dt.get_terminals().values())

        await self.dt.unload()
        self.assertEqual(self.dt.get_terminal_ids(), [])
        for t in terminals:
            self.assertIsNone(t.master_fd)
            self.assertIsNotNone(t.process.returncode)

    async def test_clean_environment_off_inherits_service_env(self):
        os.environ["DECKY_TEST_SERVICE_VAR"] = "kept"
        try:
            clean = await self.dt._make_terminal("c1ea", ["/bin/sh"], None)
            await self.dt.append_config({"clean_environment": False})
            legacy = await self.dt._make_terminal("1e6a", ["/bin/sh"], None)
        finally:
            del os.environ["DECKY_TEST_SERVICE_VAR"]
        self.assertNotIn("DECKY_TEST_SERVICE_VAR", clean.env)
        self.assertEqual(clean.cwd, environment.home_dir())
        self.assertEqual(legacy.env["DECKY_TEST_SERVICE_VAR"], "kept")
        self.assertEqual(legacy.cwd, os.environ.get("HOME", "/"))

    async def test_bell_emits_only_the_id_unless_disabled(self):
        term = Terminal("t-bell", ["/bin/true"], env={}, cwd="/")
        decky.emitted.clear()
        await self.dt._on_bell(term)
        self.assertEqual(decky.emitted, [("terminal_bell", ("t-bell",))])

        decky.emitted.clear()
        await self.dt.append_config({"bell_notifications": False})
        await self.dt._on_bell(term)
        self.assertEqual(decky.emitted, [])

    async def test_instances_do_not_share_sessions(self):
        await self.dt.create_terminal(cmdline="/bin/sh")
        self.assertEqual(DeckyTerminal().get_terminal_ids(), [])


if __name__ == "__main__":
    unittest.main()


class FontsTest(unittest.IsolatedAsyncioTestCase):
    async def test_lists_monospace_families_once_without_emoji(self):
        outputs = {
            ":spacing=mono": b"DejaVu Sans Mono\nNoto Color Emoji\nHack,Hack Regular\n",
            ":spacing=dual": b"Noto Sans Mono CJK JP,Noto Sans Mono CJK JP Regular\nDejaVu Sans Mono\n",
        }

        async def fake_exec(*args, **kwargs):
            proc = mock.Mock()
            proc.communicate = mock.AsyncMock(return_value=(outputs[args[1]], b""))
            return proc

        with mock.patch("asyncio.create_subprocess_exec", fake_exec):
            fonts = await DeckyTerminal().get_fonts()
        self.assertEqual(fonts, ["DejaVu Sans Mono", "Hack", "Noto Sans Mono CJK JP"])

    async def test_no_fontconfig_gives_an_empty_list(self):
        with mock.patch("asyncio.create_subprocess_exec", mock.AsyncMock(side_effect=FileNotFoundError)):
            self.assertEqual(await DeckyTerminal().get_fonts(), [])

    async def test_a_hanging_fc_list_is_killed_and_skipped(self):
        proc = mock.Mock()
        proc.communicate = mock.AsyncMock(return_value=(b"Hack\n", b""))
        proc.wait = mock.AsyncMock()

        async def fake_exec(*args, **kwargs):
            return proc

        async def timeout(awaitable, _):
            awaitable.close()
            raise asyncio.TimeoutError

        with mock.patch("asyncio.create_subprocess_exec", fake_exec), mock.patch("asyncio.wait_for", timeout):
            self.assertEqual(await DeckyTerminal().get_fonts(), [])
        proc.kill.assert_called()
