import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { Copy } from "lucide-react";
import {
  getPersonalAlmanacLifeNumber,
  getPersonalAlmanacStarSign,
  getShanghaiCalendarDate,
  parsePersonalAlmanacProfile,
  type PersonalAlmanacProfile,
  type PersonalAlmanacState,
} from "@private-voice/shared";
import { usePersonalAlmanac } from "../../features/account/usePersonalAlmanac";
import { getDailyReading, loadDailySky } from "../../features/account/dailyAstrology";
import { useVisibleInterval } from "../../hooks/useVisualVisibility";
import { useAccountStore } from "../../store/accountStore";
import { useAppStore } from "../../store/appStore";
import { AppDialog, DialogPending } from "../base/AppDialog";
import { DialogCloseButton } from "../base/DialogCloseButton";
import "./PersonalAlmanac.css";

type AlmanacControls = ReturnType<typeof usePersonalAlmanac>;

function PersonalAlmanacForm({
  profile,
  busy,
  intro,
  onSave,
  onSkip,
}: {
  profile: PersonalAlmanacProfile;
  busy: boolean;
  intro?: boolean;
  onSave: (profile: PersonalAlmanacProfile) => void;
  onSkip?: () => void;
}) {
  const [month, setMonth] = useState(profile.birthday?.slice(0, 2) ?? "");
  const [day, setDay] = useState(profile.birthday?.slice(3) ?? "");
  const [year, setYear] = useState(profile.birthYear?.toString() ?? "");
  const [error, setError] = useState("");
  const currentYear = Number(getShanghaiCalendarDate().slice(0, 4));
  const birthDetails = {
    birthday: month && day ? `${month}-${day}` : undefined,
    birthYear: year ? Number(year) : undefined,
  };
  const starSign = getPersonalAlmanacStarSign(birthDetails);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    let next: PersonalAlmanacProfile;
    try {
      if (Boolean(month) !== Boolean(day)) throw Error("incomplete_birthday");
      next = parsePersonalAlmanacProfile(
        {
          ...birthDetails,
          tone: profile.tone,
        },
        currentYear,
      );
    } catch {
      setError("请确认出生月日和年份。");
      return;
    }
    setError("");
    onSave(next);
  };
  return (
    <form className="personal-almanac-form" onSubmit={submit}>
      <div className="personal-almanac-fields">
        <div className="personal-almanac-birthday">
          <span>出生月日</span>
          <div>
            <select
              aria-label="出生月份"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            >
              <option value="">月</option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={String(i + 1).padStart(2, "0")}>
                  {i + 1} 月
                </option>
              ))}
            </select>
            <select
              aria-label="出生日期"
              value={day}
              onChange={(event) => setDay(event.target.value)}
            >
              <option value="">日</option>
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i} value={String(i + 1).padStart(2, "0")}>
                  {i + 1} 日
                </option>
              ))}
            </select>
          </div>
        </div>
        <label>
          出生年份（选填）
          <input
            type="number"
            min={1900}
            max={currentYear}
            placeholder="选填"
            value={year}
            onChange={(event) => setYear(event.target.value)}
          />
        </label>
      </div>
      <output className="personal-almanac-birth-sign">
        <span>星座</span>
        {starSign ? <strong>{starSign}</strong> : <span>按出生月日推算</span>}
      </output>
      {error ? <p role="alert">{error}</p> : null}
      <div className="personal-almanac-actions">
        {onSkip ? (
          <button
            type="button"
            className="personal-almanac-button"
            disabled={busy}
            onClick={onSkip}
          >
            先抽一签
          </button>
        ) : null}
        <button type="submit" className="personal-almanac-button is-primary" disabled={busy}>
          {intro ? "保存并抽签" : "保存资料"}
        </button>
      </div>
    </form>
  );
}

export function PersonalAlmanacTicket({ state }: { state: PersonalAlmanacState }) {
  if (!state.sign) return null;
  return (
    <DailyFortune
      date={state.sign.date}
      starSign={getPersonalAlmanacStarSign(state.profile)}
      luckyNumber={state.sign.luckyNumber}
      lifeNumber={getPersonalAlmanacLifeNumber(state.profile)}
    />
  );
}

