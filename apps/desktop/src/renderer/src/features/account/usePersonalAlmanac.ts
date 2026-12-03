import { useCallback, useEffect, useRef, useState } from "react";
import type { PersonalAlmanacAction, PersonalAlmanacState } from "@private-voice/shared";
import { useAccountStore } from "../../store/accountStore";
import { accountErrorCode } from "./accountMessages";

export function usePersonalAlmanac(userId: string | undefined, active: boolean, date?: string) {
  const sequence = useRef(0);
  const [result, setResult] = useState<{
    userId: string;
    date?: string;
    state?: PersonalAlmanacState;
    busy?: boolean;
    error?: string;
  }>();

  const run = useCallback(
    async (action: PersonalAlmanacAction) => {
      if (!userId || !active) return undefined;
      const request = ++sequence.current;
      const current = () =>
        sequence.current === request &&
        useAccountStore.getState().snapshot.profile?.userId === userId;
      setResult((previous) => ({
        userId,
        date,
        state: previous?.userId === userId && previous.date === date ? previous.state : undefined,
        busy: true,
      }));
      try {
        const state = await window.desktopApi.account.personalAlmanac({ userId, ...action });
        if (!current()) return undefined;
        setResult({ userId, date, state });
        return state;
      } catch (error) {
        if (current()) {
          const code = accountErrorCode(error);
          setResult((previous) => ({
            ...previous,
            userId,
            date,
            busy: false,
            error:
              code === "account_invalid_request"
                ? "请检查生日和年份。"
                : code === "account_route_not_found"
                  ? "当前服务器还未开通个人签。"
                  : "个人签暂时连不上，请稍后重试。",
          }));
        }
        return undefined;
      }
    },
    [userId, active, date],
  );

  useEffect(() => {
    const requests = sequence;
    if (userId && active) void run({ action: "read" });
    return () => {
      requests.current++;
    };
  }, [userId, active, run]);

  const visible = active && result?.userId === userId && result?.date === date ? result : undefined;
  return {
    state: visible?.state,
    busy: visible?.busy ?? Boolean(active && userId && !visible),
    error: visible?.error,
    run,
  };
}
