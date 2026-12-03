export function TranscriptionSourceOptions({
  isOffline,
  allowOffline = false,
}: {
  isOffline: boolean;
  allowOffline?: boolean;
}) {
  return (
    <>
      <option value="cloud">云端</option>
      <option value="hybrid">云端 + 本地辅助</option>
      <option value="custom">自定义语音 API</option>
      {allowOffline ? (
        <option value="local">本地离线</option>
      ) : isOffline ? (
        <option value="local" hidden disabled>
          本地离线（当前配置）
        </option>
      ) : null}
    </>
  );
}
