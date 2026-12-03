import { Image } from "lucide-react";
import { Button } from "../base/Button";
import { useAssetStudioInstall } from "./useAssetStudioInstall";

export const AssetStudioSettingsCard = ({ isActive }: { isActive: boolean }) => {
  const { busy, message, status, run } = useAssetStudioInstall(isActive);
  return (
    <article className="about-info-card">
      <span className="about-info-icon about-info-icon--project">
        <Image aria-hidden="true" />
      </span>
      <div className="about-info-copy">
        <h4>上号素材</h4>
        <p>
          {status?.installed
            ? "预览和下载房间图片、角色与声音。"
            : "手动安装后可预览和下载房间素材。"}
        </p>
      </div>
      <div className="about-card-actions">
        {status?.installed ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => void run("open")}>
              打开上号素材
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => void run("shortcut")}>
              创建桌面入口
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            disabled={busy || !status?.canInstall}
            onClick={() => void run("install")}
          >
            {busy ? "正在安装…" : "安装上号素材"}
          </Button>
        )}
        <span className="about-card-status" role="status">
          {message}
        </span>
      </div>
    </article>
  );
};
