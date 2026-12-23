import { Focusable } from "@decky/ui";
import { FC, Fragment, ReactNode, useState } from "react";
import { FaArrowDown, FaArrowLeft, FaArrowRight, FaArrowUp, FaChevronCircleLeft } from "react-icons/fa";
import { TbArrowBarToLeft, TbArrowBarToRight } from "react-icons/tb";
import { IconDialogButton } from "./components";
import { Config } from "./config";
import { Arrow, FUNCTION_KEYS, Modifiers, ProfileKey, activeProfile, keyLabel, resolveKey } from "./keys";

const ARROW_ICONS: Record<string, ReactNode> = {
  '←': <FaArrowLeft />, '↑': <FaArrowUp />, '↓': <FaArrowDown />, '→': <FaArrowRight />,
  // keyboard legends: Tab →|, Shift+Tab |←
  'Tab': <TbArrowBarToRight size="1.3em" strokeWidth={2.75} />, '⇧Tab': <TbArrowBarToLeft size="1.3em" strokeWidth={2.75} />,
};

// The label a key shows, with the plain arrows and Tab keys as icons
export const KeyCap: FC<{ keyId: ProfileKey }> = ({ keyId }) => {
  const label = keyLabel(keyId);
  const icon = ARROW_ICONS[label];
  return icon ? <span role="img" aria-label={label} style={{ display: 'inline-flex', height: '1em', alignItems: 'center', verticalAlign: 'middle' }}>{icon}</span> : <>{label}</>;
};

// wide labels (PgUp, M-x, custom keys) grow instead of overflowing the 50px key, and a row
// that is too long scrolls instead of squeezing its keys
export const keyCapStyle = { width: 'auto', minWidth: '50px', whiteSpace: 'nowrap', flexShrink: 0 } as const;

interface Props {
  config: Config;
  modifiers: Modifiers;
  sendKey: (data: string) => void;
  // cursor keys: encoded with the latched modifiers and DECCKM by the page
  sendCursor: (direction: Arrow, own: Modifiers) => void;
  sendSequence: (keys: string[]) => void;
  toggleModifier: (key: keyof Modifiers) => void;
}

const ExtraKeys: FC<Props> = ({ config, modifiers, sendKey, sendCursor, sendSequence, toggleModifier }) => {
  const [openFunctionRow, setOpenFunctionRow] = useState(false);
  const { keys } = activeProfile(config as unknown as Config & Record<string, unknown>);

  const renderKey = (key: ProfileKey, idx: number) => {
    const resolved = resolveKey(key);
    switch (resolved.kind) {
      case 'modifier':
        return <IconDialogButton
          key={idx}
          onClick={() => toggleModifier(resolved.modifier)}
          style={{ ...keyCapStyle, ...(modifiers[resolved.modifier] ? { background: 'white', color: 'black' } : {}) }}
        ><KeyCap keyId={key} /></IconDialogButton>;
      case 'fn':
        return <Fragment key={idx}>
          {openFunctionRow
            ? <IconDialogButton style={keyCapStyle} onClick={() => setOpenFunctionRow(false)}><FaChevronCircleLeft /></IconDialogButton>
            : <IconDialogButton style={keyCapStyle} onClick={() => setOpenFunctionRow(true)}>Fn</IconDialogButton>}
          {openFunctionRow && FUNCTION_KEYS.map((seq, f) =>
            <IconDialogButton key={f} style={keyCapStyle} onClick={() => sendKey(seq)}>F{f + 1}</IconDialogButton>)}
        </Fragment>;
      case 'cursor':
        return <IconDialogButton
          key={idx}
          style={keyCapStyle}
          onClick={() => sendCursor(resolved.direction, resolved)}
        ><KeyCap keyId={key} /></IconDialogButton>;
      case 'sequence':
        return <IconDialogButton key={idx} style={keyCapStyle} onClick={() => sendSequence(resolved.keys)}><KeyCap keyId={key} /></IconDialogButton>;
      case 'send':
        return <IconDialogButton key={idx} style={keyCapStyle} onClick={() => sendKey(resolved.data)}><KeyCap keyId={key} /></IconDialogButton>;
    }
  };

  return (
    <Focusable
      data-testid="extra-keys"
      style={{ overflowX: 'scroll', display: 'flex', gap: '.5rem', padding: '.5rem', width: 'fit-content', maxWidth: 'calc(100% - 2rem)', margin: '0 auto' }}
    >
      {keys.map(renderKey)}
    </Focusable>
  );
};

export default ExtraKeys;
