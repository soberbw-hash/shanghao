import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(process.cwd(), "../..");
const read = (relativePath: string) => readFileSync(path.join(root, relativePath), "utf8");

test("webrtc prefers domestic stun and buffers early ICE candidates", () => {
  const source = read("packages/webrtc/src/createPeer.ts");

  assert.equal(source.includes("stun:stun.qq.com:3478"), true);
  assert.equal(source.includes("stun:stun.miwifi.com:3478"), true);
  assert.equal(source.includes("stun:stun.chat.bilibili.com:3478"), true);
  assert.equal(source.includes("pendingIceCandidates"), true);
  assert.equal(source.includes("flushPendingIceCandidates"), true);
  assert.equal(source.includes("MAX_PENDING_ICE_CANDIDATES = 64"), true);
  assert.equal(source.includes('reason: "queue_limit"'), true);
});

test("webrtc voice and screen transport adapt to weak networks", () => {
  const peer = read("packages/webrtc/src/createPeer.ts");
  const peerStatsMonitor = read("apps/desktop/src/renderer/src/features/room/PeerStatsMonitor.ts");

  assert.equal(peer.includes("useinbandfec=1"), true);
  assert.equal(peer.includes("usedtx=1"), true);
  assert.equal(peer.includes("maxplaybackrate=48000"), true);
  assert.equal(peer.includes("maxaveragebitrate=24000"), true);
  assert.equal(peer.includes("NetworkAdaptationTier"), true);
  assert.equal(peer.includes("scaleResolutionDownBy"), true);
  assert.equal(peer.includes("availableOutgoingBitrateBps"), true);
  assert.equal(peer.includes("availableOutgoingBitrate < 100_000"), true);
  assert.equal(peer.includes("this.pendingRecoverySamples < 3"), true);
  assert.equal(peerStatsMonitor.includes("peer.adaptToNetwork(stats)"), true);
  assert.equal(peerStatsMonitor.includes("onAdaptationChanged"), true);
});

test("room client keeps relay playback until connected WebRTC audio is actually playable", () => {
  const source = read("apps/desktop/src/renderer/src/features/room/roomClient.ts");
  const relay = read("apps/desktop/src/renderer/src/features/room/signalingAudioRelay.ts");
  const fallback = read("apps/desktop/src/renderer/src/features/audio/AudioFallbackController.ts");
  const mixer = read("apps/desktop/src/renderer/src/features/audio/RemoteAudioMixer.ts");
  const trackPolicy = read("apps/desktop/src/renderer/src/features/audio/remoteAudioTrack.ts");
  const pathPolicy = read("apps/desktop/src/renderer/src/features/room/peerAudioPath.ts");

  assert.equal(source.includes('if (state === "connected")'), true);
  assert.equal(source.includes("this.webrtcConnectedPeerIds.add(targetPeerId)"), true);
  assert.equal(source.includes("this.webrtcAudioPeerIds.add(targetPeerId)"), true);
  assert.equal(source.includes("syncPeerMediaPath(targetPeerId"), true);
  assert.equal(source.includes("remoteAudioTrackReady"), true);
  assert.equal(source.includes("hasPlayableAudioTrack(stream)"), true);
  assert.equal(source.includes("webrtcFlowingPeerIds"), true);
  assert.equal(source.includes("Remote audio RTP is flowing"), true);
  assert.equal(source.includes("isPeerAudioPathReady"), true);
  assert.equal(source.includes('type: "audio_path_state"'), true);
  assert.equal(source.includes("relayRequestedByPeerIds"), true);
  assert.equal(source.includes("advertiseAudioPathState"), true);
  assert.equal(
    source.includes('this.audioFallback?.markPeerPath(targetPeerId, "webrtc", reason)'),
    true,
  );
  assert.equal(fallback.includes("class AudioFallbackController"), true);
  assert.equal(fallback.includes("markPeerPath"), true);
  assert.equal(pathPolicy.includes("hasInboundRtpFlow"), true);
  assert.equal(pathPolicy.includes("isStalled"), true);
  assert.equal(source.includes('state === "closed"'), true);
  assert.equal(relay.includes("RELAY_SAMPLE_RATE = 16_000"), true);
  assert.equal(relay.includes("MAX_PACKET_AGE_MS = 3_000"), true);
  assert.equal(mixer.includes("MAX_RELAY_QUEUE_DURATION_MS = 700"), true);
  assert.equal(mixer.includes("MAX_RELAY_QUEUE_CHUNKS = 36"), true);
  assert.equal(trackPolicy.includes('track.readyState === "live" && track.enabled'), true);
  assert.equal(trackPolicy.includes("track.muted"), false);
  assert.equal(relay.includes('codec: "mulaw"'), true);
  assert.equal(relay.includes('message.codec === "mulaw"'), true);
  assert.equal(relay.includes("new AudioWorkletNode"), true);
  assert.equal(relay.includes("script_processor_fallback_started"), true);
  assert.equal(relay.includes("droppedExpiredChunks"), true);
  assert.equal(relay.includes("serverClockOffsetMs"), true);
  assert.equal(relay.includes("audioStreamEpoch"), true);
  assert.equal(relay.includes("audio_resync_request"), true);
  assert.equal(mixer.includes("context.currentTime"), true);
  assert.equal(relay.includes("private readonly context = new AudioContext"), false);
});

