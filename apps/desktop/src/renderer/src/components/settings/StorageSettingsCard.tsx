import { useEffect, useState } from "react";
import { HardDrive, Search } from "lucide-react";
import { Button } from "../base/Button";
import { StorageMaintenanceDialog } from "./StorageMaintenanceDialog";

export const StorageSettingsCard = ({ isActive }: { isActive: boolean }) => {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!isActive) setOpen(false);
  }, [isActive]);
  return (
    <article className="about-info-card about-maintenance-card" aria-label="存储管理">
      <span className="about-info-icon about-info-icon--project">
        <HardDrive aria-hidden="true" />
      </span>
      <div className="about-info-copy">
        <h4>存储管理</h4>
        <p>查看磁盘占用，手动选择项目或检查闲置内容。</p>
      </div>
      <div className="about-card-actions">
        <Button variant="secondary" onClick={() => setOpen(true)}>
          <Search className="size-4" aria-hidden="true" /> 查看占用
        </Button>
      </div>
      {isActive && open && <StorageMaintenanceDialog onClose={() => setOpen(false)} />}
    </article>
  );
};
