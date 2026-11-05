import { Router, useParams } from "@decky/ui";

// @decky/ui derives `useParams` by regex-matching Steam's minified React Router,
// so it can be `undefined` on some Steam Client builds (see issue #24).
// Remember the last terminal we navigated to as a fallback for that case.
let lastTerminalId: string | undefined;

export const navigateToTerminal = (id: string) => {
  lastTerminalId = id;
  Router.Navigate("/terminals/" + id);
};

const parseTerminalIdFromPath = (): string | undefined => {
  const match = window.location.pathname.match(/\/terminals\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
};

const hasUseParams = typeof useParams === "function";

export const useTerminalId = (): string | undefined => {
  // `hasUseParams` is constant for the lifetime of the module, so hook order is stable.
  const params = hasUseParams ? (useParams() as { id?: string } | undefined) : undefined;
  return params?.id ?? parseTerminalIdFromPath() ?? lastTerminalId;
};
