import type { CloudAiAdminSnapshot } from "@private-voice/shared";
import type { ReactNode } from "react";
import {
  AUTO_AWAY_IDLE_SECONDS,
  AUTO_RETURN_ACTIVE_SECONDS,
  IDLE_POLL_INTERVAL_MS,
} from "../../features/room/autoAway";

const enabled = (value: boolean) => (value ? "已开启" : "已关闭");
const seconds = (ms: number) => ms / 1_000;
const minutes = (ms: number) => ms / 60_000;
const days = (ms: number) => ms / 86_400_000;
const providerNames = { cloud: "内置云端", local: "本地模型", custom: "自定义语音 API" };

function RuleCard({ title, rows }: { title: string; rows: Array<[string, ReactNode]> }) {
  return (
    <section className="rounded-xl border border-[#d8e5f5] bg-white/65 p-3">
      <h3 className="font-semibold text-[#344d6c]">{title}</h3>
      <dl className="mt-2 space-y-2 text-sm">
        {rows.map(([name, value]) => (
          <div className="grid grid-cols-[minmax(5em,auto)_1fr] gap-2" key={name}>
            <dt className="font-medium text-[#496581]">{name}</dt>
            <dd className="min-w-0 break-words text-[#526985]">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function CloudAiOperationsOverview({ snapshot }: { snapshot: CloudAiAdminSnapshot }) {
  const { assistantPolicy, deviceOperations } = snapshot;
  const voice = deviceOperations?.dictation;
  const recordings = deviceOperations?.recordings;
  const temporaryFiles = deviceOperations?.temporaryFiles;
  const storageCleanup = deviceOperations?.storageCleanup;
  const background = deviceOperations?.background;
  const voiceRows: Array<[string, ReactNode]> = voice
    ? [
        ["识别来源", providerNames[voice.provider]],
        [
          "收音等待",
          `短句停顿约 ${seconds(voice.shortPauseMs)} 秒，长句约 ${seconds(voice.longPauseMs)} 秒，单次最多录 ${seconds(voice.maximumCaptureMs)} 秒。`,
        ],
      ]
    : [];
  return (
    <details className="rounded-2xl border border-[#d8e5f5] bg-[#eff6ff] p-3">
      <summary className="cursor-pointer font-semibold text-[#344d6c]">后台行为与规则</summary>
      <div className="mt-3 grid gap-2 xl:grid-cols-2">
        <RuleCard
          title="助手问答与语音输入"
          rows={[
            [
              "问答范围",
              "文字问答、游戏问题、房间语音记录。代码编写与调试、工具调用、生成图片或文件均被限制。",
            ],
            [
              "云端额度",
              assistantPolicy
                ? `每题 ${assistantPolicy.questionMaxChars} 字符，最多 ${assistantPolicy.answerMaxTokens} 输出令牌。每个账号每分钟 ${assistantPolicy.requestsPerMinute} 次。`
                : "当前服务端尚未报告问答限制。",
            ],
            ...voiceRows,
          ]}
        />
        {recordings && (
          <RuleCard
            title="录音自动清理"
            rows={[
              ["自动清理", enabled(recordings.cleanupEnabled)],
              ["静音判定", `完整检测的峰值 ≤ ${recordings.silencePeakDb} dBFS。`],
              [
                "短录音",
                `${enabled(recordings.shortCleanupEnabled)}，上限 ${minutes(recordings.shortRecordingMs)} 分钟。`,
              ],
              [
                "扫描时机",
                `启动 ${seconds(recordings.firstRunDelayMs)} 秒后、每 ${minutes(recordings.intervalMs)} 分钟、以及房间录音保存后。每轮最多检查 ${recordings.filesPerCycle} 个。`,
              ],
              [
                "保护范围",
                `保留收藏、带标记、读不出的录音。后台扫描跳过最近 ${minutes(recordings.activeFileGraceMs)} 分钟更新的文件。`,
              ],
              ["容量提示", `${recordings.quotaGb} GB。达到上限后，仍按上面的条件筛选。`],
              [
                "回收站",
                `清理先移入回收站。保留 ${days(recordings.recycleRetentionMs)} 天，到期清理录音及关联转写和音轨。`,
              ],
            ]}
          />
        )}
        {temporaryFiles && (
          <RuleCard
            title="临时文件维护"
            rows={[
              [
                "转写缓存",
                `开启全局自动清理后，清理专用临时目录中闲置满 ${days(temporaryFiles.staleAfterMs)} 天的旧 WAV，每次最多 ${temporaryFiles.maximumRemovals} 个。`,
              ],
              ["文件保护", "核对文件归属与使用状态，保留仍被进程使用的文件。"],
              [
                "助手录音",
                "内置云端直接在内存里提交。本地或自定义语音转写使用的临时片段随任务清除。",
              ],
            ]}
          />
        )}
        {storageCleanup && (
          <RuleCard
            title="全局存储清理"
            rows={[
              ["手动检查", `按 ${storageCleanup.manualDays} 天的闲置条件筛选，勾选确认后清理。`],
              [
                "自动清理",
                `${enabled(storageCleanup.enabled)}。清理闲置满 ${storageCleanup.automaticDays} 天的可清理项目，录音仍遵循回收站及保护规则。`,
              ],
            ]}
          />
        )}
        {background && (
          <RuleCard
            title="后台识别和自动任务"
            rows={[
              [
                "游戏状态",
                `${enabled(background.gameDetectionEnabled)}，随前台活动更新，约每 ${seconds(background.activityFallbackMs)} 秒补查。`,
              ],
              [
                "自动离开",
                `在房间内每 ${seconds(IDLE_POLL_INTERVAL_MS)} 秒检查一次。系统空闲满 ${AUTO_AWAY_IDLE_SECONDS / 60} 分钟时自动离座，检测到最近 ${AUTO_RETURN_ACTIVE_SECONDS} 秒内有操作时自动回座。`,
              ],
              ["动态天气", enabled(background.weatherEnabled)],
              ["进房录音", enabled(background.autoRecordEnabled)],
              ["游戏标记", enabled(background.autoGameMarkerEnabled)],
              ["房间摘要上传", enabled(background.publishRecapEnabled)],
              [
                "自动更新检查",
                `${enabled(background.updateCheckEnabled)}。安装版在通话或分享时延后下载，已下载更新可在退出时安装。`,
              ],
            ]}
          />
        )}
      </div>
    </details>
  );
}
