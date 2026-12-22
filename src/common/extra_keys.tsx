import { Focusable } from "@decky/ui";
import { CSSProperties, FC, ReactNode, useState } from "react";
import { FaArrowDown, FaArrowLeft, FaArrowRight, FaArrowUp, FaChevronCircleLeft } from "react-icons/fa";
import { IconDialogButton } from "./components";
import { Config } from "./config";
import { FUNCTION_KEYS, Modifiers, SHIFT_TAB, decodeKeySequence, parseCustomKeys } from "./keys";

type Arrow = 'A' | 'B' | 'C' | 'D';

interface Props {
  config: Config;
  modifiers: Modifiers;
  sendKey: (data: string) => void;
  sendArrow: (direction: Arrow) => void;
  toggleModifier: (key: keyof Modifiers) => void;
  // the menu drawer: a column over the left of the terminal, modifiers first, then children
  drawer?: boolean;
  children?: ReactNode;
}

const ExtraKeys: FC<Props> = ({ config, modifiers, sendKey, sendArrow, toggleModifier, drawer = false, children }) => {
  const [openFunctionRow, setOpenFunctionRow] = useState(false);
  const customKeys = parseCustomKeys(config.custom_keys);

  const container: CSSProperties = drawer
    ? { position: 'absolute', top: 0, bottom: 0, left: 0, zIndex: 1, background: '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '.5rem', boxSizing: 'border-box', overflowY: 'auto' }
    : { overflowX: 'scroll', display: 'flex', gap: '1rem', padding: '.5rem', width: 'fit-content', maxWidth: 'calc(100% - 2rem)', margin: '0 auto' };
  const group: CSSProperties = drawer
    ? { display: 'flex', flexDirection: 'column', gap: '.5rem' }
    : { display: 'flex', justifyContent: 'center', gap: '.5rem' };

  const arrowButtons: [Arrow, JSX.Element][] = [['D', <FaArrowLeft />], ['A', <FaArrowUp />], ['B', <FaArrowDown />], ['C', <FaArrowRight />]];

  const esc = <IconDialogButton key="esc" onClick={() => sendKey('\x1b')}>Esc</IconDialogButton>;
  const tabKeys = config.extra_keys_tab ? [
    <IconDialogButton key="tab" onClick={() => sendKey('\t')}>Tab</IconDialogButton>,
    <IconDialogButton key="shift-tab" onClick={() => sendKey(SHIFT_TAB)}>&#x21e7;Tab</IconDialogButton>,
  ] : [];
  const functionKeys = [
    openFunctionRow &&
      <div key="f-keys" style={{ ...group, gap: '.25rem' }}>
        {FUNCTION_KEYS.map((seq, idx) =>
          <IconDialogButton key={idx} onClick={() => sendKey(seq)}>F{idx + 1}</IconDialogButton>
        )}
      </div>,
    openFunctionRow ?
      <IconDialogButton key="fn" onClick={() => setOpenFunctionRow(false)}><FaChevronCircleLeft /></IconDialogButton> :
      <IconDialogButton key="fn" onClick={() => setOpenFunctionRow(true)}>Fn</IconDialogButton>,
  ];
  const arrows = arrowButtons.map(([direction, icon]) =>
    <IconDialogButton key={direction} onClick={() => sendArrow(direction)}>{icon}</IconDialogButton>
  );
  const controlKeys = [
    <IconDialogButton key="^C" onClick={() => sendKey('\x03')}>^C</IconDialogButton>,
    <IconDialogButton key="^D" onClick={() => sendKey('\x04')}>^D</IconDialogButton>,
    <IconDialogButton key="^R" onClick={() => sendKey('\x12')}>^R</IconDialogButton>,
    <IconDialogButton key="^Z" onClick={() => sendKey('\x1a')}>^Z</IconDialogButton>,
    config.extra_keys_nano && <IconDialogButton key="^O" onClick={() => sendKey('\x0f')}>^O</IconDialogButton>,
    config.extra_keys_nano && <IconDialogButton key="^X" onClick={() => sendKey('\x18')}>^X</IconDialogButton>,
  ];
  const modifierKeys = [
    <IconDialogButton
      key="ctrl"
      onClick={() => toggleModifier('ctrl')}
      style={modifiers.ctrl ? { background: 'white', color: 'black' } : undefined}
    >Ctrl</IconDialogButton>,
    <IconDialogButton
      key="alt"
      onClick={() => toggleModifier('alt')}
      style={modifiers.alt ? { background: 'white', color: 'black' } : undefined}
    >Alt</IconDialogButton>,
  ];
  const custom = customKeys.map((key, idx) =>
    <IconDialogButton
      key={idx}
      onClick={() => sendKey(decodeKeySequence(key.send))}
      style={{ width: 'auto', minWidth: '50px', whiteSpace: 'nowrap' }}
    >{key.label}</IconDialogButton>
  );

  const groups = drawer
    ? [[...modifierKeys, esc], tabKeys, arrows, controlKeys, functionKeys, custom]
    : [[esc, ...tabKeys], functionKeys, arrows, controlKeys, modifierKeys, custom];

  return (
    <Focusable data-testid={drawer ? 'terminal-menu-drawer' : 'extra-keys'} style={container}>
      {groups.filter((keys) => keys.length > 0).map((keys, idx) => <div key={idx} style={group}>{keys}</div>)}
      {children && <div style={group}>{children}</div>}
    </Focusable>
  );
};

export default ExtraKeys;
