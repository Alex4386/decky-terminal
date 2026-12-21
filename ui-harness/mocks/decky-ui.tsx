// Browser stand-in for @decky/ui: every export src/ uses, as plain DOM styled
// like Game Mode (ui-harness/steam.css). Props follow the real components.
import { Component, ReactElement, ReactNode, cloneElement, useState } from "react";
import { createRoot } from "react-dom/client";

type AnyProps = Record<string, any>;

// Steam-only props a DOM element would warn about
const STEAM_PROPS = [
  'onGamepadDirection', 'onGamepadFocus', 'onGamepadBlur', 'onOKButton', 'onCancelButton', 'onSecondaryButton',
  'onOptionsButton', 'onOKActionDescription', 'onCancelActionDescription', 'noFocusRing', 'focusWithinClassName',
  'flow-children', 'focusClassName', 'onActivate', 'onMenuButton', 'onMenuActionDescription', 'bottomSeparator',
  'highlightOnFocus', 'childrenLayout', 'childrenContainerWidth', 'focusable', 'autoFocus', 'preferredFocus',
];
const domProps = (props: AnyProps): AnyProps => {
  const out: AnyProps = {};
  for (const [k, v] of Object.entries(props)) if (!STEAM_PROPS.includes(k)) out[k] = v;
  return out;
};

export enum GamepadButton {
  INVALID = 0, OK = 1, CANCEL = 2, SECONDARY = 3, OPTIONS = 4, BUMPER_LEFT = 5, BUMPER_RIGHT = 6,
  TRIGGER_LEFT = 7, TRIGGER_RIGHT = 8, DIR_UP = 9, DIR_DOWN = 10, DIR_LEFT = 11, DIR_RIGHT = 12,
  SELECT = 13, START = 14, LSTICK_CLICK = 15, RSTICK_CLICK = 16, LSTICK_TOUCH = 17, RSTICK_TOUCH = 18,
  LPAD_TOUCH = 19, LPAD_CLICK = 20, RPAD_TOUCH = 21, RPAD_CLICK = 22,
}
export type GamepadEvent = CustomEvent<{ button: GamepadButton; is_repeat?: boolean; source?: number }>;

// ?dfl=4|5: the @decky/ui the loader injects as window.DFL. Loader 3 (old Steam client)
// ships 4.x, Loader 4 (ES-module Steam client) 5.x; the UI tests run both.
const query = new URLSearchParams(location.search);
const DFL = query.get('dfl') === '4' ? 4 : 5;

// Steam's class modules, hashed there (quickaccesscontrols_Text_1hJkB); styled in steam.css.
// 5.x reads them from a static table that has no staticClasses.Text/Label/PanelSectionTitle.
const classMap = (module: string, keys: string[]) => Object.fromEntries(keys.map((k) => [k, `${module}_${k}`])) as Record<string, string>;
export const staticClasses = classMap('quickaccessmenu', DFL === 4 ? ['Title', 'Text', 'Label', 'PanelSectionTitle', 'PanelSection'] : ['Title']);
export const quickAccessControlsClasses = classMap('quickaccesscontrols', ['PanelSection', 'PanelSectionTitle', 'Text', 'PanelSectionRow', 'Label']);

export const Focusable = (props: AnyProps) => <div {...domProps(props)} />;

export const DialogButton = ({ className, ...props }: AnyProps) =>
  <button type="button" className={`dt-DialogButton ${className ?? ''}`} {...domProps(props)} />;

export const Field = ({ label, description, children, bottomSeparator, childrenLayout, className, style }: AnyProps) =>
  <div className={`dt-Field ${bottomSeparator === 'none' ? '' : 'dt-Field-separator'} ${className ?? ''}`} style={style}>
    {label && <div className="dt-FieldLabel">{label}</div>}
    <div className={childrenLayout === 'below' ? '' : 'dt-FieldChildren'}>{children}</div>
    {description && <div className="dt-FieldDescription">{description}</div>}
  </div>;

export const PanelSection = ({ title, children }: AnyProps) =>
  <div className={quickAccessControlsClasses.PanelSection}>
    {title && <div className={quickAccessControlsClasses.PanelSectionTitle}>{title}</div>}
    {children}
  </div>;

export const PanelSectionRow = ({ children }: AnyProps) => <div className={quickAccessControlsClasses.PanelSectionRow}>{children}</div>;

// Class component like Steam's: Terminal.tsx reads the input through `ref.m_elInput`.
export class TextField extends Component<AnyProps> {
  m_elInput: HTMLInputElement | null = null;
  render() {
    const { label, description, style, className, mustBeNumeric, onClick, ...rest } = this.props;
    return <div className={`dt-TextField ${className ?? ''}`} style={style}>
      {label && <div className="dt-FieldLabel">{label}</div>}
      <input
        {...domProps(rest)}
        ref={(el) => { this.m_elInput = el; }}
        inputMode={mustBeNumeric ? 'numeric' : undefined}
        onClick={onClick}
        className="dt-TextInput" />
      {description && <div className="dt-FieldDescription">{description}</div>}
    </div>;
  }
}

