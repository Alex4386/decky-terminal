// Renders one real page from src/ with the fake Decky backend, picked by the URL:
//   ?page=settings|extrakeys|acknowledgement|terminal|panel
//   &config=<url-encoded JSON merged into config.json>
//   &terminal=running|exited|missing   (page=terminal)
//   &useparams=missing                (page=terminal: @decky/ui without useParams)
//   &dfl=4|5                          (@decky/ui of Decky Loader 3 or 4, default 5)
//   &navigation=missing               (Navigation is empty)
//   &fullscreen=1                      (page=terminal: press the fullscreen button once loaded)
import "./globals";
import { createRoot } from "react-dom/client";
import { backend, emit, harness } from "./mocks/decky-api";
import { DialogButton, Focusable, NO_USE_PARAMS, setInitialSidebarPage, setRouteParams, staticClasses } from "./mocks/decky-ui";
import { FaArrowLeft } from "react-icons/fa";
import { navigateToTerminal } from "../src/common/route";
import Settings from "../src/pages/Settings";
import Terminal from "../src/pages/Terminal";
import SidePanel, { TitleView } from "../src/panel";

const params = new URLSearchParams(location.search);
const page = params.get('page') ?? 'settings';

// Fixed fonts for the terminal so glyph widths don't depend on what the machine prefers (see docs/ai/testing.md)
backend.config = {
  font_family: 'DejaVu Sans Mono, WenQuanYi Zen Hei Mono, Noto Color Emoji',
  // a config from before profiles: its keys must turn into the first profile
  ...(page === 'extrakeys' ? { custom_keys: [{ label: 'q!', send: ':q!\\r' }, { label: 'tmux', send: '^B' }] } : {}),
  ...JSON.parse(params.get('config') ?? '{}'),
};

const state = params.get('terminal') ?? 'running';
backend.terminals = page === 'panel'
  ? [
    { id: 'term-1', title: 'bash', is_started: true, is_completed: true, exitcode: 0 },
    { id: 'api-1', title: 'build log', is_started: true, is_completed: false, external: true },
  ]
  : state === 'missing' ? [] : [
    { id: 'term-1', title: 'deck@steamdeck: ~', is_started: true, is_completed: state === 'exited', ...(state === 'exited' ? { exitcode: 0 } : {}) },
  ];
setRouteParams({ id: 'term-1' });
if (NO_USE_PARAMS) history.replaceState(null, '', '/terminals/term-1');
setInitialSidebarPage(page === 'extrakeys' ? 1 : page === 'acknowledgement' ? 2 : 0);
document.body.dataset.page = page;

const view = page === 'terminal' ? <Terminal />
  : page === 'panel'
    ? <div className="dt-QuickAccess">
      {/* the loader's PluginView: its TitleView (back button, then the plugin's titleView) over the content */}
      <Focusable className={staticClasses.Title} style={{ display: 'flex', paddingRight: '16px', position: 'sticky', top: '0px' }}>
        <DialogButton style={{ height: '28px', width: '40px', minWidth: 0, padding: '10px 12px' }}>
          <FaArrowLeft style={{ marginTop: '-4px', display: 'block' }} />
        </DialogButton>
        <TitleView />
      </Focusable>
      <div style={{ paddingTop: '16px' }}><SidePanel /></div>
    </div>
    : <Settings />;

// backend: tests change terminals/config mid-run (e.g. remove the open terminal)
(window as any).__harness = Object.assign(harness, { emit, backend, navigateToTerminal });
createRoot(document.getElementById('root')!).render(view);
harness.ready = true;

if (page === 'terminal' && params.get('fullscreen') === '1') {
  const press = () => {
    const button = document.querySelector<HTMLElement>('[data-testid="terminal-fullscreen"]');
    // the page ignores the button until the terminal is connected
    if (button && harness.calls.some(([route]) => route === 'send_terminal_buffer')) setTimeout(() => button.click(), 50);
    else setTimeout(press, 20);
  };
  press();
}