export function DailyFortune({
  date,
  reveal,
  starSign,
  luckyNumber,
  lifeNumber,
  onEdit,
  onDraw,
  onRetry,
}: {
  date: string;
  reveal?: boolean;
  starSign?: PersonalAlmanacProfile["starSign"];
  luckyNumber?: number;
  lifeNumber?: number;
  onEdit?: () => void;
  onDraw?: () => void;
  onRetry?: () => void;
}) {
  const pushToast = useAppStore((store) => store.pushToast);
  const titleId = useId();
  const [sky, setSky] = useState<Awaited<ReturnType<typeof loadDailySky>>>();
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    let active = true;
    void loadDailySky(date).then(
      (result) => {
        if (active) setSky(result);
      },
      () => {
        if (active) setFailed(date);
      },
    );
    return () => {
      active = false;
    };
  }, [date]);
  const today = sky?.date === date ? sky : undefined;
  const line = today ? getDailyReading(today, starSign) : undefined;
  const copy = () => {
    if (!line) return;
    void window.desktopApi.clipboard.writeText(line).then(
      () => pushToast({ tone: "success", title: "签文已复制" }),
      () => pushToast({ tone: "warning", title: "签文暂时无法复制" }),
    );
  };
  return (
    <section
      className="personal-almanac-ticket"
      aria-labelledby={titleId}
      data-first-reveal={Boolean(reveal && line) || undefined}
    >
      <div className="personal-almanac-ticket-heading">
        <h3 id={titleId}>{starSign ? `${starSign} · 今日运势` : "今日星象"}</h3>
        {onEdit ? (
          <button className="personal-almanac-text-button" type="button" onClick={onEdit}>
            {starSign ? "编辑生日" : "填写生日"}
          </button>
        ) : null}
        {!onEdit && line && luckyNumber !== undefined ? (
          <button
            type="button"
            className="personal-almanac-copy"
            aria-label="复制签文"
            title="复制签文"
            onClick={copy}
          >
            <Copy size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <p className="personal-almanac-ticket-reading">
        {line ?? (failed === date ? "今日星象暂时无法加载。" : "正在查看今日星象…")}
      </p>
      <div className="personal-almanac-ticket-meta">
        {today ? (
          <span title="以北京时间中午的星象为准">
            {starSign ? "今日星象 · " : ""}太阳{today.sun} · 月亮{today.moon}
          </span>
        ) : null}
        <div className="personal-almanac-ticket-numbers">
          {luckyNumber !== undefined ? (
            <span title="同一个账号当天看到的数字相同">
              今日幸运数字 <b>{luckyNumber}</b>
            </span>
          ) : null}
          {lifeNumber !== undefined ? (
            <span title="按完整出生日期计算，本命数字不会每天变化">
              本命数字 <b>{lifeNumber}</b>
            </span>
          ) : null}
          {onDraw ? (
            <button className="personal-almanac-text-button" type="button" onClick={onDraw}>
              先抽一签
            </button>
          ) : null}
          {onRetry ? (
            <button className="personal-almanac-text-button" type="button" onClick={onRetry}>
              重试个人运势
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export function PersonalAlmanacIntro({
  controls,
  onDismiss,
  showTicket = false,
  editing = false,
}: {
  controls: AlmanacControls;
  onDismiss: () => void;
  showTicket?: boolean;
  editing?: boolean;
}) {
  const { state, error, busy, run } = controls;
  const [open, setOpen] = useState(true);
  const draw = async (profile?: PersonalAlmanacProfile) => {
    if (profile && !(await run({ action: "save", profile }))) return;
    if (editing) {
      setOpen(false);
      return;
    }
    const result = await run({ action: "draw" });
    if (result?.sign && !showTicket) setOpen(false);
  };
  return (
    <AlmanacProfileDialog
      open={open}
      title={
        showTicket && state?.sign ? "今天这张签" : editing ? "星座与生日" : "把今天的签做成你的"
      }
      onDismiss={() => setOpen(false)}
      onAfterDismiss={onDismiss}
    >
      {showTicket && state?.sign ? (
        <PersonalAlmanacTicket state={state} />
      ) : (
        <>
          <p>
            {editing
              ? "出生月日用来推算星座。年份选填。"
              : "填出生月日就能看自己的星座运势，也可以先跳过。"}
          </p>
          {state ? (
            <PersonalAlmanacForm
              key={JSON.stringify(state.profile)}
              profile={state.profile}
              busy={busy}
              intro={!editing}
              onSave={(profile) => void draw(profile)}
              onSkip={editing ? undefined : () => void draw()}
            />
          ) : busy ? (
            <DialogPending label="正在打开抽签资料…" />
          ) : (
            <button
              type="button"
              className="personal-almanac-button"
              onClick={() => void run({ action: "read" })}
            >
              重新读取
            </button>
          )}
          {error ? <p role="alert">{error}</p> : null}
        </>
      )}
    </AlmanacProfileDialog>
  );
}

function AlmanacProfileDialog({
  open,
  title,
  onDismiss,
  onAfterDismiss,
  account = false,
  children,
}: {
  open: boolean;
  title: string;
  onDismiss: () => void;
  onAfterDismiss?: () => void;
  account?: boolean;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <AppDialog
      open={open}
      onDismiss={onDismiss}
      onAfterDismiss={onAfterDismiss}
      className={
        account ? "personal-almanac-dialog account-profile-dialog" : "personal-almanac-dialog"
      }
      aria-labelledby={titleId}
    >
      <DialogCloseButton
        className="personal-almanac-close"
        label="关闭编辑资料"
        onClick={onDismiss}
      />
      <h2 id={titleId}>{title}</h2>
      {children}
    </AppDialog>
  );
}

function RegistrationSignDialog({ userId }: { userId: string }) {
  const controls = usePersonalAlmanac(userId, true);
  const dismiss = useAccountStore((store) => store.dismissSignIntro);
  return <PersonalAlmanacIntro controls={controls} onDismiss={dismiss} showTicket />;
}

export function RegistrationAlmanacIntro() {
  const userId = useAccountStore((store) => store.snapshot.profile?.userId);
  const pendingUser = useAccountStore((store) => store.signIntroUserId);
  return userId && userId === pendingUser ? (
    <RegistrationSignDialog key={userId} userId={userId} />
  ) : null;
}

export function PersonalAlmanacSettings({
  userId,
  editing,
  onDismiss,
  profileEditor,
}: {
  userId: string;
  editing: boolean;
  onDismiss: () => void;
  profileEditor: ReactNode;
}) {
  const [date, setDate] = useState(() => getShanghaiCalendarDate());
  useVisibleInterval(() => setDate(getShanghaiCalendarDate()), 30_000);
  const controls = usePersonalAlmanac(userId, true, date);
  const { state, busy } = controls;
  const profile = state?.profile;
  const [month, day] = profile?.birthday?.split("-") ?? [];
  const birthday = month && day ? `${Number(month)} 月 ${Number(day)} 日` : undefined;
  const empty = state ? "未填写" : busy ? "读取中…" : "暂未读到";

  return (
    <section className="account-personal-details" aria-label="星座与生日">
      <h3>星座与生日</h3>
      <dl>
        <div>
          <dt>星座</dt>
          <dd>{profile ? (getPersonalAlmanacStarSign(profile) ?? "待填写生日") : empty}</dd>
        </div>
        <div>
          <dt>生日</dt>
          <dd>{birthday ?? empty}</dd>
        </div>
        {profile?.birthYear ? (
          <div>
            <dt>出生年份</dt>
            <dd>{profile.birthYear} 年</dd>
          </div>
        ) : null}
      </dl>
      <p>供今日运势使用，仅自己可见。</p>
      <AlmanacProfileDialog open={editing} title="编辑资料" account onDismiss={onDismiss}>
        {profileEditor}
        <AlmanacSettingsFields controls={controls} />
      </AlmanacProfileDialog>
    </section>
  );
}

function AlmanacSettingsFields({ controls }: { controls: AlmanacControls }) {
  const [notice, setNotice] = useState("");
  const { state, busy, error, run } = controls;
  return (
    <section className="personal-almanac-settings-body" aria-label="星座与生日">
      <h3>星座与生日</h3>
      {state ? (
        <PersonalAlmanacForm
          key={JSON.stringify(state.profile)}
          profile={state.profile}
          busy={busy}
          onSave={async (profile) => {
            setNotice("");
            if (await run({ action: "save", profile })) setNotice("星座与生日已保存。");
          }}
        />
      ) : busy ? (
        <DialogPending label="正在读取抽签资料…" />
      ) : (
        <button
          type="button"
          className="personal-almanac-button"
          onClick={() => void run({ action: "read" })}
        >
          重新读取
        </button>
      )}
      {error ? <p role="alert">{error}</p> : notice ? <p role="status">{notice}</p> : null}
    </section>
  );
}
