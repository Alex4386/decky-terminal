// Browser stand-in for @decky/ui: every export src/ uses, rendering the DOM and class
// names Steam's components do (unhashed), styled like Game Mode in ui-harness/steam.css.
// Props follow the real components.
import { Component, ReactElement, ReactNode, cloneElement, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";

type AnyProps = Record<string, any>;

// Steam-only props a DOM element would warn about
const STEAM_PROPS = [
  'onGamepadDirection', 'onGamepadFocus', 'onGamepadBlur', 'onOKButton', 'onCancelButton', 'onSecondaryButton',
  'onOptionsButton', 'onOKActionDescription', 'onCancelActionDescription', 'noFocusRing', 'focusWithinClassName',
  'flow-children', 'focusClassName', 'onActivate', 'onMenuButton', 'onMenuActionDescription', 'bottomSeparator',
  'highlightOnFocus', 'childrenLayout', 'childrenContainerWidth', 'focusable', 'autoFocus', 'preferredFocus', 'navRef',
  'onOKActionDescription', 'onSecondaryActionDescription', 'onOptionsActionDescription', 'onMenuActionDescription',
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
const g = classMap('gamepaddialog', [
  'Field', 'WithFirstRow', 'WithChildrenBelow', 'ChildrenWidthGrow', 'WithBottomSeparatorStandard', 'WithBottomSeparatorThick',
  'StandardPadding', 'CompactPadding', 'HighlightOnFocus', 'FieldLabelRow', 'FieldLabel', 'FieldChildren', 'FieldDescription',
  'Toggle', 'ToggleRail', 'ToggleSwitch', 'On', 'Disabled',
]);
const cx = (...names: unknown[]) => names.filter(Boolean).join(' ');

// Game Mode turns a keyboard Esc into B, which goes to the nearest onCancelButton
export const Focusable = (props: AnyProps) => <div {...domProps(props)} onKeyDown={(e) => {
  if (props.onCancelButton && e.key === 'Escape') {
    e.stopPropagation();
    props.onCancelButton(e);
  }
  props.onKeyDown?.(e);
}} />;

// Steam's global button classes; DialogButton is the Secondary variant
export const DialogButton = ({ className, ...props }: AnyProps) =>
  <button type="button" className={cx('DialogButton _DialogLayout Secondary', className)} {...domProps(props)} />;

// Field > FieldLabelRow > FieldLabel + FieldChildren (or children below), then FieldDescription
export const Field = ({ label, description, children, icon, bottomSeparator = 'standard', childrenLayout, childrenContainerWidth,
  padding = 'standard', highlightOnFocus = true, className, style }: AnyProps) => {
  const below = childrenLayout === 'below';
  return <div className={cx(g.Field, label != null && g.WithFirstRow, below && g.WithChildrenBelow,
    childrenContainerWidth === 'max' && g.ChildrenWidthGrow, bottomSeparator === 'standard' && g.WithBottomSeparatorStandard,
    bottomSeparator === 'thick' && g.WithBottomSeparatorThick, padding === 'standard' && g.StandardPadding,
    padding === 'compact' && g.CompactPadding, highlightOnFocus && g.HighlightOnFocus, className)} style={style}>
    {(label != null || !below) && <div className={g.FieldLabelRow}>
      {label != null && <div className={g.FieldLabel}>{icon}{label}</div>}
      {!below && <div className={g.FieldChildren}>{children}</div>}
    </div>}
    {below && <div className={g.FieldChildren}>{children}</div>}
    {description && <div className={g.FieldDescription}>{description}</div>}
  </div>;
};

export const ButtonItem = ({ layout, children, onClick, disabled, ...field }: AnyProps) =>
  <Field {...field} childrenLayout={layout} childrenContainerWidth="max">
    <DialogButton onClick={onClick} disabled={disabled}>{children}</DialogButton>
  </Field>;

export const PanelSection = ({ title, children }: AnyProps) =>
  <div className={quickAccessControlsClasses.PanelSection}>
    {title && <div className={quickAccessControlsClasses.PanelSectionTitle}>{title}</div>}
    {children}
  </div>;

export const PanelSectionRow = ({ children }: AnyProps) => <div className={quickAccessControlsClasses.PanelSectionRow}>{children}</div>;

// Steam's global dialog divs (DialogBody, DialogControlsSection, ...): plain divs with that class
const dialogDiv = (name: string) => ({ className, ...props }: AnyProps) => <div className={cx(name, className)} {...domProps(props)} />;
export const DialogBody = dialogDiv('DialogBody');
export const DialogBodyText = dialogDiv('DialogBodyText');
export const DialogControlsSection = dialogDiv('DialogControlsSection');
export const DialogControlsSectionHeader = dialogDiv('DialogControlsSectionHeader');
export const DialogHeader = dialogDiv('DialogHeader');

// Class component like Steam's: Terminal.tsx reads the input through `ref.m_elInput`.
export class TextField extends Component<AnyProps> {
  m_elInput: HTMLInputElement | null = null;
  render() {
    const { label, description, style, className, mustBeNumeric, ...rest } = this.props;
    return <Field label={label} description={description} childrenLayout="below" className={className} style={style}>
      <input
        {...domProps(rest)}
        ref={(el) => { this.m_elInput = el; }}
        inputMode={mustBeNumeric ? 'numeric' : undefined}
        className="DialogInput DialogTextInputBase" />
    </Field>;
  }
}

// role/aria are harness additions so tests can find the switch
export const ToggleField = ({ checked, disabled, onChange, ...field }: AnyProps) =>
  <Field {...field}>
    <div
      role="switch"
      aria-checked={Boolean(checked)}
      aria-disabled={Boolean(disabled)}
      tabIndex={0}
      className={cx(g.Toggle, checked && g.On, disabled && g.Disabled)}
      onClick={() => { if (!disabled) onChange?.(!checked); }}>
      <div className={g.ToggleRail} />
      <div className={g.ToggleSwitch} />
    </div>
  </Field>;

// A button showing the choice; the options open in a context menu under it
export const Dropdown = ({ rgOptions, selectedOption, onChange, disabled, strDefaultLabel }: AnyProps) => {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const rect = open ? button.current!.getBoundingClientRect() : null;
  return <>
    <button ref={button} type="button" className="DialogDropDown _DialogInputContainer" disabled={disabled}
      aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(true)}>
      <div className="DialogDropDown_CurrentDisplay">{rgOptions.find((o: AnyProps) => o.data === selectedOption)?.label ?? strDefaultLabel}</div>
      <div className="DialogDropDown_Arrow">
        <svg viewBox="0 0 36 36" width="16" height="16"><path d="M8 13l10 10 10-10" fill="none" stroke="currentColor" strokeWidth="4" /></svg>
      </div>
    </button>
    {rect && createPortal(
      <div className="contextMenuContainer" onClick={() => setOpen(false)}>
        <div className="contextMenu" role="menu" style={{ top: rect.bottom, left: rect.left, minWidth: rect.width }}>
          {rgOptions.map((o: AnyProps, i: number) =>
            <div key={i} role="menuitemradio" aria-checked={o.data === selectedOption}
              className={cx('contextMenuItem', o.data === selectedOption && 'active')}
              onClick={() => onChange?.(o)}>{o.label}</div>)}
        </div>
      </div>, document.body)}
  </>;
};

export const DropdownItem = ({ rgOptions, selectedOption, onChange, disabled, strDefaultLabel, ...field }: AnyProps) =>
  <Field {...field}>
    <Dropdown {...{ rgOptions, selectedOption, onChange, disabled, strDefaultLabel }} />
  </Field>;

export const SteamSpinner = () => <div className="dt-SteamSpinner" role="progressbar">Loading…</div>;

// Steam's GenericConfirmDialog markup
export const ConfirmModal = (props: AnyProps) => {
  const close = () => props.closeModal?.();
  const cancel = () => { props.onCancel?.(); close(); };
  return <div className="ModalPosition" onClick={cancel}>
    <div className="ModalPosition_Content" onClick={(e) => e.stopPropagation()}>
      <div className="DialogContent _DialogLayout GenericConfirmDialog" role="dialog">
        <div className="DialogHeader">{props.strTitle}</div>
        <div className="DialogBody">
          <div className="DialogBodyText">{props.strDescription}</div>
          {props.children}
        </div>
        <div className="DialogFooter">
          <div className="DialogTwoColLayout">
            <button type="button" className={cx('DialogButton _DialogLayout Primary', props.bDestructiveWarning && 'Destructive')}
              disabled={props.bOKDisabled} onClick={() => { props.onOK?.(); close(); }}>{props.strOKButtonText ?? 'Confirm'}</button>
            <DialogButton onClick={cancel}>{props.strCancelButtonText ?? 'Cancel'}</DialogButton>
          </div>
        </div>
      </div>
    </div>
  </div>;
};

// ModalRoot: Steam's modal frame around any content; B (Esc) and the backdrop cancel
export const ModalRoot = ({ children, onCancel, closeModal, bAllowFullSize }: AnyProps) => {
  const cancel = () => { onCancel?.(); if (!onCancel) closeModal?.(); };
  return <div className="ModalPosition" onClick={cancel}>
    <div className={cx('ModalPosition_Content DialogContent _DialogLayout', bAllowFullSize && 'FullSize')} role="dialog"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); cancel(); } }}>{children}</div>
  </div>;
};

