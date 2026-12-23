import asyncio
import json
import os
import platform
import shutil
import uuid
from typing import Any, Dict, List, Optional, Tuple

import decky

from . import cli, environment
from .common import Common
from .terminal import Terminal
from .tmux import Tmux
from .nato import phoneticize

LOGIN_SHELLS = {"sh", "bash", "zsh", "fish", "dash", "ksh", "mksh"}
# running terminals adopted through the terminal API (api_server.py)
MAX_EXTERNAL_TERMINALS = 8
# of a terminal made through the API
MAX_TITLE = 128


# the Default extra-keys profile: what Steam's on-screen keyboard has no key for
DEFAULT_EXTRA_KEYS = ("esc", "tab", "ctrl", "alt", "left", "up", "down", "right")
# settings from before profiles; a config with any of them gets a "Migrated" profile
LEGACY_EXTRA_KEYS_SETTINGS = ("extra_keys", "extra_keys_tab", "extra_keys_nano", "custom_keys")

class DeckyTerminal:
    def __init__(self) -> None:
        self._terminal_sessions: Dict[str, Terminal] = dict()
        self._config_lock = asyncio.Lock()
        self.api_server = None
        self._api_lock = asyncio.Lock()
        self.tmux: Optional[Tmux] = None

    # LIFECYCLE =============================================
    async def setup(self):
        await self._setup_tmux()
        await self.sync_api_server()

    async def sync_api_server(self):
        """Start or stop the terminal API to match the external_api setting."""
        async with self._api_lock:
            wanted = (await self.get_config()).get("external_api", False) is True
            if wanted and self.api_server is None:
                from .api_server import APIServer

                server = APIServer(self)
                try:
                    await server.start()
                    self.api_server = server
                    cli.install(server.path)
                except Exception as e:
                    decky.logger.exception("[terminal][ERROR] terminal API failed to start: %s", e)
                    await server.stop()
            elif not wanted and self.api_server is not None:
                # adopted terminals stay; only new attaches stop
                server, self.api_server = self.api_server, None
                await server.stop()
                cli.uninstall()

    async def _setup_tmux(self):
        self.tmux = Tmux.detect(decky.DECKY_PLUGIN_RUNTIME_DIR)
        if self.tmux is None:
            return
        try:
            self.tmux.write_config()
            # also restored with the toggle off, so turning it off doesn't orphan running sessions
            if (await self.get_config()).get("persistent_sessions", False) or Tmux.server_exists():
                await self.restore_sessions()
        except Exception as e:
            decky.logger.exception("[terminal][ERROR] tmux setup failed: %s", e)

    async def restore_sessions(self):
        for session in await self.tmux.list_sessions():
            terminal_id = session["id"]
            if terminal_id in self._terminal_sessions:
                continue
            terminal = await self._make_terminal(terminal_id, [], self.tmux, session.get("title") or "")
            try:
                await terminal.start(create_session=False)
                self._terminal_sessions[terminal_id] = terminal
                decky.logger.info("[terminal][%s] restored tmux session", terminal_id)
            except Exception as e:
                decky.logger.exception("[terminal][%s] restoring tmux session failed: %s", terminal_id, e)

    async def unload(self):
        # API first: an attach during the shutdown below would leak its terminal
        async with self._api_lock:
            server, self.api_server = self.api_server, None
            if server is not None:
                await server.stop()
        # persistent sessions are only detached and keep running
        terminals = list(self._terminal_sessions.values())
        self._terminal_sessions.clear()
        await asyncio.gather(*(t.shutdown(kill_session=False) for t in terminals), return_exceptions=True)

    async def uninstall(self, cleanup_delay: float = 60):
        # Decky also calls this before every update: keep the sessions and let a
        # detached watchdog end them only if the plugin is really gone.
        await self.unload()
        cli.uninstall()
        if self.tmux is not None and Tmux.server_exists():
            self.tmux.schedule_cleanup_if_removed(decky.DECKY_PLUGIN_DIR, cleanup_delay)

    # GET_SHELL =============================================
    async def get_shells(self) -> List[str]:
        if platform.system() == "Windows":
            return ["powershell", "cmd"]
        else:
            data = await Common.read_file("/etc/shells")
            if data is not None:
                shells = [line.strip() for line in data.splitlines()]
                shells = [s for s in shells if s.startswith("/") and os.access(s, os.X_OK)]
                if shells:
                    return list(dict.fromkeys(shells))

            return ["/bin/sh"]

    # GET_FONTS =============================================
    async def get_fonts(self) -> List[str]:
        # monospace (and CJK dual-width) families fontconfig knows, including the user's own fonts
        env = dict(os.environ, HOME=decky.DECKY_USER_HOME)
        families = set()
        for spacing in ("mono", "dual"):
            try:
                proc = await asyncio.create_subprocess_exec(
                    "fc-list", f":spacing={spacing}", "family",
                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, env=env,
                )
            except OSError:
                return []
            try:
                # fc-list rebuilds its cache on first use, which can take a while; don't hang the call
                out, _ = await asyncio.wait_for(proc.communicate(), 15)
            except asyncio.TimeoutError:
                proc.kill()
                await proc.wait()
                continue
            for line in out.decode(errors="replace").splitlines():
                # localized names follow the first one, comma-separated
                name = line.split(",")[0].strip()
                if name and "emoji" not in name.lower():
                    families.add(name)
        return sorted(families, key=str.lower)

    # CONFIG ================================================
    def get_config_filename(self) -> str:
        return os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "config.json")

    async def get_config(self) -> dict:
        async with self._config_lock:
            config = await self._get_config()
            created = config is None
            if created:
                config = dict(
                    __version__=1,
                )
            if self._add_extra_keys_profiles(config) or created:
                await self._write_config(config)

        return config

    @staticmethod
    def _add_extra_keys_profiles(config: dict) -> bool:
        # Once, on the first load after the update: every config gets the Default profile, and one
        # from before profiles also a "Migrated" profile with the row its old settings showed.
        if "extra_keys_profiles" in config:
            return False
        profiles = [dict(name="Default", keys=list(DEFAULT_EXTRA_KEYS))]
        active = 0
        if any(key in config for key in LEGACY_EXTRA_KEYS_SETTINGS):
            keys = ["esc"]
            if config.get("extra_keys_tab", True) is not False:
                keys += ["tab", "shift+tab"]
            keys += ["fn", "left", "up", "down", "right", "ctrl+c", "ctrl+d", "ctrl+r", "ctrl+z"]
            if config.get("extra_keys_nano") is True:
                keys += ["ctrl+o", "ctrl+x"]
            keys += ["ctrl", "alt"]
            custom = config.get("custom_keys")
            if isinstance(custom, list):
                keys += [k for k in custom if isinstance(k, dict) and isinstance(k.get("label"), str) and isinstance(k.get("send"), str)]
            profiles.append(dict(name="Migrated", keys=keys))
            active = 1
        config["extra_keys_profiles"] = profiles
        config["extra_keys_profile"] = active
        return True

    async def append_config(self, new_config: Dict[str, Any]) -> bool:
        # concurrent read-modify-write would drop one caller's keys
        async with self._config_lock:
            prev_config = await self._get_config()
            if prev_config is None:
                prev_config = dict(
                    __version__=1,
                )

            config = Common.merge_dict(prev_config, new_config)
            result = await self._write_config(config)
        # applied live, so the toggle needs no plugin reload
        await self.sync_api_server()
        return result

    async def reset_config(self) -> bool:
        async with self._config_lock:
            result = await self._write_config(dict(__version__=1))
        await self.sync_api_server()
        return result

    async def get_default_shell(self) -> str:
        config = await self.get_config()
        shell = config.get("default_shell")
        if shell and os.access(shell, os.X_OK):
            return shell

        # the user's login shell (bash on SteamOS) reads ~/.bashrc, unlike /bin/sh
        login = environment.login_shell()
        if login:
            return login

        shells = await self.get_shells()
        return "/bin/bash" if "/bin/bash" in shells else shells[0]

    # SUBSCRIPTION ============================================
    async def subscribe(self, terminal_id: str) -> bool:
        term = self.get_terminal(terminal_id)         
        if term is not None:
            return term.subscribe()
        
        return False

    async def unsubscribe(self, terminal_id: str) -> bool:
        term = self.get_terminal(terminal_id)         
        if term is not None:
            return term.unsubscribe()
        
        return True

    # CONFIG - INTERNAL =======================================
    async def _get_config(self) -> Optional[dict]:
        try:
            data = await Common.read_file(self.get_config_filename())
            if data is None:
                raise IOError()

            config = json.loads(data)
            return config if isinstance(config, dict) else None
        except (IOError, ValueError):
            return None

    async def _write_config(self, config: dict) -> bool:
        return await Common.write_file(self.get_config_filename(), json.dumps(config))

    # TERMINAL CREATION =====================================
    @staticmethod
    def _shell_command(shell: str, login: bool = True) -> List[str]:
        if login and os.path.basename(shell) in LOGIN_SHELLS:
            return [shell, "-l"]
        return [shell]

    async def create_terminal(self, terminal_id: str = None, cmdline: Optional[str] = None) -> str:
        config = await self.get_config()
        if cmdline is None:
            cmdline = await self.get_default_shell()

        if terminal_id is None:
            terminal_id = str(uuid.uuid4())

        if self._terminal_sessions.get(terminal_id) is None:
            # read per terminal, so the toggle applies without a plugin reload
            tmux = self.tmux if config.get("persistent_sessions", False) is True else None
            terminal = await self._make_terminal(
                terminal_id,
                self._shell_command(cmdline, config.get("login_shell", True) is not False),
                tmux,
            )
            # registered only once started, so a failed start leaves nothing behind
            await terminal.start()
            self._terminal_sessions[terminal_id] = terminal

        return terminal_id

    async def spawn_terminal(
        self, command: List[str], cwd: str = "", title: str = "", size: Optional[Tuple[int, int]] = None
    ) -> str:
        """Run a command, or the default shell, in a new terminal (terminal API)."""
        if not command:
            command = self._shell_command(
                await self.get_default_shell(), (await self.get_config()).get("login_shell", True) is not False
            )
        elif not title:
            title = " ".join(command)
        if cwd and not (os.path.isabs(cwd) and os.path.isdir(cwd)):
            raise ValueError("no such directory: %s" % cwd)
        tmux = self.tmux if (await self.get_config()).get("persistent_sessions", False) is True else None
        terminal_id = str(uuid.uuid4())
        terminal = await self._make_terminal(terminal_id, command, tmux, title[:MAX_TITLE])
        # tmux would start the session and only then fail
        if "/" not in command[0] and shutil.which(command[0], path=terminal.env.get("PATH")) is None:
            raise ValueError("command not found: %s" % command[0])
        if cwd:
            terminal.cwd = cwd
        if size is not None:
            terminal.set_size(*size)
        await terminal.start()
        self._terminal_sessions[terminal_id] = terminal
        await decky.emit("terminals_changed")
        return terminal_id

    async def _make_terminal(self, terminal_id: str, command: List[str], tmux: Optional[Tmux], title: str = "") -> Terminal:
        config = await self.get_config()
        clean = config.get("clean_environment", True) is not False
        use_display = config.get("use_display") is True
        env = environment.terminal_env(use_display=use_display) if clean else environment.legacy_env(use_display)
        return Terminal(
            terminal_id,
            command,
            env=env,
            cwd=environment.home_dir() if clean else os.environ.get("HOME", "/"),
            tmux=tmux,
            title=title or phoneticize(terminal_id[0:4]),
            on_bell=self._on_bell,
        )

    async def adopt_terminal(self, master_fd: int, title: str = "", peer_pid: Optional[int] = None) -> str:
        """Show another process's pty master; on success the terminal owns the fd."""
        running = sum(1 for t in self._terminal_sessions.values() if t.external and not t.completed)
        if running >= MAX_EXTERNAL_TERMINALS:
            raise ValueError("too many external terminals")
        terminal_id = str(uuid.uuid4())
        terminal = Terminal(
            terminal_id,
            [],
            env={},
            cwd="/",
            title=title or phoneticize(terminal_id[0:4]),
            on_bell=self._on_bell,
        )
        await terminal.adopt(master_fd, peer_pid)
        self._terminal_sessions[terminal_id] = terminal
        await decky.emit("terminals_changed")
        return terminal_id

    async def remove_terminal(self, terminal_id: str):
        terminal = self._terminal_sessions.pop(terminal_id, None)
        if terminal is not None:
            await terminal.shutdown()

    async def _on_bell(self, terminal: Terminal):
        config = await self.get_config()
        if config.get("bell_notifications", True) is False:
            return
        # id only: the title is fetched with get_terminal, so no terminal content lands in event logs
        await decky.emit("terminal_bell", terminal.id)

    def get_terminal(self, terminal_id) -> Optional[Terminal]:
        return self._terminal_sessions.get(terminal_id)

    def get_terminal_ids(self) -> List[str]:
        return list(self._terminal_sessions.keys())

    def get_terminals(self) -> Dict[str, Terminal]:
        return self._terminal_sessions
