import { Focusable } from "@decky/ui";
import { CSSProperties, VFC, useState } from "react";
import { FaArrowDown, FaArrowLeft, FaArrowRight, FaArrowUp, FaChevronCircleLeft } from "react-icons/fa";
import { IconDialogButton } from "./components";
import { Config } from "./config";
import { extraKeysHeightEm } from "./fit";
import { FUNCTION_KEYS, Modifiers, SHIFT_TAB, decodeKeySequence, parseCustomKeys } from "./keys";

type Arrow = 'A' | 'B' | 'C' | 'D';

interface Props {
  config: Config;
  modifiers: Modifiers;
  sendKey: (data: string) => void;
  sendArrow: (direction: Arrow) => void;
  toggleModifier: (key: keyof Modifiers) => void;
  // terminal height, for the side column
  height: string;
}

const ExtraKeys: VFC<Props> = ({ config, modifiers, sendKey, sendArrow, toggleModifier, height }) => {
  const [openFunctionRow, setOpenFunctionRow] = useState(false);
  const side = config.extra_keys_position !== 'bottom';
  const grid = config.extra_keys_layout === 'grid';
  const customKeys = parseCustomKeys(config.custom_keys);

  const container: CSSProperties = side
    ? { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem', padding: '.5rem', height, boxSizing: 'border-box', overflowY: 'scroll', flexShrink: 0 }
    : grid
      ? { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '.5rem 1rem', padding: '.5rem', maxHeight: extraKeysHeightEm('grid') + 'em', boxSizing: 'border-box', overflowY: 'auto' }
      : { overflowX: 'scroll', display: 'flex', gap: '1rem', padding: '.5rem', width: 'fit-content', maxWidth: 'calc(100% - 2rem)', margin: '0 auto' };
  const group: CSSProperties = !side
    ? { display: 'flex', justifyContent: 'center', gap: '.5rem' }
    : grid
      ? { display: 'grid', gridTemplateColumns: 'repeat(2, auto)', gap: '.5rem' }
      : { display: 'flex', flexDirection: 'column', gap: '.5rem' };

  const arrowButtons: [Arrow, JSX.Element][] = [['D', <FaArrowLeft />], ['A', <FaArrowUp />], ['B', <FaArrowDown />], ['C', <FaArrowRight />]];
  // grid: inverted T below the terminal, Up/Down over Left/Right in the 2-wide side column
  const arrowCell: Record<Arrow, CSSProperties | undefined> = !grid ? { A: undefined, B: undefined, C: undefined, D: undefined } : side
    ? { A: { gridRow: 1, gridColumn: 1 }, B: { gridRow: 1, gridColumn: 2 }, D: { gridRow: 2, gridColumn: 1 }, C: { gridRow: 2, gridColumn: 2 } }
    : { A: { gridRow: 1, gridColumn: 2 }, D: { gridRow: 2, gridColumn: 1 }, B: { gridRow: 2, gridColumn: 2 }, C: { gridRow: 2, gridColumn: 3 } };

  return (
    <Focusable data-testid="extra-keys" style={container}>
      <div style={group}>
        <IconDialogButton onClick={() => sendKey('\x1b')}>Esc</IconDialogButton>
        {config.extra_keys_tab && <IconDialogButton onClick={() => sendKey('\t')}>Tab</IconDialogButton>}
        {config.extra_keys_tab && <IconDialogButton onClick={() => sendKey(SHIFT_TAB)}>&#x21e7;Tab</IconDialogButton>}
      </div>

      <div style={group}>
        {
          openFunctionRow &&
            <div style={{ ...group, gap: '.25rem', gridColumn: '1 / -1' }}>
              {FUNCTION_KEYS.map((seq, idx) =>
                <IconDialogButton key={idx} onClick={() => sendKey(seq)}>F{idx + 1}</IconDialogButton>
              )}
            </div>
        }

        {
          openFunctionRow ?
            <IconDialogButton onClick={() => setOpenFunctionRow(false)}><FaChevronCircleLeft /></IconDialogButton> :
            <IconDialogButton onClick={() => setOpenFunctionRow(true)}>Fn</IconDialogButton>
        }
      </div>

      <div style={grid ? { display: 'grid', gap: '.5rem' } : group}>
        {arrowButtons.map(([direction, icon]) =>
          <IconDialogButton key={direction} style={arrowCell[direction]} onClick={() => sendArrow(direction)}>{icon}</IconDialogButton>
        )}
      </div>

      <div style={group}>
        <IconDialogButton onClick={() => sendKey('\x03')}>^C</IconDialogButton>
        <IconDialogButton onClick={() => sendKey('\x04')}>^D</IconDialogButton>
        <IconDialogButton onClick={() => sendKey('\x12')}>^R</IconDialogButton>
        <IconDialogButton onClick={() => sendKey('\x1a')}>^Z</IconDialogButton>
        {config.extra_keys_nano && <IconDialogButton onClick={() => sendKey('\x0f')}>^O</IconDialogButton>}
        {config.extra_keys_nano && <IconDialogButton onClick={() => sendKey('\x18')}>^X</IconDialogButton>}
      </div>

      <div style={group}>
        <IconDialogButton
          onClick={() => toggleModifier('ctrl')}
          style={modifiers.ctrl ? { background: 'white', color: 'black' } : undefined}
        >Ctrl</IconDialogButton>
        <IconDialogButton
          onClick={() => toggleModifier('alt')}
          style={modifiers.alt ? { background: 'white', color: 'black' } : undefined}
        >Alt</IconDialogButton>
      </div>

      {
        customKeys.length > 0 &&
          <div style={group}>
            {
              customKeys.map((key, idx) =>
                <IconDialogButton
                  key={idx}
                  onClick={() => sendKey(decodeKeySequence(key.send))}
                  style={{ width: 'auto', minWidth: '50px', whiteSpace: 'nowrap' }}
                >{key.label}</IconDialogButton>
              )
            }
          </div>
      }
    </Focusable>
  );
};

export default ExtraKeys;