test("room flow uses immutable room IDs without a direct host mode", () => {
  const client = read("apps/desktop/src/renderer/src/features/room/roomClient.ts");
  const hook = read("apps/desktop/src/renderer/src/hooks/useRoomState.ts");
  const protocol = read("packages/signaling/src/protocol.ts");

  assert.equal(client.includes('type: "join_channel"'), true);
  assert.equal(client.includes('type: "leave_channel"'), true);
  assert.equal(client.includes("joinChannelSent"), true);
  assert.equal(client.includes("join_room"), false);
  assert.equal(hook.includes("connectToRoom"), true);
  assert.equal(hook.includes("startHost"), false);
  assert.equal(protocol.includes("JoinChannelMessage"), true);
  assert.equal(protocol.includes("JoinRoomMessage"), false);
});

test("webrtc diagnostics report selected path, packet loss, and jitter", () => {
  const source = read("packages/webrtc/src/stats.ts");

  assert.equal(source.includes("packetsReceived"), true);
  assert.equal(source.includes("packetLossPercent"), true);
  assert.equal(source.includes('candidateType === "relay"'), true);
  assert.equal(source.includes("connectionType ="), true);
  assert.equal(source.includes("selected === true"), true);
  assert.equal(source.includes("nominated === true"), true);
  assert.equal(source.includes("availableOutgoingBitrate"), true);
});

test("relay status checks both health endpoint and websocket", () => {
  const relayStatus = read("apps/desktop/src/main/relay-status.ts");

  assert.equal(relayStatus.includes('healthUrl.pathname = "/health"'), true);
  assert.equal(relayStatus.includes("probeHealth(normalizedUrl)"), true);
  assert.equal(relayStatus.includes("probeWebSocket(normalizedUrl)"), true);
  assert.equal(relayStatus.includes("const isReachable = isWebSocketReachable"), true);
});

test("room client preserves peers and self-heals signaling and media indefinitely", () => {
  const source = read("apps/desktop/src/renderer/src/features/room/roomClient.ts");
  const hook = read("apps/desktop/src/renderer/src/hooks/useRoomState.ts");
  const recovery = read("apps/desktop/src/renderer/src/features/room/PeerRecoveryCoordinator.ts");

  assert.equal(source.includes("MAX_RECONNECT_ATTEMPTS"), false);
  assert.equal(recovery.includes('type: "peer_restart_request"'), true);
  assert.equal(recovery.includes("schedule("), true);
  assert.equal(recovery.includes("connection_timeout"), true);
  const connectionWatchdog = recovery.slice(
    recovery.indexOf("watchConnection("),
    recovery.indexOf("schedule(peerId", recovery.indexOf("watchConnection(")),
  );
  assert.equal(connectionWatchdog.includes("!this.options.connectedPeerIds.has(peerId)"), true);
  assert.equal(connectionWatchdog.includes("!this.options.readyPeerIds.has(peerId)"), false);
  assert.equal(source.includes("this.peerRecovery.clear(peerId, true);"), true);
  assert.equal(source.includes("this.peerRecovery.clear(targetPeerId, true);"), true);
  assert.equal(source.includes("DEFAULT_ICE_SERVERS"), true);
  assert.equal(source.includes("[...DEFAULT_ICE_SERVERS, ...relayIceServers]"), true);
  assert.equal(source.includes("Ignored stale room snapshot"), true);
  assert.equal(source.includes("snapshot.revision <= this.lastSnapshotRevision"), true);
  assert.equal(source.includes("this.clearPeers();\n      this.reconnect();"), false);
  assert.equal(hook.includes("cleanupPreviousSession"), true);
  assert.equal(hook.includes("peerId: sharedPeerId"), false);
});

