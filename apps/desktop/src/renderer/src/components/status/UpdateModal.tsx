import { useRef } from "react";
import { GripHorizontal, RefreshCcw } from "lucide-react";
import { AnimatePresence, motion, useDragControls } from "framer-motion";

import { Button } from "../base/Button";
import { useSettingsStore } from "../../store/settingsStore";
import { popoverSurfaceVariants, reducedFadeVariants } from "../../features/motion/motionPresets";
import { usePrefersReducedMotion as useReducedMotion } from "../../hooks/usePrefersReducedMotion";

export const UpdateModal = () => {
  const shouldReduceMotion = useReducedMotion();
  const dragControls = useDragControls();
  const dragBounds = useRef<HTMLDivElement>(null);
  const status = useSettingsStore((state) => state.updateStatus);
  const installUpdate = useSettingsStore((state) => state.installUpdate);
  const isDownloaded = status.phase === "downloaded" || status.phase === "ready_to_restart";

  return (
    <AnimatePresence>
      {isDownloaded ? (
        <div
          key={status.latestVersion}
          ref={dragBounds}
          className="update-modal-backdrop pointer-events-none fixed inset-0 z-[90] grid items-end justify-items-end p-4 pb-24"
        >
          <motion.div
            variants={shouldReduceMotion ? reducedFadeVariants : popoverSurfaceVariants}
            initial="initial"
            animate="open"
            exit="closed"
            drag
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={dragBounds}
            dragMomentum={false}
            dragElastic={0}
            role="region"
            aria-labelledby="update-modal-title"
            className="update-modal-surface modal-surface pointer-events-auto w-full min-w-0 max-w-[360px] rounded-[24px] p-5"
          >
            <div
              className="flex min-h-8 touch-none select-none items-center gap-2 font-semibold text-[#546d89] cursor-grab active:cursor-grabbing"
              onPointerDown={(event) => dragControls.start(event)}
              title="拖动更新窗口"
            >
              <GripHorizontal className="h-4 w-4" aria-hidden="true" />
              <span className="text-xs">更新已下载</span>
            </div>
            <h2
              id="update-modal-title"
              className="mt-2 text-[26px] font-[740] tracking-[-0.04em] text-[#111827]"
            >
              上号 {status.latestVersion}
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#667085]">{status.message}</p>

            <div className="mt-6">
              <Button isFullWidth onClick={() => void installUpdate()}>
                <RefreshCcw className="h-4 w-4" aria-hidden="true" />
                重启并安装
              </Button>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
};
