import asyncio
import json
import os
import platform
import uuid
from typing import Any, Dict, List, Optional

import decky

from . import environment
from .common import Common
from .terminal import Terminal
from .tmux import Tmux
from .nato import phoneticize

LOGIN_SHELLS = {"sh", "bash", "zsh", "fish", "dash", "ksh", "mksh"}
# running terminals adopted through the terminal API (api_server.py)
MAX_EXTERNAL_TERMINALS = 8


class DeckyTerminal:
    def __init__(self) -> None:
        self._terminal_sessions: Dict[str, Terminal] = dict()
        self._config_lock = asyncio.Lock()
        self.io_server = None
        self.api_server = None
        self._api_lock = asyncio.Lock()
        self.tmux: Optional[Tmux] = None

    # LIFECYCLE =============================================
    async def setup(self):
        await self._setup_tmux()
        await self.sync_api_server()
        try:
            # aiohttp ships with Decky Loader; without it the frontend falls back to Decky events
            from .io_server import IOServer

            server = IOServer(self.get_terminal)
        except Exception as e:
            decky.logger.exception("[terminal][ERROR] I/O server unavailable: %s", e)
            return
        try:
            await server.start()
            self.io_server = server
        except Exception as e:
            decky.logger.exception("[terminal][ERROR] I/O server failed to start: %s", e)
            # release a half-started runner (setup() succeeded, bind failed)
            await server.stop()

    async def sync_api_server(self):
        """Start or stop the terminal API to match the external_api setting."""
        async with self._api_lock:
            wanted = (await self.get_config()).get("external_api", False) is True
            if wanted and self.api_server is None:
                from .api_server import APIServer

                server = APIServer(self.adopt_terminal, self.list_terminals)
                try:
                    await server.start()
                    self.api_server = server
                except Exception as e:
                    decky.logger.exception("[terminal][ERROR] terminal API failed to start: %s", e)
                    await server.stop()
            elif not wanted and self.api_server is not None:
                # adopted terminals stay; only new attaches stop
                server, self.api_server = self.api_server, None
                await server.stop()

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

    def get_io_endpoint(self) -> Optional[dict]:
        return self.io_server.endpoint() if self.io_server is not None else None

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
        server, self.io_server = self.io_server, None
        if server is not None:
            await server.stop()

    async def uninstall(self, cleanup_delay: float = 60):
        # Decky also calls this before every update: keep the sessions and let a
        # detached watchdog end them only if the plugin is really gone.
        await self.unload()
        if self.tmux is not None and Tmux.server_exists():
            self.tmux.schedule_cleanup_if_removed(decky.DECKY_PLUGIN_DIR, cleanup_delay)

    # GET_FETCH =============================================
    def is_running(self):
        # Deprecated
        return True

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

    # CONFIG ================================================
    def get_config_filename(self) -> str:
        return os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "config.json")

    async def get_config(self) -> dict:
        config = await self._get_config()
        if config is None:
            config = dict(
                __version__=1,
            )
            await self._write_config(config)

        return config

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

    async def set_default_shell(self, shell: str) -> bool:
        return await self.append_config(dict(default_shell=shell))
    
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

    async def _make_terminal(self, terminal_id: str, command: List[str], tmux: Optional[Tmux], title: str = "") -> Terminal:
        config = await self.get_config()
        return Terminal(
            terminal_id,
            command,
            env=environment.terminal_env(use_display=config.get("use_display") is True),
            cwd=environment.home_dir(),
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
        return terminal_id

    def list_terminals(self) -> List[dict]:
        return [dict(id=i, title=t.title, external=t.external) for i, t in self._terminal_sessions.items()]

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

    def set_terminal_title(self, terminal_id, title):
        term = self.get_terminal(terminal_id)
        if term is not None:
            term.title = title

    def get_terminals(self) -> Dict[str, Terminal]:
        return self._terminal_sessions
