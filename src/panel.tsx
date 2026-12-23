import {
  ButtonItem,
  DialogButton,
  Field,
  Focusable,
  PanelSection,
  PanelSectionRow,
} from "@decky/ui";
import { useEffect, useState, FC } from "react";
import { FaCog, FaPlus, FaTimesCircle } from "react-icons/fa";
import { addEventListener, call, removeEventListener, toaster } from "@decky/api";
import { IconDialogButton } from "./common/components";
import { closeSideMenus, navigate, navigateToTerminal } from "./common/route";
import { withDefaults } from "./common/config";

// interface AddMethodArgs {
//   left: number;
//   right: number;
// }

interface TerminalResult {
  id: string;
  pid?: number;
  exitcode?: number;
  is_started: boolean;
  is_completed: boolean;
  title?: string;
  external?: boolean;
}

const BACKEND_TIMEOUT_MS = 10000;

const SidePanel: FC = ({}) => {
  // 

  // const onClick = async () => {
  //   const result = await serverAPI.callPluginMethod<AddMethodArgs, number>(
  //     "add",
  //     {
  //       left: 2,
  //       right: 2,
  //     }
  //   );
  //   if (result.success) {
  //     setResult(result.result);
  //   }
  // };

  const [result, setResult] = useState<TerminalResult[]>([]);

  const getTerminals = async () => {
    const result = await call<[], TerminalResult[]>("get_terminals");
    setResult(result);
  }

  // click handlers: a failure would otherwise vanish as an unhandled rejection
  const reportFailure = (action: string, e: unknown) => {
    console.error(`Decky Terminal: ${action} failed`, e);
    toaster.toast({ title: "Decky Terminal", body: `Could not ${action}: ${e instanceof Error ? e.message : String(e)}` });
  };

  const createTerminal = async () => {
    try {
      // a call to a backend that didn't start is never answered (#27)
      const id = await Promise.race([
        call<[], string | null>("create_terminal"),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("the plugin backend is not responding")), BACKEND_TIMEOUT_MS)),
      ]);
      if (!id) return;

      // refresh either way: the panel stays mounted, so the list would be stale on next open
      getTerminals();
      const config = withDefaults(await call<[], Record<string, unknown>>("get_config"));
      if (config.open_terminal_on_create) {
        navigateToTerminal(id);
        closeSideMenus();
      }
    } catch (e) {
      reportFailure("add a terminal", e);
    }
  }

  const removeTerminal = async (terminal_id: string) => {
    try {
      const result = await call<[terminal_id: string], boolean>("remove_terminal", terminal_id);
      if (result) {
        await getTerminals();
      }
    } catch (e) {
      reportFailure("remove the terminal", e);
    }
  }

  useEffect(() => {
    getTerminals();
    // opened, shared or closed through the terminal API
    addEventListener("terminals_changed", getTerminals);
    return () => removeEventListener("terminals_changed", getTerminals);
  }, []);

  return <>
    <PanelSection>
      <PanelSectionRow>
        {/* ButtonItem passes autoFocus through to Steam's button; the typings omit it */}
        <ButtonItem layout="below" onClick={createTerminal} {...{ autoFocus: true }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '.5rem'}}>
            <FaPlus />
            <span>Add Terminal</span>
          </div>
        </ButtonItem>
      </PanelSectionRow>
    </PanelSection>
    <PanelSection title="Active Terminals">
      {
        result.map((terminal) =>
          <PanelSectionRow key={terminal.id}>
            <Field childrenLayout="inline" childrenContainerWidth="max">
              {/* custom row: the title opens the terminal, so it can't be a Field label */}
              <Focusable style={{ width: '100%', display: 'flex', alignItems: 'stretch', gap: '1rem' }}>
                <DialogButton
                  onClick={() => {
                    navigateToTerminal(terminal.id);
                    closeSideMenus();
                  }}
                  style={{
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    width: 0,
                    flexGrow: 1,
                  }}
                >
                  { terminal.title ?? terminal.id }{ terminal.external ? ' (external)' : '' }
                </DialogButton>

                <IconDialogButton
                  onClick={() => {
                    removeTerminal(terminal.id)
                  }}
                  style={{
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    padding: '5px',
                    minWidth: 'auto',
                  }}
                >
                  <FaTimesCircle />
                </IconDialogButton>
              </Focusable>
            </Field>
          </PanelSectionRow>
        )
      }
    </PanelSection>
  </>;
};

// The loader's title bar shows this after its back button; the same button style as its own store/settings buttons
export const TitleView: FC = () => <>
  <div style={{ marginRight: 'auto', flex: 0.9, whiteSpace: 'nowrap' }}>Decky Terminal</div>
  <DialogButton
    style={{ height: '28px', width: '40px', minWidth: 0, padding: '10px 12px' }}
    onClick={() => {
      navigate("/decky-terminal/settings");
      closeSideMenus();
    }}
  >
    <FaCog style={{ marginTop: '-4px', display: 'block' }} />
  </DialogButton>
</>;

export default SidePanel;