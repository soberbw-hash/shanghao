import { useEffect, useRef, useState } from "react";
import { shanghaoCore } from "../../core/shanghaoCore";

export const useAssetStudioInstall = (isActive: boolean) => {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<{ installed: boolean; canInstall: boolean }>();
  const pending = useRef(false);
  useEffect(() => {
    if (!isActive) return;
    let active = true;
    const refresh = () => {
      void shanghaoCore.storage.assetStudioStatus().then(
        (next) => {
          if (active) setStatus(next);
        },
        () => {
          if (active) setMessage("暂时无法读取安装状态。");
        },
      );
    };
    refresh();
    window.addEventListener("asset-studio-install-changed", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("asset-studio-install-changed", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [isActive]);
  const run = async (action: "shortcut" | "open" | "install") => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (action === "install") {
        await shanghaoCore.storage.installAssetStudio();
        setStatus(await shanghaoCore.storage.assetStudioStatus());
        setMessage("上号素材已安装。");
      } else if (action === "shortcut") {
        await shanghaoCore.app.createAssetStudioShortcut();
        setMessage("桌面入口已创建。");
      } else {
        await shanghaoCore.app.openAssetStudio();
        setMessage("已打开。");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "暂时无法打开上号素材");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return { busy, message, status, run };
};
