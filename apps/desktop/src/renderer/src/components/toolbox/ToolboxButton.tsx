import { useCallback, useEffect, useId, useRef, useState, type RefObject } from "react";
import { BriefcaseBusiness } from "lucide-react";
import { RIFTKIT_ID, type ToolboxToolStatus } from "@private-voice/shared";
import riftKitIcon from "../../assets/riftkit-icon.png";
import { AppDialog } from "../base/AppDialog";
import { Button } from "../base/Button";
import { DialogCloseButton } from "../base/DialogCloseButton";
import { Switch } from "../base/Switch";
import { useSettingsStore } from "../../store/settingsStore";
import "./ToolboxButton.css";

const tools = [
  {
    id: RIFTKIT_ID,
    name: "峡谷工具箱",
    icon: riftKitIcon,
    description: "英雄联盟国服助手",
  },
] as const;

type Action = "install" | "open" | "update" | "uninstall";
const seenKey = "shanghao.toolbox.riftkit.seen";
const statusVersion = (status: ToolboxToolStatus) =>
  status.update?.latestVersion ?? status.installedVersion ?? status.installerVersion;

function newVersion(version: string | undefined, seen: string | null): boolean {
  if (seen === null) return true;
  if (!version || version === seen) return false;
  if (seen === "seen") return true;
  const previous = seen.split(".").map(Number);
  for (const [index, part] of version.split(".").map(Number).entries()) {
    if (part !== previous[index]) return part > (previous[index] ?? 0);
  }
  return false;
}

function statusText(status: ToolboxToolStatus | undefined) {
  if (!status) return "正在读取本机状态…";
  if (status.availability === "unsupported") return "支持 Windows x64";
  if (status.installation?.phase === "download")
    return `正在下载 · ${status.installation.percent}%`;
  if (status.installation?.phase === "setup") return "正在安装…";
  if (status.availability === "not-installed") return `未安装 · v${status.installerVersion}`;
  if (status.update?.phase === "available" && status.update.latestVersion)
    return `可更新至 v${status.update.latestVersion}`;
  if (status.update?.phase === "checking") return "正在检查更新…";
  if (status.update?.phase === "downloading") return "正在后台下载更新…";
  if (status.update?.phase === "staged") return "更新已下载，退出工具后生效";
  if (status.update?.phase === "pending_signature")
    return `发现 v${status.update.latestVersion} · 等待签名包`;
  return status.installedVersion ? `v${status.installedVersion} · 已安装` : "已安装";
}

function ToolboxEntry({
  tool,
  active,
  dialog,
  onStatus,
}: {
  tool: (typeof tools)[number];
  active: boolean;
  dialog: RefObject<HTMLDialogElement | null>;
  onStatus: (status: ToolboxToolStatus) => void;
}) {
  const api = window.desktopApi?.toolbox;
  const [status, setStatus] = useState<ToolboxToolStatus>();
  const [busy, setBusy] = useState<Action>();
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const trackingInstall = Boolean(status?.installation) || busy === "install" || busy === "update";
  useEffect(() => {
    if (!api || !active || busy === "open" || busy === "uninstall") return;
    let current = true;
    let pending = false;
    const load = () => {
      if (pending) return;
      pending = true;
      void api
        .status(tool.id)
        .then((next) => {
          if (current) {
            setStatus(next);
            onStatus(next);
            setOffline(false);
          }
        })
        .catch((reason: unknown) => {
          if (current) {
            setOffline(true);
            if (reason instanceof Error && reason.message.includes("No handler registered"))
              setError("重开上号后即可使用工具箱");
          }
        })
        .finally(() => {
          pending = false;
        });
    };
    load();
    const timer = window.setInterval(load, trackingInstall ? 500 : 4000);
    return () => {
      current = false;
      window.clearInterval(timer);
    };
  }, [active, api, busy, onStatus, refresh, tool.id, trackingInstall]);

  const act = async (action: Action) => {
    if (!api || busy || status?.installation) return;
    setBusy(action);
    setError("");
    try {
      const theme =
        dialog.current && getComputedStyle(dialog.current).colorScheme === "dark"
          ? "dark"
          : "light";
      const next = action === "open" ? await api.open(tool.id, theme) : await api[action](tool.id);
      setStatus(next);
      onStatus(next);
      if (action === "uninstall" && next.canUninstall) setError("卸载尚未完成");
      if (action === "update" && next.update?.phase === "available")
        setError("退出峡谷工具箱后会自动更新");
    } catch (reason) {
      if (reason instanceof Error && reason.message.includes("riftkit_in_use")) {
        setError("请先退出峡谷工具箱，再卸载");
      } else {
        const label = { install: "下载或安装", update: "更新", uninstall: "卸载", open: "打开" };
        setError(`${label[action]}未完成，请稍后重试`);
      }
    } finally {
      setBusy(undefined);
    }
  };
  const installed = status?.availability === "installed" || status?.availability === "connected";
  const available = installed && status?.update?.phase === "available";
  const needsInstall = status?.availability === "not-installed";
  const primaryAction = needsInstall
    ? "install"
    : available
      ? "update"
      : installed
        ? "open"
        : undefined;
  const disabled = Boolean(busy || status?.installation) || offline;
  const installPercent =
    status?.installation?.phase === "download" ? status.installation.percent : undefined;

  const identity = (
    <>
      <img src={tool.icon} alt="" draggable={false} width={44} height={44} />
      <span>
        <strong>{tool.name}</strong>
        <small>{tool.description}</small>
      </span>
    </>
  );
  return (
    <article className="toolbox-card">
      <div className="toolbox-card-row">
        <div className="toolbox-app">{identity}</div>
        <div className="toolbox-actions">
          {primaryAction ? (
            <Button
              className="toolbox-primary"
              disabled={disabled}
              onClick={() => void act(primaryAction)}
            >
              {{ install: "安装", update: "更新", open: "打开" }[primaryAction]}
            </Button>
          ) : offline && api ? (
            <Button
              variant="secondary"
              className="toolbox-primary"
              onClick={() => {
                setError("");
                setOffline(false);
                setRefresh((value) => value + 1);
              }}
            >
              重试
            </Button>
          ) : null}
          {status?.canUninstall || busy === "install" || (needsInstall && status?.installation) ? (
            <Button
              variant="secondary"
              className="toolbox-uninstall"
              disabled={disabled || !status?.canUninstall}
              onClick={() => void act("uninstall")}
            >
              卸载
            </Button>
          ) : null}
        </div>
      </div>
      <div className="toolbox-card-state" role="status" data-update={available || undefined}>
        {error ||
          (!api
            ? "当前客户端暂不支持工具管理"
            : offline
              ? "暂时无法读取本机状态"
              : busy === "uninstall"
                ? "正在卸载…"
                : busy === "open"
                  ? "正在打开…"
                  : statusText(status))}
        {installPercent !== undefined ? (
          <progress aria-label="安装包下载进度" value={installPercent} max={100} />
        ) : null}
      </div>
    </article>
  );
}

