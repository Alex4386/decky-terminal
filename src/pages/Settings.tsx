import {
  SidebarNavigation,
} from "@decky/ui";
import { FC } from "react";
import SettingsPage from "./settings/SettingsPage";
import ExtraKeysPage from "./settings/ExtraKeysPage";


const Settings: FC = () => {
  return (
    <SidebarNavigation
      title="Decky Terminal"
      showTitle={true}
      pages={[
        {
          title: "Settings",
          content: <SettingsPage />
        },
        {
          title: "Extra Keys",
          content: <ExtraKeysPage />
        }
      ]}
    />
  );
};

export default Settings;
