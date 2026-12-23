import { Navigation, Router, findModuleExport, findVar, useParams } from "@decky/ui";
import { Context, createContext, useContext, useEffect, useReducer, useRef } from "react";

// @decky/ui derives `useParams` by regex-matching Steam's minified React Router,
// so it can be `undefined` on some Steam Client builds (see issue #24).
// Remember the last terminal we navigated to as a fallback for that case.
let lastTerminalId: string | undefined;
// Without useParams and the Router context nothing re-renders an open page for the next terminal.
const openPages = new Set<() => void>();

// Navigation is the stock API on Loader 3 and 4. @decky/ui leaves it empty when its setup
// fails, so the Steam-internal Router is only a fallback (issue #27).
type Nav = Partial<Pick<typeof Navigation, 'Navigate' | 'CloseSideMenus'>> | undefined;
const nav = (): Nav => (Navigation as Nav)?.Navigate ? Navigation : Router;
export const navigate = (path: string) => nav()?.Navigate?.(path);
// call after navigate(): Big Picture can hide the new page otherwise
export const closeSideMenus = () => nav()?.CloseSideMenus?.();

export const navigateToTerminal = (id: string) => {
  lastTerminalId = id;
  navigate("/terminals/" + id);
  // a tick later, so the pages read the new path
  setTimeout(() => openPages.forEach((update) => update()), 0);
};

export const parseTerminalIdFromPath = (pathname: string | undefined): string | undefined => {
  const match = pathname?.match(/\/terminals\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
};

// Game Mode routes in memory, so window.location stays at /library/home there.
// Steam's Router context is found by displayName; if Steam renames it the context
// is null and callers fall back.
const isRouterContext = (v: any) => v?.displayName === "Router" && v.Provider && v.Consumer;
// findVar (@decky/ui 5, Loader 4) also sees non-exported module variables of the ES-module client
const RouterContext = (findModuleExport?.(isRouterContext) ?? findVar?.(isRouterContext)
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
  const [, update] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    openPages.add(update);
    return () => { openPages.delete(update); };
  }, []);
  return params?.id ?? parseTerminalIdFromPath(routerPath()) ?? parseTerminalIdFromPath(window.location.pathname) ?? lastTerminalId;
};