export const ToggleField = ({ label, description, checked, disabled, onChange }: AnyProps) =>
  <div className="dt-ToggleField">
    {label && <div className="dt-FieldLabel">{label}</div>}
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      disabled={disabled}
      className={`dt-Toggle ${checked ? 'dt-Toggle-on' : ''}`}
      onClick={() => onChange?.(!checked)}>
      <span className="dt-ToggleKnob" />
    </button>
    {description && <div className="dt-FieldDescription">{description}</div>}
  </div>;

// Steam opens a context menu; a native select keeps the same option/onChange contract.
export const Dropdown = ({ rgOptions, selectedOption, onChange, disabled }: AnyProps) =>
  <select
    className="dt-Dropdown"
    disabled={disabled}
    value={String(rgOptions.findIndex((o: AnyProps) => o.data === selectedOption))}
    onChange={(e) => onChange?.(rgOptions[Number(e.target.value)])}>
    {rgOptions.map((o: AnyProps, i: number) => <option key={i} value={String(i)}>{o.label}</option>)}
  </select>;

export const SteamSpinner = () => <div className="dt-SteamSpinner" role="progressbar">Loading…</div>;

export const ConfirmModal = (props: AnyProps) => {
  const close = () => props.closeModal?.();
  return <div className="dt-ModalOverlay" onClick={() => { props.onCancel?.(); close(); }}>
    <div className={`dt-Modal ${props.bDestructiveWarning ? 'dt-Modal-destructive' : ''}`} role="dialog" onClick={(e) => e.stopPropagation()}>
      <div className="dt-ModalTitle">{props.strTitle}</div>
      <div className="dt-ModalDescription">{props.strDescription}</div>
      {props.children}
      <div className="dt-ModalButtons">
        <DialogButton className="dt-ModalOK" onClick={() => { props.onOK?.(); close(); }}>{props.strOKButtonText ?? 'Confirm'}</DialogButton>
        <DialogButton onClick={() => { props.onCancel?.(); close(); }}>{props.strCancelButtonText ?? 'Cancel'}</DialogButton>
      </div>
    </div>
  </div>;
};

export const showModal = (modal: ReactNode) => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const Close = () => { root.unmount(); host.remove(); };
  const Update = (next: ReactNode) => root.render(cloneElement(next as ReactElement<{ closeModal?: () => void }>, { closeModal: Close }));
  Update(modal);
  return { Close, Update };
};

// Set by the harness entry; Steam takes these from its router.
let initialSidebarPage = 0;
export const setInitialSidebarPage = (page: number) => { initialSidebarPage = page; };
let routeParams: Record<string, string> = {};
export const setRouteParams = (params: Record<string, string>) => { routeParams = params; };

export const SidebarNavigation = ({ title, showTitle, pages }: AnyProps) => {
  const [page, setPage] = useState(initialSidebarPage);
  return <div className="dt-SidebarNavigation">
    <nav className="dt-SidebarNav">
      {showTitle && <div className="dt-SidebarTitle">{title}</div>}
      {pages.map((p: AnyProps, i: number) =>
        <button key={i} type="button" className={`dt-SidebarItem ${i === page ? 'dt-SidebarItem-active' : ''}`} onClick={() => setPage(i)}>{p.title}</button>)}
    </nav>
    <main className="dt-SidebarContent">{pages[page]?.content}</main>
  </div>;
};

const record = (name: string) => (...args: unknown[]) => { (window as any).__harness?.navigations.push([name, ...args]); };
// Deprecated in 5.x; a no-op there so code that still relies on it fails the tests (#27)
const router = (name: string) => DFL === 4 ? record(`Router.${name}`) : () => {};
export const Router = {
  Navigate: router('Navigate'),
  NavigateBackOrOpenMenu: router('NavigateBackOrOpenMenu'),
  CloseSideMenus: router('CloseSideMenus'),
  NavigateToExternalWeb: router('NavigateToExternalWeb'),
};
// ?navigation=missing: @decky/ui leaves Navigation empty when its setup throws
export const Navigation = query.get('navigation') === 'missing' ? {} : {
  Navigate: record('Navigate'),
  NavigateBack: record('NavigateBack'),
  CloseSideMenus: record('CloseSideMenus'),
};

// No Steam webpack modules here: callers take their fallbacks
export const findModuleExport = (_filter: unknown): any => undefined;
export const useParams = <T,>(): T => routeParams as T;
export const definePlugin = <T,>(fn: T): T => fn;

