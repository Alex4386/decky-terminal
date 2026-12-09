import {
  definePlugin,
  staticClasses,
} from "@decky/ui";
import { call, addEventListener, removeEventListener, toaster } from "@decky/api";
import { FaTerminal } from "react-icons/fa";
import { isTerminalFocused } from "./common/focus";
import { navigateToTerminal } from "./common/route";
import { registerRoutes, unregisterRoutes } from "./routes";
import SidePanel from "./panel";

// The backend sends only the id (rate-limited, and only if bell_notifications is on);
// the title is fetched here so it never lands in event logs.
const onTerminalBell = async (id: string) => {
  if (isTerminalFocused(id)) return;
  const terminal = await call<[string], { title?: string } | null>("get_terminal", id);
  if (!terminal) return;
  toaster.toast({
    title: terminal.title || "Decky Terminal",
    body: "Bell rang in terminal",
    icon: <FaTerminal />,
    onClick: () => navigateToTerminal(id),
  });
};

export default definePlugin(() => {
  registerRoutes();
  addEventListener<[string]>("terminal_bell", onTerminalBell);

  return {
    name: "Decky Terminal",
    title: <div className={staticClasses.Title}>Decky Terminal</div>,
    content: <SidePanel />,
    icon: <FaTerminal />,
    onDismount() {
      unregisterRoutes();
      removeEventListener("terminal_bell", onTerminalBell);
    },
  };
});
