import {
  DialogButton,
  Field,
  Focusable,
  PanelSection,
} from "@decky/ui";
import { useEffect, useState, FC } from "react";
import { FaCog, FaPlus, FaTimesCircle } from "react-icons/fa";
import { call, toaster } from "@decky/api";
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
      const id = await call<[], string | null>("create_terminal");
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
  }, []);

  return <div style={{ boxSizing: 'border-box', width: '100%', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
    <Field childrenLayout="inline" childrenContainerWidth="max" highlightOnFocus={false} bottomSeparator="none">
      <Focusable style={{ marginRight: '.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '1rem' }}>
        <DialogButton onClick={createTerminal}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '.5rem'}}>
            <FaPlus />
            <span>Add Terminal</span>
          </div>
        </DialogButton>
        <IconDialogButton onClick={() => {
          navigate("/decky-terminal/settings");
          closeSideMenus();
        }}>
          <FaCog />
        </IconDialogButton>
      </Focusable>
    </Field>
    <PanelSection title="Active Terminals">
      {
        result.map((terminal) => 
          <Field key={terminal.id} childrenLayout="inline" childrenContainerWidth="max">
            <Focusable style={{ width: 'calc(100% - .5rem)', display: 'flex', alignItems: 'stretch', justifyContent: 'center', gap: '1rem' }}>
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
        )
      }
    </PanelSection>
  </div>;
};

export default SidePanel;