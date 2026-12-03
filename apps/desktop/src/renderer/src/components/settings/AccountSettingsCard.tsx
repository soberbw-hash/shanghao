import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Camera, Check, ChevronDown, LogOut, Pencil, ShieldCheck, UserRound } from "lucide-react";
import { accountAvatarPresetForIdentity } from "@private-voice/shared";

import { Button } from "../base/Button";
import { accountErrorMessage } from "../../features/account/accountMessages";
import {
  ACCOUNT_AVATAR_PRESETS,
  accountAvatarPresetSource,
} from "../../features/account/accountAvatarPresets";
import { useAccountStore } from "../../store/accountStore";
import { useSettingsStore } from "../../store/settingsStore";
import { AccountRoomsPanel } from "./AccountRoomsPanel";
import { PersonalAlmanacSettings } from "../account/PersonalAlmanac";
import "./AccountProfileSettings.css";

export const AccountSettingsCard = ({ onContentReady }: { onContentReady?: () => void } = {}) => {
  const snapshot = useAccountStore((state) => state.snapshot);
  const isBusy = useAccountStore((state) => state.isBusy);
  const updateProfile = useAccountStore((state) => state.updateProfile);
  const updateAvatar = useAccountStore((state) => state.updateAvatar);
  const logout = useAccountStore((state) => state.logout);
  const saveSettings = useSettingsStore((state) => state.saveSettings);
  const profile = snapshot.profile;
  const [displayName, setDisplayName] = useState(profile?.displayName ?? "");
  const [editingUser, setEditingUser] = useState<string>();
  const [nicknameNotice, setNicknameNotice] = useState<{ text: string; error?: boolean }>();
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState<{ text: string; error?: boolean }>();
  const [avatarDraft, setAvatarDraft] = useState<{ userId: string; id: string }>();
  const [isAvatarSaving, setIsAvatarSaving] = useState(false);
  const avatarSaveLock = useRef(false);

  useEffect(() => setDisplayName(profile?.displayName ?? ""), [profile?.displayName]);
  useLayoutEffect(() => {
    if (!profile || snapshot.status === "guest") onContentReady?.();
  }, [onContentReady, profile, snapshot.status]);

  if (snapshot.status === "guest") {
    return (
      <section className="settings-section account-settings-card">
        <div className="account-settings-empty">
          <UserRound />
          <h2>当前为开发访客</h2>
          <p>访客身份只用于本地开发测试，不会同步资料，也不能进入正式服务器。</p>
          <Button variant="secondary" onClick={() => void logout()}>
            返回登录
          </Button>
        </div>
      </section>
    );
  }

  if (!profile) return null;

  const saveDisplayName = async () => {
    const next = displayName.trim();
    if (isBusy || !next || next === profile.displayName) return;
    setNicknameNotice(undefined);
    try {
      await updateProfile({ displayName: next });
      setNicknameNotice({ text: "昵称已更新。" });
    } catch (error) {
      setNicknameNotice({ text: accountErrorMessage(error), error: true });
    }
  };

  const savedAvatarId =
    (profile.accountAvatarPresetId && !profile.accountAvatarPresetId.startsWith("ip-")
      ? accountAvatarPresetForIdentity(profile.userId)
      : profile.accountAvatarPresetId) ??
    (profile.avatarUrl ? undefined : accountAvatarPresetForIdentity(profile.userId));
  const draftId = avatarDraft?.userId === profile.userId ? avatarDraft.id : savedAvatarId;
  const selectedAvatar = ACCOUNT_AVATAR_PRESETS.find((preset) => preset.id === draftId);
  const avatarChanged = Boolean(selectedAvatar && selectedAvatar.id !== savedAvatarId);
  const savedAvatarSource =
    profile.accountAvatarPresetId && !profile.accountAvatarPresetId.startsWith("ip-")
      ? accountAvatarPresetSource(savedAvatarId)
      : (profile.avatarUrl ?? accountAvatarPresetSource(savedAvatarId));
  const avatarPreview = avatarChanged ? selectedAvatar?.source : savedAvatarSource;
  const busy = isBusy || isAvatarSaving;

  const openEditor = (chooseAvatar: boolean) => {
    setDisplayName(profile.displayName);
    setNicknameNotice(undefined);
    setAvatarNotice(undefined);
    setAvatarDraft(undefined);
    setIsAvatarPickerOpen(chooseAvatar);
    setEditingUser(profile.userId);
  };

  const saveAvatar = async () => {
    if (!avatarChanged || !selectedAvatar || busy || avatarSaveLock.current) return;
    avatarSaveLock.current = true;
    setIsAvatarSaving(true);
    setAvatarNotice(undefined);
    const presetId = selectedAvatar.id;
    const userId = profile.userId;
    try {
      if (useAccountStore.getState().snapshot.profile?.userId !== userId) return;
      await updateAvatar({ accountAvatarPresetId: presetId });
      if (useAccountStore.getState().snapshot.profile?.userId !== userId) return;
      let preferenceSaved = true;
      await saveSettings({ accountAvatarPresetId: presetId }).catch(() => {
        preferenceSaved = false;
      });
      if (useAccountStore.getState().snapshot.profile?.userId !== userId) return;
      setAvatarDraft(undefined);
      setIsAvatarPickerOpen(false);
      setAvatarNotice({
        text: preferenceSaved ? "头像已同步。" : "账号头像已保存，本机头像偏好同步失败。",
      });
    } catch (error) {
      if (useAccountStore.getState().snapshot.profile?.userId === userId) {
        setAvatarNotice({ text: accountErrorMessage(error), error: true });
      }
    } finally {
      avatarSaveLock.current = false;
      setIsAvatarSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="settings-section account-settings-card">
        <header className="account-settings-profile">
          <button
            type="button"
            className="account-settings-avatar"
            onClick={() => openEditor(true)}
            disabled={busy}
            aria-haspopup="dialog"
            aria-label="更换头像"
          >
            {savedAvatarSource ? <img src={savedAvatarSource} alt="账号头像" /> : <UserRound />}
            <span>
              <Camera />
            </span>
          </button>
          <div className="account-profile-identity">
            <div className="account-profile-name">
              <h2>{profile.displayName}</h2>
              <span className="account-profile-id">
                用户 ID <code>{profile.userId}</code>
              </span>
              <button
                type="button"
                className="account-edit-profile"
                aria-haspopup="dialog"
                disabled={busy}
                onClick={() => openEditor(false)}
              >
                <Pencil size={14} aria-hidden="true" /> 编辑资料
              </button>
            </div>
            <p>@{profile.username}</p>
          </div>
          <span className="account-verified-badge">
            <ShieldCheck /> 已登录
          </span>
        </header>

        {snapshot.developmentConnection ? (
          <div className="account-development-connection" role="status">
            当前使用开发测试连接（房间未启用 TLS）；密码与 Session 刷新仍只访问 Supabase HTTPS。
          </div>
        ) : null}

        <div className="account-settings-columns">
          <div className="account-settings-details">
            <PersonalAlmanacSettings
              key={profile.userId}
              userId={profile.userId}
              editing={editingUser === profile.userId}
              onDismiss={() => setEditingUser(undefined)}
              profileEditor={
                <>
                  <section className="account-profile-avatar-editor" aria-label="头像">
                    <button
                      type="button"
                      className="account-profile-avatar-row"
                      aria-label={isAvatarPickerOpen ? "收起头像选项" : "更换头像"}
                      aria-expanded={isAvatarPickerOpen}
                      disabled={busy}
                      onClick={() => {
                        if (isAvatarPickerOpen) setAvatarDraft(undefined);
                        setAvatarNotice(undefined);
                        setIsAvatarPickerOpen(!isAvatarPickerOpen);
                      }}
                    >
                      <span className="account-profile-avatar-preview">
                        {avatarPreview ? (
                          <img
                            src={avatarPreview}
                            alt={avatarChanged ? "待保存的头像" : "当前头像"}
                          />
                        ) : (
                          <UserRound size={22} aria-hidden="true" />
                        )}
                      </span>
                      <span>更换头像</span>
                      <ChevronDown size={16} aria-hidden="true" />
                    </button>
                    {isAvatarPickerOpen ? (
                      <>
                        <div
                          className="account-settings-avatar-picker"
                          role="radiogroup"
                          aria-label="内置头像"
                        >
                          {ACCOUNT_AVATAR_PRESETS.map((preset) => {
                            const isSelected = preset.id === selectedAvatar?.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                role="radio"
                                aria-checked={isSelected}
                                title={preset.name}
                                className={isSelected ? "is-selected" : ""}
                                disabled={busy}
                                onClick={() => {
                                  setAvatarNotice(undefined);
                                  setAvatarDraft({ userId: profile.userId, id: preset.id });
                                }}
                              >
                                <img src={preset.source} alt={preset.name} />
                                {isSelected ? <Check aria-hidden="true" /> : null}
                              </button>
                            );
                          })}
                        </div>
                        <div className="account-profile-avatar-actions">
                          <Button
                            variant="secondary"
                            disabled={busy || !avatarChanged}
                            onClick={() => void saveAvatar()}
                          >
                            {isAvatarSaving ? "保存中…" : "保存头像"}
                          </Button>
                        </div>
                      </>
                    ) : null}
                    {avatarNotice ? (
                      <p role={avatarNotice.error ? "alert" : "status"}>{avatarNotice.text}</p>
                    ) : null}
                  </section>
                  <form
                    className="account-nickname-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveDisplayName();
                    }}
                  >
                    <label>
                      <span>昵称</span>
                      <input
                        value={displayName}
                        maxLength={32}
                        onChange={(event) => {
                          setDisplayName(event.target.value);
                          setNicknameNotice(undefined);
                        }}
                      />
                    </label>
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={
                        busy || !displayName.trim() || displayName.trim() === profile.displayName
                      }
                    >
                      {isBusy ? "保存中…" : "保存昵称"}
                    </Button>
                    {nicknameNotice ? (
                      <p role={nicknameNotice.error ? "alert" : "status"}>{nicknameNotice.text}</p>
                    ) : null}
                  </form>
                </>
              }
            />
          </div>
          <AccountRoomsPanel userId={profile.userId} onContentReady={onContentReady} />
        </div>
      </section>

      <section className="settings-section account-settings-danger">
        <div>
          <strong>退出账号</strong>
          <p>本地录音、模型和设置不会被删除。</p>
        </div>
        <Button variant="danger" disabled={busy} onClick={() => void logout()}>
          <LogOut /> 退出登录
        </Button>
      </section>
    </div>
  );
};
