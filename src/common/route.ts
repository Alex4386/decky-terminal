import { Router, findModuleExport, useParams } from "@decky/ui";
import { Context, createContext, useContext, useRef } from "react";

// @decky/ui derives `useParams` by regex-matching Steam's minified React Router,
// so it can be `undefined` on some Steam Client builds (see issue #24).
// Remember the last terminal we navigated to as a fallback for that case.
let lastTerminalId: string | undefined;

export const navigateToTerminal = (id: string) => {
  lastTerminalId = id;
  Router.Navigate("/terminals/" + id);
};

export const parseTerminalIdFromPath = (pathname: string | undefined): string | undefined => {
  const match = pathname?.match(/\/terminals\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
};

// Game Mode routes in memory, so window.location stays at /library/home there.
// Steam's Router context is found by displayName; if Steam renames it the context
// is null and callers fall back.
const RouterContext = (findModuleExport?.((v: any) => v?.displayName === "Router" && v.Provider && v.Consumer)
  ?? createContext(null)) as Context<any>;

// Returns a getter for Steam's current route path, safe to call from event listeners.
export const useRouterPath = (): (() => string | undefined) => {
  const router = useContext(RouterContext);
  const ref = useRef(router);
  ref.current = router;
  return () => {
    // history v4 updates history.location in place; location alone is a render-time snapshot
    const path = ref.current?.history?.location?.pathname ?? ref.current?.location?.pathname;
    return typeof path === "string" ? path : undefined;
  };
};

const hasUseParams = typeof useParams === "function";

export const useTerminalId = (): string | undefined => {
  // `hasUseParams` is constant for the lifetime of the module, so hook order is stable.
  const params = hasUseParams ? (useParams() as { id?: string } | undefined) : undefined;
  const routerPath = useRouterPath();
  return params?.id ?? parseTerminalIdFromPath(routerPath()) ?? parseTerminalIdFromPath(window.location.pathname) ?? lastTerminalId;
};