function ToolboxAutoLaunch() {
  const enabled = useSettingsStore((state) => state.settings?.isRiftKitAutoLaunchEnabled === true);
  const ready = useSettingsStore((state) => Boolean(state.settings));
  const save = useSettingsStore((state) => state.saveSettings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const change = async (value: boolean) => {
    setSaving(true);
    setError(false);
    try {
      await save({ isRiftKitAutoLaunchEnabled: value });
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="toolbox-preference">
      <div>
        <strong>自动打开工具</strong>
        <small>启动英雄联盟时打开，退出上号账号时关闭。</small>
        {error && <small role="alert">设置未保存，请重试。</small>}
      </div>
      <Switch
        ariaLabel="自动打开工具"
        isChecked={enabled}
        onChange={(value) => void change(value)}
        isDisabled={!ready || saving}
      />
    </div>
  );
}

export function ToolboxButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<string | null>(() => window.localStorage.getItem(seenKey));
  const seenRef = useRef(seen);
  const [version, setVersion] = useState<string>();
  const api = window.desktopApi?.toolbox;
  const dismissNotice = useCallback((next?: string) => {
    if (!newVersion(next, seenRef.current)) return;
    const marker = next ?? "seen";
    seenRef.current = marker;
    window.localStorage.setItem(seenKey, marker);
    setSeen(marker);
  }, []);
  const onStatus = useCallback(
    (status: ToolboxToolStatus) => {
      const next = statusVersion(status);
      setVersion(next);
      if (open) dismissNotice(next);
    },
    [dismissNotice, open],
  );
  useEffect(() => {
    if (!api || open) return;
    let current = true;
    const refresh = () => {
      void api
        .status(RIFTKIT_ID)
        .then((status) => {
          if (current) onStatus(status);
        })
        .catch(() => undefined);
    };
    refresh();
    const timer = window.setInterval(refresh, 20_000);
    window.addEventListener("focus", refresh);
    return () => {
      current = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [api, onStatus, open]);
  const hasNotice = !open && newVersion(version, seen);
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button
        variant="ghost"
        className={`toolbox-trigger ${className}`}
        aria-haspopup="dialog"
        onClick={() => {
          dismissNotice(version);
          setOpen(true);
        }}
      >
        <BriefcaseBusiness size={15} aria-hidden="true" />
        <span className="toolbox-trigger-label">
          工具箱
          {hasNotice && <i className="toolbox-notice" aria-label="工具箱有新内容" role="img" />}
        </span>
      </Button>
      <AppDialog
        className="app-dialog-card toolbox-dialog"
        open={open}
        onDismiss={() => setOpen(false)}
        dialogRef={dialog}
        aria-labelledby={titleId}
      >
        <header className="toolbox-header">
          <h2 id={titleId}>工具箱</h2>
          <DialogCloseButton autoFocus onClick={() => setOpen(false)} label="关闭工具箱" />
        </header>
        <div className="toolbox-list">
          {tools.map((tool) => (
            <ToolboxEntry
              key={tool.id}
              tool={tool}
              active={open}
              dialog={dialog}
              onStatus={onStatus}
            />
          ))}
          <ToolboxAutoLaunch />
        </div>
      </AppDialog>
    </>
  );
}
