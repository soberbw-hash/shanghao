import type { AppSettings, WindowsIntegrationStatus } from "@private-voice/shared";
import { Button } from "../base/Button";
import { TraySettingsRows } from "./TraySettingsRows";
import { SettingsSection } from "./SettingsSection";
import { SettingsItemRow } from "./SettingsItemRow";
import { WeatherSettingsCard } from "./WeatherSettingsCard";
import { InterfaceSoundVolumeRow } from "./InterfaceSoundVolumeRow";

export const GeneralSettingsCard = ({
  settings,
  onChange,
  windowsStatus,
  loadingWindows,
  onIconOverlayChange,
}: {
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
  windowsStatus?: WindowsIntegrationStatus;
  loadingWindows: boolean;
  onIconOverlayChange: (hidden: boolean) => void;
}) => (
  <div className="space-y-4">
    <SettingsSection title="通用" description="管理窗口与天气位置。">
      <div className="space-y-3">
        <TraySettingsRows settings={settings} onChange={onChange} />
        <InterfaceSoundVolumeRow settings={settings} onChange={onChange} />
        <SettingsItemRow
          label="隐藏快捷方式小箭头和盾牌"
          description={
            windowsStatus?.iconOverlays.externallyManaged
              ? windowsStatus.iconOverlays.message
              : "影响 Windows 图标的显示。修改需要管理员授权，系统原有的授权提示照常显示。"
          }
        >
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={loadingWindows || windowsStatus?.iconOverlays.hidden}
              onClick={() => onIconOverlayChange(true)}
            >
              {loadingWindows ? "读取状态…" : "一键隐藏"}
            </Button>
            <Button
              variant="ghost"
              disabled={
                loadingWindows ||
                (!windowsStatus?.iconOverlays.arrowHidden &&
                  !windowsStatus?.iconOverlays.shieldHidden)
              }
              onClick={() => onIconOverlayChange(false)}
            >
              恢复默认
            </Button>
          </div>
        </SettingsItemRow>
        <WeatherSettingsCard settings={settings} onChange={(patch) => void onChange(patch)} />
      </div>
    </SettingsSection>
  </div>
);
