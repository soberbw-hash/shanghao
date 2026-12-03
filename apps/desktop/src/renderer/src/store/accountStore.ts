import { create } from "zustand";

import type {
  AccountAvatarUpdateRequest,
  AccountLoginRequest,
  AccountPasswordResetRequest,
  AccountProfileUpdateRequest,
  AccountRegisterRequest,
  AccountSnapshot,
} from "@private-voice/shared";

import { accountErrorCode } from "../features/account/accountMessages";

interface AccountStoreState {
  snapshot: AccountSnapshot;
  isHydrating: boolean;
  isBusy: boolean;
  errorCode?: string;
  hydrate: () => Promise<AccountSnapshot>;
  login: (request: AccountLoginRequest) => Promise<AccountSnapshot>;
  register: (request: AccountRegisterRequest) => Promise<AccountSnapshot>;
  requestVerificationCode: (phone: string) => Promise<void>;
  requestPasswordReset: (request: AccountPasswordResetRequest) => Promise<void>;
  updateProfile: (request: AccountProfileUpdateRequest) => Promise<AccountSnapshot>;
  updateAvatar: (request: AccountAvatarUpdateRequest) => Promise<AccountSnapshot>;
  logout: () => Promise<AccountSnapshot>;
  continueAsGuest: () => Promise<AccountSnapshot>;
  clearError: () => void;
  signIntroUserId?: string;
  dismissSignIntro: () => void;
}

const initialSnapshot: AccountSnapshot = {
  status: "loading",
  configured: false,
  guestAllowed: false,
};

let unsubscribeAccountChanges: (() => void) | undefined;
let hydration: Promise<AccountSnapshot> | undefined;

export const useAccountStore = create<AccountStoreState>((set, get) => {
  let accountRevision = 0;
  const run = async (task: () => Promise<AccountSnapshot>): Promise<AccountSnapshot> => {
    const revision = accountRevision;
    set({ isBusy: true, errorCode: undefined });
    try {
      const result = await task();
      const snapshot = revision === accountRevision ? result : get().snapshot;
      set({ snapshot, isBusy: false, errorCode: undefined });
      return snapshot;
    } catch (error) {
      set({ isBusy: false, errorCode: accountErrorCode(error) });
      throw error;
    }
  };

  return {
    snapshot: initialSnapshot,
    isHydrating: true,
    isBusy: false,
    errorCode: undefined,
    hydrate: () => {
      if (hydration) return hydration;
      hydration = (async () => {
        const revision = accountRevision;
        const commit = (candidate: AccountSnapshot): AccountSnapshot => {
          const snapshot = revision === accountRevision ? candidate : get().snapshot;
          set({ snapshot, isHydrating: false, errorCode: snapshot.message });
          return snapshot;
        };
        set({ isHydrating: true });
        unsubscribeAccountChanges?.();
        unsubscribeAccountChanges = window.desktopApi.account.onChanged((snapshot) => {
          accountRevision++;
          set({ snapshot, errorCode: undefined });
        });
        try {
          let snapshot = await window.desktopApi.account.getSnapshot();
          if (revision !== accountRevision) return commit(snapshot);
          // One fallback per startup, only after session recovery has definitively failed.
          // A network outage must not trigger password retries or erase saved credentials.
          if (
            snapshot.status === "signed_out" &&
            snapshot.configured &&
            (!snapshot.message || snapshot.message === "account_session_expired")
          ) {
            const remembered = await window.desktopApi.account
              .getRememberedLogin()
              .catch(() => undefined);
            if (revision !== accountRevision) return commit(snapshot);
            if (remembered) {
              try {
                snapshot = await window.desktopApi.account.login({
                  identifier: remembered.identifier,
                  password: remembered.password,
                  rememberMe: true,
                });
              } catch (error) {
                const latest = await window.desktopApi.account.getSnapshot().catch(() => snapshot);
                snapshot =
                  latest.status === "signed_in"
                    ? latest
                    : { ...latest, message: accountErrorCode(error) };
              }
            }
          }
          return commit(snapshot);
        } catch (error) {
          const errorCode = accountErrorCode(error);
          const snapshot: AccountSnapshot = {
            status: "unavailable",
            configured: false,
            guestAllowed: false,
            message: errorCode,
          };
          return commit(snapshot);
        }
      })().finally(() => {
        hydration = undefined;
      });
      return hydration;
    },
    login: (request) => run(() => window.desktopApi.account.login(request)),
    register: async (request) => {
      const snapshot = await run(() => window.desktopApi.account.register(request));
      if (snapshot.status === "signed_in") set({ signIntroUserId: snapshot.profile?.userId });
      return snapshot;
    },
    requestVerificationCode: async (phone) => {
      set({ isBusy: true, errorCode: undefined });
      try {
        await window.desktopApi.account.requestVerificationCode(phone);
        set({ isBusy: false });
      } catch (error) {
        set({ isBusy: false, errorCode: accountErrorCode(error) });
        throw error;
      }
    },
    requestPasswordReset: async (request) => {
      set({ isBusy: true, errorCode: undefined });
      try {
        await window.desktopApi.account.requestPasswordReset(request);
        set({ isBusy: false });
      } catch (error) {
        set({ isBusy: false, errorCode: accountErrorCode(error) });
        throw error;
      }
    },
    updateProfile: (request) => run(() => window.desktopApi.account.updateProfile(request)),
    updateAvatar: (request) => run(() => window.desktopApi.account.updateAvatar(request)),
    logout: () => {
      set({ signIntroUserId: undefined });
      return run(() => window.desktopApi.account.logout());
    },
    continueAsGuest: () => run(() => window.desktopApi.account.continueAsGuest()),
    clearError: () => set({ errorCode: undefined }),
    dismissSignIntro: () => set({ signIntroUserId: undefined }),
  };
});