test("audio backpressure drops realtime frames instead of queueing stale audio", () => {
  const bridge = read("apps/desktop/src/main/signaling-client.ts");
  const server = read("packages/signaling/src/signaling-send.ts");
  assert.equal(bridge.includes("bufferedAmount >= 512 * 1024"), true);
  assert.equal(bridge.includes("droppedByBackpressure"), true);
  assert.equal(bridge.includes("maxBufferedAmount"), true);
  assert.equal(server.includes("MAX_REALTIME_SOCKET_BUFFER_BYTES"), true);
  assert.equal(server.includes("dropping stale realtime payload for slow client"), true);
  assert.equal(
    server.includes('payload.type === "audio_chunk" || payload.type === "screen_frame"'),
    true,
  );
});

test("room joining uses acknowledgement and snapshot recovery without logging raw signaling data", () => {
  const client = read("apps/desktop/src/renderer/src/features/room/roomClient.ts");
  const presence = read("apps/desktop/src/renderer/src/features/room/PresenceCoordinator.ts");
  const hook = read("apps/desktop/src/renderer/src/hooks/useRoomState.ts");
  const diagnostics = read("apps/desktop/src/main/diagnostics.ts");

  assert.equal(client.includes('case "join_ack"'), true);
  assert.equal(client.includes('type: "request_snapshot"'), true);
  assert.equal(client.includes("RoomConnectionState.WaitingSnapshot"), true);
  assert.match(client, /"room_snapshot_timeout"\s*:\s*"join_ack_timeout"/);
  assert.equal(client.includes("this.lastSnapshotRevision = 0;"), true);
  assert.equal(hook.includes("summarizeSignalingEvent"), true);
  assert.equal(hook.includes("ROUTINE_SIGNAL_MESSAGE_TYPES"), true);
  assert.equal(hook.includes("...payload,"), false);
  assert.equal(presence.includes("normalizePresenceGameName(gameName)"), true);
  assert.equal(presence.includes('gameName: desired.gameName ?? ""'), true);
  assert.equal(client.includes("payload.code === 4400"), true);
  assert.equal(client.includes('new Error("signaling_protocol_rejected")'), true);
  assert.equal(client.includes("this.settlePendingConnection(error)"), true);
  assert.equal(diagnostics.includes("MAX_LOG_FILE_BYTES"), true);
  assert.equal(diagnostics.includes("compactOversizedLogs"), true);
  assert.equal(diagnostics.includes("EXPORT_LOG_TAIL_BYTES"), true);
  assert.equal(diagnostics.includes('"log-stats.json"'), true);
});