// showContextMenu: Steam's popup menu, closed after an item is picked
let closeMenu: (() => void) | undefined;
export const showContextMenu = (menu: ReactNode) => {
  closeMenu?.();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const Hide = () => { root.unmount(); host.remove(); if (closeMenu === Hide) closeMenu = undefined; };
  closeMenu = Hide;
  root.render(<div className="ModalPosition" onClick={Hide}>{menu}</div>);
  return { Hide, Show: () => {} };
};
export const Menu = ({ label, children }: AnyProps) =>
  <div className="contextmenu_Menu" role="menu" aria-label={label} onClick={(e) => e.stopPropagation()}>{children}</div>;
export const MenuItem = ({ children, onClick, disabled, tone }: AnyProps) =>
  <button type="button" role="menuitem" disabled={disabled} className={cx('contextmenu_MenuItem', tone && `contextmenu_${tone}`)}
    onClick={(e) => { onClick?.(e); closeMenu?.(); }}>{children}</button>;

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
// 5.x still resolves Router like 4.x; the mock no-ops it there only so code that skips the
// stock Navigation API fails the tests (#27)
const router = (name: string) => DFL === 4 ? record(`Router.${name}`) : () => {};
export const Router = {
  Navigate: router('Navigate'),
  NavigateBackOrOpenMenu: router('NavigateBackOrOpenMenu'),
  CloseSideMenus: router('CloseSideMenus'),
  NavigateToExternalWeb: router('NavigateToExternalWeb'),
};
// ?navigation=missing: @decky/ui leaves Navigation empty when its setup throws
export const Navigation = query.get('navigation') === 'missing' ? {} : {
  Navigate: (path: string) => {
    record('Navigate')(path);
    if (NO_USE_PARAMS) history.pushState(null, '', path);
  },
  NavigateBack: record('NavigateBack'),
  CloseSideMenus: record('CloseSideMenus'),
};

// No Steam webpack modules here: callers take their fallbacks
export const findModuleExport = (_filter: unknown): any => undefined;
export const findVar = (_filter: unknown): any => undefined;
// ?useparams=missing: @decky/ui didn't find Steam's hook (#24); the terminal is in the path instead
export const NO_USE_PARAMS = query.get('useparams') === 'missing';
export const useParams = NO_USE_PARAMS ? undefined : <T,>(): T => routeParams as T;
export const definePlugin = <T,>(fn: T): T => fn;

