import { StrictMode, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ScreenShareViewerSignal } from "@private-voice/shared";
import { ScreenShareViewerPage } from "../../src/renderer/src/pages/ScreenShareViewerPage";
import { ScreenSharePanel } from "../../src/renderer/src/components/room/ScreenSharePanel";
import { DetachedScreenSharePublisher } from "../../src/renderer/src/features/screen-share/DetachedScreenSharePublisher";
import "../../src/renderer/src/styles/index.css";

const hostListeners = new Set<(signal: ScreenShareViewerSignal) => void>();
const viewerListeners = new Set<(signal: ScreenShareViewerSignal) => void>();
let earlyCloseSignals = 0;
window.desktopApi = {
  screenShareViewer: {
    onSignal: (callback: (signal: ScreenShareViewerSignal) => void) => {
      hostListeners.add(callback);
      return () => hostListeners.delete(callback);
    },
    sendSignal: async (signal: ScreenShareViewerSignal) => {
      queueMicrotask(() => viewerListeners.forEach((callback) => callback(signal)));
      return true;
    },
  },
} as typeof window.desktopApi;
window.screenShareViewerApi = {
  onSignal: (callback: (signal: ScreenShareViewerSignal) => void) => {
    viewerListeners.add(callback);
    return () => viewerListeners.delete(callback);
  },
  sendSignal: async (signal: ScreenShareViewerSignal) => {
    if (signal.type === "closed") earlyCloseSignals++;
    queueMicrotask(() => hostListeners.forEach((callback) => callback(signal)));
    return true;
  },
} as typeof window.screenShareViewerApi;

const gather = (peer: RTCPeerConnection) =>
  new Promise<void>((resolve) => {
    if (peer.iceGatheringState === "complete") {
      resolve();
      return;
    }
    const change = () => {
      if (peer.iceGatheringState === "complete") {
        peer.removeEventListener("icegatheringstatechange", change);
        resolve();
      }
    };
    peer.addEventListener("icegatheringstatechange", change);
  });
const Fixture = () => {
  const [error, setError] = useState("");
  const [generation, setGeneration] = useState(0);
  const [inlineStream, setInlineStream] = useState<MediaStream>();
  const [openCount, setOpenCount] = useState(0);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 270;
    const context = canvas.getContext("2d")!;
    let frame = 0;
    const paint = () => {
      context.fillStyle = frame++ % 2 ? "#528fdf" : "#70adf0";
      context.fillRect(0, 0, 480, 270);
      context.fillStyle = "#fff";
      context.font = "24px sans-serif";
      context.fillText("Screen share verification", 50, 140);
    };
    paint();
    const timer = window.setInterval(paint, 33);
    const capture = canvas.captureStream(30);
    const sender = new RTCPeerConnection({ iceServers: [] }),
      receiver = new RTCPeerConnection({ iceServers: [] });
    let disposed = false,
      publisher: DetachedScreenSharePublisher | undefined;
    void (async () => {
      const remote = new Promise<MediaStream>((resolve) => {
        receiver.ontrack = (event) => resolve(event.streams[0]!);
      });
      capture.getTracks().forEach((track) => sender.addTrack(track, capture));
      await sender.setLocalDescription(await sender.createOffer());
      await gather(sender);
      await receiver.setRemoteDescription(sender.localDescription!);
      await receiver.setLocalDescription(await receiver.createAnswer());
      await gather(receiver);
      await sender.setRemoteDescription(receiver.localDescription!);
      const received = await remote;
      if (disposed) return;
      setInlineStream(received);
      publisher = new DetachedScreenSharePublisher({
        sessionId: "fixture-share",
        title: "远端屏幕测试",
        stream: received,
        onClosed: () => {
          if (!disposed) setError("publisher_closed");
        },
      });
      publisher.start();
    })().catch((cause) => {
      if (!disposed) setError(String(cause));
    });
    return () => {
      disposed = true;
      window.clearInterval(timer);
      publisher?.destroy();
      sender.close();
      receiver.close();
      capture.getTracks().forEach((track) => track.stop());
    };
  }, [generation]);
  return (
    <>
      <ScreenShareViewerPage />
      {inlineStream && (
        <ScreenSharePanel
          items={[
            {
              id: "fixture-peer",
              title: "远端屏幕测试",
              stream: inlineStream,
              transport: "webrtc",
            },
          ]}
          localViewerNames={[]}
          onStopLocalShare={() => {}}
          onOpenDetached={async () => setOpenCount((value) => value + 1)}
        />
      )}
      <output id="fixture-open-count">{openCount}</output>
      <output id="fixture-close-signals">{earlyCloseSignals}</output>
      <button id="fixture-restart" onClick={() => setGeneration((value) => value + 1)}>
        切换测试轨道
      </button>
      <output id="fixture-error">{error}</output>
    </>
  );
};
function LocalShareFirstFrame({ anchored }: { anchored: boolean }) {
  const [fixture] = useState(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    return canvas;
  });
  const [stream, setStream] = useState<MediaStream>();
  useEffect(() => () => stream?.getTracks().forEach((track) => track.stop()), [stream]);
  return (
    <>
      <button id="fixture-start-local" onClick={() => setStream(fixture.captureStream(0))}>
        开始本地预览
      </button>
      <button
        id="fixture-first-frame"
        onClick={() => {
          const context = fixture.getContext("2d")!;
          context.fillStyle = "#304863";
          context.fillRect(0, 0, fixture.width, fixture.height);
          (
            stream?.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined
          )?.requestFrame();
        }}
      >
        送出首帧
      </button>
      {stream ? (
        <ScreenSharePanel
          items={[{ id: "local", title: "你正在分享", isLocal: true, transport: "webrtc", stream }]}
          transitionOrigin={
            anchored ? { centerX: 240, centerY: 300, width: 160, height: 92 } : undefined
          }
          localViewerNames={[]}
          onStopLocalShare={() => setStream(undefined)}
          onOpenDetached={async () => undefined}
        />
      ) : null}
    </>
  );
}

const localFirstFrame = new URLSearchParams(location.search).get("localFirstFrame");
const runtime = globalThis as typeof globalThis & { detachedFixtureRoot?: Root };
runtime.detachedFixtureRoot ??= createRoot(document.getElementById("root")!);
runtime.detachedFixtureRoot.render(
  <StrictMode>
    {localFirstFrame ? (
      <LocalShareFirstFrame anchored={localFirstFrame === "anchored"} />
    ) : (
      <Fixture />
    )}
  </StrictMode>,
);