test("windows executable and shortcut use approved v4 icons", () => {
  const builder = read("apps/desktop/electron-builder.yml");
  const installer = read("apps/desktop/build/installer.nsh");
  const mainWindow = read("apps/desktop/src/main/window.ts");

  assert.equal(builder.includes("icon: shanghao-icon-v4.ico"), true);
  assert.equal(builder.includes("signAndEditExecutable: true"), true);
  assert.equal(builder.includes("requestedExecutionLevel: asInvoker"), true);
  assert.equal(builder.includes("afterPack: scripts/after-pack.cjs"), true);
  assert.equal(read("apps/desktop/scripts/after-pack.cjs").includes("writeInstallManifest"), true);
  assert.equal(installer.includes("shanghao-shortcut-v4.ico"), true);
  assert.equal(mainWindow.includes("window.setAppDetails({"), true);
  assert.equal(mainWindow.includes("appIconPath: getIconPath()"), true);
  assert.equal(mainWindow.includes("appId: getWindowsAppId()"), true);
  const identity = read("apps/desktop/src/main/development-shortcuts.ts");
  assert.match(identity, /app.isPackaged\s*\?\s*APP_ID/);
  assert.equal(identity.includes("`${APP_ID}.dev`"), true);
  assert.match(mainWindow, /skipTaskbar: isVisualCapture\(\)/);
  assert.match(mainWindow, /platformService\.isWindows && !isVisualCapture\(\)/);
  assert.match(
    read("apps/desktop/src/main/index.ts"),
    /platformService\.isWindows && !isVisualCapture\(\)\)\s+app\.setAppUserModelId/,
  );
  assert.match(
    read("apps/desktop/src/main/index.ts"),
    /if \(!isVisualCapture\(\)\) \{\s+if \(process\.defaultApp\) \{\s+app\.removeAsDefaultProtocolClient/,
  );
});

test("AI voice memory remains local and legacy server LLM proxy paths stay removed", () => {
  assert.equal(existsSync(path.join(root, "apps/desktop/src/main/llm-service.ts")), false);
  assert.equal(
    existsSync(path.join(root, "apps/desktop/src/renderer/src/features/chat/llmService.ts")),
    false,
  );
  assert.equal(existsSync(path.join(root, "packages/signaling/src/llm-proxy.ts")), false);
  for (const sourcePath of [
    "packages/shared/src/constants/ipc.ts",
    "packages/shared/src/types/ipc.types.ts",
    "packages/signaling/src/server.ts",
    "apps/desktop/src/preload/index.ts",
  ]) {
    const source = read(sourcePath);
    assert.equal(/chatWithLLM|shouldCallLLM|SHANGHAO_LLM|\/llm\//i.test(source), false);
  }
});

test("main process guards ipc pushes after windows are destroyed", () => {
  const ipc = read("apps/desktop/src/main/ipc.ts");
  const shortcuts = read("apps/desktop/src/main/shortcuts.ts");
  const overlay = read("apps/desktop/src/main/overlay-window.ts");
  const safeSend = read("apps/desktop/src/main/safe-web-contents.ts");

  assert.equal(ipc.includes("sendToWindow(getMainWindow()"), true);
  assert.equal(shortcuts.includes("sendToWindow(this.windowProvider()"), true);
  assert.equal(overlay.includes("sendToWindow(window"), true);
  assert.equal(safeSend.includes("window.webContents.isDestroyed()"), true);
  assert.equal(safeSend.includes("destroyed"), true);
});

test("second instance can recreate a development window closed to tray", () => {
  const main = read("apps/desktop/src/main/index.ts");
  assert.match(
    main,
    /const showWindow = \(\) => \{\s*if \(!mainWindow\) \{[\s\S]{0,300}?app\.emit\("activate"\);/,
  );
});

test("installer and updater quit paths clean background surfaces", () => {
  const main = read("apps/desktop/src/main/index.ts");
  const updates = read("apps/desktop/src/main/updates.ts");
  const installer = read("apps/desktop/build/installer.nsh");

  assert.equal(main.includes("QUIT_FOR_INSTALL_ARG"), true);
  assert.equal(main.includes("installer-second-instance"), true);
  assert.equal(main.includes("prepareForQuit"), true);
  assert.equal(main.includes("tray.destroy()"), true);
  assert.equal(main.includes("overlayController?.close()"), true);
  assert.equal(main.includes("shortcutsController?.dispose()"), true);
  assert.equal(updates.includes("before-quit-for-update"), true);
  assert.equal(updates.includes("beforeInstall?.()"), true);
  assert.equal(updates.includes("autoUpdater.quitAndInstall(true, true)"), true);
  assert.equal(updates.includes("autoUpdater.autoInstallOnAppQuit = true"), true);
  assert.equal(updates.includes('phase: "ready_to_restart"'), true);
  assert.equal(updates.includes("setBackgroundDownloadGuard"), true);
  assert.equal(updates.includes("download(manual = true)"), true);
  assert.equal(updates.includes("实时语音或屏幕分享"), true);
  assert.equal(main.includes("shouldDeferBackgroundDownload"), true);
  assert.equal(updates.includes("setTimeout(() => this.install()"), false);
  assert.equal(installer.includes("--shanghao-quit-for-install"), true);
  assert.equal(installer.includes('${nsProcess::FindProcess} "${PROCESS_NAME}" $R8'), true);
  assert.equal(
    installer.includes("Exec '\"${EXECUTABLE_PATH}\" --shanghao-quit-for-install'"),
    true,
  );
  assert.equal(
    installer.includes(
      "nsExec::ExecToLog '\"$INSTDIR\\ShangHao.exe\" --shanghao-quit-for-install'",
    ),
    false,
  );
  assert.equal(installer.includes("migrateBrokenLegacyInstaller"), true);
  assert.equal(installer.includes("!macro customRemoveFiles"), true);
  assert.equal(installer.includes('SetOutPath "$TEMP"'), true);
  assert.equal(installer.includes('Abort "旧版上号程序文件仍被占用。"'), true);
  assert.equal(installer.includes('$R7 == "0.1.45"'), true);
  assert.equal(installer.includes('$R7 == "0.1.48"'), true);
  assert.equal(installer.includes('DeleteRegKey ${ROOT_KEY} "${UNINSTALL_REGISTRY_KEY}"'), true);
  assert.equal(installer.includes("taskkill.exe"), false);
  assert.equal(installer.includes("killShangHaoProcessByInstallDir"), true);
  assert.equal(installer.includes("ExecutablePath.StartsWith($$dir"), true);
});

test("room invite copies a room website link with a visible success toast", () => {
  const hook = read("apps/desktop/src/renderer/src/hooks/useRoomState.ts");
  const invite = read("packages/shared/src/utils/roomInvite.ts");
  const deepLink = read("apps/desktop/src/renderer/src/features/room/useRoomDeepLink.ts");
  const roomPage = read("apps/desktop/src/renderer/src/pages/RoomPage.tsx");

  assert.equal(hook.includes("buildChannelInviteText"), true);
  assert.equal(hook.includes("上号频道码："), false);
  assert.equal(hook.includes("服务器地址："), false);
  assert.equal(
    read("apps/desktop/src/renderer/src/features/room/roomSessionPresentation.ts").includes(
      "privateRoomInvitationUrl",
    ),
    true,
  );
  assert.equal(invite.includes("shanghao://join?"), true);
  assert.equal(hook.includes("邀请链接已复制"), true);
  assert.equal(deepLink.includes("consumeDeepLink"), true);
  assert.equal(deepLink.includes("onDeepLink"), true);
  assert.equal(hook.includes('playUiSound("copy-success")'), true);
  assert.equal(hook.includes("Copied room invite"), true);
  assert.equal(hook.includes("desktopApi.clipboard.writeText"), true);
  assert.equal(hook.includes("navigator.clipboard.writeText"), false);
  assert.equal(roomPage.includes("copyInviteLink"), true);
  assert.equal(roomPage.includes("navigator.clipboard.writeText(`上号服务器"), false);
});

test("desktop clipboard writes go through the electron main process", () => {
  const ipcConstants = read("packages/shared/src/constants/ipc.ts");
  const ipcTypes = read("packages/shared/src/types/ipc.types.ts");
  const preload = read("apps/desktop/src/preload/index.ts");
  const mainIpc = read("apps/desktop/src/main/ipc.ts");
  const copyField = read("apps/desktop/src/renderer/src/components/base/CopyField.tsx");

  assert.equal(ipcConstants.includes("clipboard:write-text"), true);
  assert.equal(ipcTypes.includes("clipboard: {"), true);
  assert.equal(preload.includes("IPC_CHANNELS.clipboard.writeText"), true);
  assert.equal(mainIpc.includes("clipboard.writeText(text)"), true);
  assert.equal(copyField.includes("desktopApi.clipboard"), true);
  assert.equal(copyField.includes("navigator.clipboard"), false);
});

test("mouse side buttons use a scoped native hook without moving push-to-talk keyboard handling", () => {
  const shortcuts = read("apps/desktop/src/main/shortcuts.ts");
  const transport = read("apps/desktop/src/renderer/src/hooks/useLocalAudioTransport.ts");
  const packageSource = read("apps/desktop/package.json");
  assert.equal(shortcuts.includes('uIOhook.on("mousedown"'), true);
  assert.equal(shortcuts.includes('uIOhook.on("mouseup"'), true);
  assert.equal(shortcuts.includes("mouse4"), true);
  assert.equal(shortcuts.includes("setMouseHookSuppressed"), true);
  assert.equal(shortcuts.includes("private mouseHookSuppressed"), true);
  assert.equal(packageSource.includes('"uiohook-napi"'), true);
  assert.equal(transport.includes('window.addEventListener("keydown"'), true);
  assert.equal(transport.includes('window.addEventListener("keyup"'), true);
  assert.equal(transport.includes("onPushToTalkState"), true);
});

test("quick-message shortcuts stay subscribed at the app boundary", () => {
  const app = read("apps/desktop/src/renderer/src/app/App.tsx");
  const roomState = read("apps/desktop/src/renderer/src/hooks/useRoomState.ts");

  assert.equal(app.includes("dispatchQuickMessageShortcut"), true);
  assert.equal(app.includes("onQuickMessageTriggered(dispatchQuickMessageShortcut)"), true);
  assert.equal(roomState.includes("activeQuickMessageShortcutHandler"), true);
  assert.equal(roomState.includes("window.desktopApi.shortcuts.onQuickMessageTriggered"), false);
});

test("native notifications and recording markers use main process IPC", () => {
  const ipc = read("apps/desktop/src/main/ipc.ts");
  const markers = read("apps/desktop/src/main/recording-marker-ipc.ts");
  const roomState = read("apps/desktop/src/renderer/src/hooks/useRoomState.ts");
  const room = read("apps/desktop/src/renderer/src/pages/RoomPage.tsx");
  const desktopNotices = read("apps/desktop/src/main/desktop-notifications.ts");
  assert.match(ipc, /showDesktopNotification\(/);
  assert.match(ipc, /if \(room && room\.kind !== "chat" && foreground\) return/);
  assert.match(desktopNotices, /Notification\.isSupported\(\)/);
  assert.match(desktopNotices, /new Notification\(/);
  assert.equal(ipc.includes("silent: payload.silent === true"), true);
  assert.equal(ipc.includes("mainWindow.flashFrame(true)"), true);
  assert.equal(ipc.includes('mainWindow.setAlwaysOnTop(true, "floating")'), true);
  assert.equal(roomState.includes("attention: true"), true);
  assert.equal(ipc.includes("registerRecordingMarkerIpcHandler(settingsStore)"), true);
  assert.equal(markers.includes("recording.saveMarkers"), true);
  assert.equal(markers.includes("-精彩时刻.txt"), true);
  assert.equal(markers.includes(".markers.json"), false);
  assert.equal(room.includes("onRecordingMarkerTriggered"), true);
});

test("knock and routine UI sounds follow the interface volume without extra attenuation", () => {
  const sounds = read("apps/desktop/src/renderer/src/features/audio/uiSound.ts");
  const roomState = read("apps/desktop/src/renderer/src/hooks/useRoomState.ts");
  const ipc = read("apps/desktop/src/main/ipc.ts");
  assert.equal(sounds.includes("playback.volume = masterVolume"), true);
  assert.equal(sounds.includes("volume: uiGain.subtle"), true);
  assert.equal(sounds.includes("volume: uiGain.standard"), true);
  assert.equal(sounds.includes("volume: uiGain.important"), true);
  assert.equal(sounds.includes("roomEntry: 1"), true);
  assert.equal(
    sounds.includes('"enter-room": { cue: "wake", pack: "soft", volume: uiGain.roomEntry'),
    true,
  );
  assert.equal(sounds.includes("volume: uiGain.deviceToggle"), true);
  assert.match(
    roomState,
    /window\.setTimeout\(\(\) => \{\s*if \(isCurrentSession\(\)\) playUiSound\("knock-bell"\);\s*\}, 190\)/,
  );
  assert.equal(roomState.includes("shakeWindow: true"), true);
  assert.equal(ipc.includes("const shakeMainWindow"), true);
  assert.equal(ipc.includes("mainWindow.setPosition(x, original.y, false)"), true);
  const quickMessageHandler = roomState.slice(
    roomState.indexOf("onQuickMessage:"),
    roomState.indexOf("onChatMessage:"),
  );
  assert.equal(quickMessageHandler.includes("attention: true"), false);
  assert.equal(quickMessageHandler.includes("sendSystemNotification"), true);
});

test("late room members serialize signaling and retain early ICE candidates", () => {
  const client = read("apps/desktop/src/renderer/src/features/room/roomClient.ts");
  const bridge = read("apps/desktop/src/renderer/src/features/room/SignalingBridge.ts");

  assert.equal(bridge.includes("eventQueue"), true);
  assert.equal(client.includes("ICE candidate buffered before peer creation"), true);
  assert.equal(client.includes("Buffered ICE candidates handed to peer"), true);
  assert.equal(client.includes("pending.slice(-64)"), true);
});
