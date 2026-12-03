import type { AiModelId, RecordingLibraryItem } from "@private-voice/shared";
import { shanghaoCore } from "../../core/shanghaoCore";

export type StorageChoiceGroup = "files" | "models" | "recordings";

export type StorageManualChoice = {
  id: string;
  title: string;
  detail?: string;
  bytes?: number;
  estimated?: boolean;
  target: { kind: "model"; id: AiModelId } | { kind: "recording"; item: RecordingLibraryItem };
};

export interface StorageChoiceList {
  items: StorageManualChoice[];
  blocked?: string;
}

export async function readStorageChoices(group: StorageChoiceGroup): Promise<StorageChoiceList> {
  if (group === "files") return { items: [] };
  if (group === "models") {
    const snapshot = await shanghaoCore.ai.getSnapshot();
    return {
      items: snapshot.models
        .filter(
          (model) =>
            model.activeRevision || model.phase === "installed" || model.downloadedBytes > 0,
        )
        .map((model) => {
          const installed = Boolean(model.activeRevision) || model.phase === "installed";
          return {
            id: model.id,
            title: model.name,
            detail: installed ? "已安装" : "未下完的文件",
            bytes: installed ? model.approximateBytes : model.downloadedBytes,
            estimated: installed,
            target: { kind: "model", id: model.id },
          };
        }),
      blocked: snapshot.modelConfigurationBusy
        ? "AI 正在工作，结束后可重新检查并清理模型。"
        : undefined,
    };
  }

  const { items } = await shanghaoCore.recording.list();
  return {
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      detail: [
        new Date(item.createdAt).toLocaleString("zh-CN"),
        item.isFavorite && "已收藏",
        item.markers.length > 0 && "带标记",
      ]
        .filter(Boolean)
        .join(" · "),
      bytes: item.fileSize,
      target: { kind: "recording", item },
    })),
  };
}

export async function cleanStorageChoices(choices: StorageManualChoice[]): Promise<string> {
  const recordings: RecordingLibraryItem[] = [];
  const failedModels: string[] = [];
  let removedModels = 0;
  for (const choice of choices) {
    if (choice.target.kind === "recording") {
      recordings.push(choice.target.item);
    } else {
      try {
        await shanghaoCore.ai.controlModel(choice.target.id, "delete");
        removedModels++;
      } catch {
        failedModels.push(choice.title);
      }
    }
  }
  if (recordings.length === 0) {
    return [
      removedModels ? `已清理 ${removedModels} 个模型。` : "",
      failedModels.length ? `未能清理：${failedModels.join("、")}。请重新检查后再试。` : "",
    ].join("");
  }

  const recycle = window.desktopApi.recordingRecycle;
  if (!recycle) throw Error("recording_library_restart_required");
  await recycle.list();
  const { items } = await shanghaoCore.recording.list();
  const currentByPath = new Map(items.map((item) => [item.filePath, item]));
  const paths = recordings
    .filter((item) => {
      const current = currentByPath.get(item.filePath);
      return (
        current?.recordingId === item.recordingId &&
        current.modifiedAt === item.modifiedAt &&
        current.fileSize === item.fileSize
      );
    })
    .map((item) => item.filePath);
  // Match the existing recording batch limit and keep already completed batches counted.
  let recycled = 0;
  for (let offset = 0; offset < paths.length; offset += 500) {
    try {
      const result = await shanghaoCore.recording.deleteMany(paths.slice(offset, offset + 500));
      recycled += result.deletedFilePaths.length;
    } catch {
      break;
    }
  }
  const skipped = recordings.length - recycled;
  return [
    recycled ? `${recycled} 条录音已移入回收站。` : "",
    skipped ? `${skipped} 条录音未能移入回收站。请重新检查后再试。` : "",
  ].join("");
}
