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
from .nato import phoneticize

LOGIN_SHELLS = {"sh", "bash", "zsh", "fish", "dash", "ksh", "mksh"}


class DeckyTerminal:
    def __init__(self) -> None:
        self._terminal_sessions: Dict[str, Terminal] = dict()
        self._config_lock = asyncio.Lock()
        self.io_server = None

    # LIFECYCLE =============================================
    async def setup(self):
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

    def get_io_endpoint(self) -> Optional[dict]:
        return self.io_server.endpoint() if self.io_server is not None else None

    async def unload(self):
        await self._kill_all_terminals()
        server, self.io_server = self.io_server, None
        if server is not None:
            await server.stop()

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
            return await self._write_config(config)

    async def reset_config(self) -> bool:
        async with self._config_lock:
            return await self._write_config(dict(__version__=1))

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
            terminal = Terminal(
                terminal_id,
                self._shell_command(cmdline, config.get("login_shell", True) is not False),
                env=environment.terminal_env(use_display=config.get("use_display") is True),
                cwd=environment.home_dir(),
                title=phoneticize(terminal_id[0:4]),
                on_bell=self._on_bell,
            )
            # registered only once started, so a failed start leaves nothing behind
            await terminal.start()
            self._terminal_sessions[terminal_id] = terminal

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

    def set_terminal_title(self, terminal_id, title):
        term = self.get_terminal(terminal_id)
        if term is not None:
            term.title = title

    def get_terminals(self) -> Dict[str, Terminal]:
        return self._terminal_sessions

    # TERMINAL CONTROL ======================================
    async def _kill_all_terminals(self):
        terminals = list(self._terminal_sessions.values())
        self._terminal_sessions.clear()
        await asyncio.gather(*(t.shutdown() for t in terminals), return_exceptions=True)
