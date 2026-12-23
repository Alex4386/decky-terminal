import { Focusable, GamepadButton, GamepadEvent } from "@decky/ui";
import { call } from "@decky/api";
import { FC, ReactNode, useEffect, useRef, useState } from "react";
import { FaCog, FaPlus } from "react-icons/fa";
import { navigate, navigateToTerminal } from "./route";

interface TerminalInfo {
  id: string;
  title?: string;
  pid?: number;
  peer_pid?: number;
  exitcode?: number;
  is_completed: boolean;
}

interface Props {
  id: string;
  size: { cols: number; rows: number } | undefined;
  closing: boolean;
  // false: the menu is leaving this page, so the terminal must not take focus
  onClose: (refocus?: boolean) => void;
}

// Values from Steam's own main menu (Big Picture), which slides in from the left the same way
const WIDTH = 240;
// Steam's header and footer bars stay above it, as they do over the main menu
const STEAM_BAR = 40;
const EASE = 'cubic-bezier(0.16, 0.86, 0.43, 0.99)';
const CSS = `
@keyframes dt-drawer-in { from { transform: translateX(-100%); } to { transform: translateX(0); } }
@keyframes dt-drawer-out { from { transform: translateX(0); } to { transform: translateX(-100%); } }
@keyframes dt-scrim-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes dt-scrim-out { from { opacity: 1; } to { opacity: 0; } }
.dt-drawer-row { display: flex; align-items: center; gap: 16px; height: 48px; padding: 0 24px; box-sizing: border-box;
  color: rgb(185, 190, 196); font-size: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  border-left: 4px solid transparent; cursor: pointer; }
.dt-drawer-row.dt-current { color: white; }
.dt-drawer-row.dt-focus, .dt-drawer-row:hover { background: rgba(61, 68, 80, 0.9); color: white; border-left-color: rgb(26, 159, 255); }
`;
export const DRAWER_ANIMATION_MS = 300;

const Row: FC<{ current?: boolean; onActivate: () => void; autoFocus?: boolean; children: ReactNode }> =
  ({ current, onActivate, autoFocus, children }) =>
    <Focusable
      className={'dt-drawer-row' + (current ? ' dt-current' : '')}
      focusClassName="dt-focus"
      noFocusRing
      onActivate={onActivate}
      onClick={onActivate}
      {...{ autoFocus }}
    >{children}</Focusable>;

const Info: FC<{ label: string; children: ReactNode }> = ({ label, children }) =>
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', fontSize: '14px', lineHeight: '22px' }}>
    <span style={{ color: 'rgb(139, 146, 156)' }}>{label}</span>
    <span style={{ color: 'white', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{children}</span>
  </div>;

const TerminalDrawer: FC<Props> = ({ id, size, closing, onClose }) => {
  const [terminals, setTerminals] = useState<TerminalInfo[]>([]);
  const creating = useRef(false);

  useEffect(() => {
    call<[], TerminalInfo[]>("get_terminals").then(setTerminals).catch((e) => console.error('get_terminals failed', e));
  }, [id]);

  const current = terminals.find((t) => t.id === id);
  const pid = current?.pid ?? current?.peer_pid;

  const open = (terminalId: string) => {
    onClose(terminalId === id);
    if (terminalId !== id) navigateToTerminal(terminalId);
  };
  const newTerminal = async () => {
    // one terminal per press, even if Steam reports the press twice
    if (creating.current) return;
    creating.current = true;
    try {
      const created = await call<[], string | null>("create_terminal");
      if (created) open(created);
    } catch (e) {
      console.error('create_terminal failed', e);
    } finally {
      creating.current = false;
    }
  };

  // the drawer is modal: D-pad right must not move focus onto the terminal behind it
  const onDirection = (evt: GamepadEvent) => {
    if (evt.detail.button === GamepadButton.DIR_RIGHT) evt.preventDefault();
  };

  const animation = (name: string) => `${name}-${closing ? 'out' : 'in'} ${DRAWER_ANIMATION_MS}ms ${EASE} forwards`;

  return <>
    <style>{CSS}</style>
    <div
      onClick={() => onClose()}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0, 0, 0, 0.7)', backdropFilter: 'blur(8px)', animation: animation('dt-scrim') }}
    />
    <Focusable
      data-testid="terminal-menu-drawer"
      onGamepadDirection={onDirection}
      style={{
        position: 'fixed', top: STEAM_BAR, bottom: STEAM_BAR, left: 0, width: WIDTH, zIndex: 1001,
        background: 'rgb(14, 20, 27)', display: 'flex', flexDirection: 'column',
        paddingTop: '1rem', boxSizing: 'border-box', animation: animation('dt-drawer'),
      }}
    >
      <div style={{ padding: '0 28px 16px' }}>
        <div style={{ fontSize: '18px', fontWeight: 'bold', color: 'white', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: '8px' }}>
          {current?.title ?? id}
        </div>
        {current && <Info label="Status">{current.is_completed ? `Exited (${current.exitcode ?? 'unknown'})` : 'Running'}</Info>}
        {pid !== undefined && <Info label="PID">{pid}</Info>}
        {size && <Info label="Size">{size.cols}×{size.rows}</Info>}
      </div>
      <Focusable style={{ flexGrow: 1, overflowY: 'auto' }}>
        {terminals.map((t) =>
          <Row key={t.id} current={t.id === id} autoFocus={t.id === id} onActivate={() => open(t.id)}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: t.is_completed ? 'line-through' : undefined }}>
              {t.title ?? t.id}
            </span>
          </Row>
        )}
      </Focusable>
      <Focusable style={{ paddingBottom: '1rem' }}>
        <Row onActivate={newTerminal}><FaPlus /><span>Add Terminal</span></Row>
        <Row onActivate={() => { onClose(false); navigate("/decky-terminal/settings"); }}><FaCog /><span>Settings</span></Row>
      </Focusable>
    </Focusable>
  </>;
};

export default TerminalDrawer;
