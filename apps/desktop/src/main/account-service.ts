import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { isAccountAvatarPresetId } from "@private-voice/shared";

import type {
  AccountAvatarUpdateRequest,
  CloudBaseClientConfig,
  AccountLoginRequest,
  AccountPasswordResetRequest,
  AccountProfile,
  AccountProfileUpdateRequest,
  AccountRegisterRequest,
  AccountSnapshot,
  PersonalAlmanacRequest,
  PersonalAlmanacState,
  RendererLogPayload,
  SavedAccount,
} from "@private-voice/shared";

import { AccountSessionStore, type PersistedAccountSession } from "./account-session-store";
import { CloudBaseAccountClient } from "./cloudbase-account";
import { isDeepLinkAuthCallback, SHANGHAO_AUTH_REDIRECT_URL } from "./deep-link";
import { AccountDesktopError } from "./account-errors";
import { RememberedAccountRecovery } from "./remembered-account-recovery";

export { AccountDesktopError } from "./account-errors";

interface AccountApiSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  tokenType: string;
}

interface AccountAuthResponse {
  profile: AccountProfile;
  session?: AccountApiSession;
  verificationRequired?: boolean;
}

interface AccountErrorBody {
  error?: { code?: string };
}

interface AccountServerStatus {
  configured?: boolean;
  guestAllowed?: boolean;
  secureTransportRequired?: boolean;
  insecureDevelopmentConnection?: boolean;
  auth?: {
    provider?: "supabase" | "cloudbase";
    supabaseUrl?: string;
    publishableKey?: string;
    usernameLoginUrl?: string;
    cloudbaseEnvId?: string;
    cloudbaseRegion?: string;
    cloudbasePublishableKey?: string;
  };
}

interface UsernameLoginResponse {
  session?: unknown;
  error?: { code?: string };
}

const REFRESH_EARLY_SECONDS = 5 * 60;
const SESSION_RECOVERY_DELAYS_MS = [10_000, 30_000, 60_000] as const;
const TRANSIENT_SESSION_ERRORS = new Set([
  "account_server_unreachable",
  "account_server_invalid_response",
  "account_network_error",
  "account_login_unavailable",
  "account_rate_limited",
  "account_request_failed",
]);

const isTransientSessionError = (error: unknown): boolean =>
  error instanceof AccountDesktopError && TRANSIENT_SESSION_ERRORS.has(error.code);

const isRetryableSupabaseRefreshError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { name?: unknown; status?: unknown };
  return (
    candidate.name === "AuthRetryableFetchError" ||
    candidate.status === 0 ||
    (typeof candidate.status === "number" && candidate.status >= 500)
  );
};
// Legacy/Supabase fallback only. CloudBase validates its own signup rules in
// CloudBaseAccountClient; changing this expression cannot fix CloudBase signup.
const USERNAME_ALLOWED_CHARACTER = /^[a-z0-9_-]$/i;
const USERNAME_EDGE_CHARACTER = /^[a-z0-9]$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "system",
  "support",
  "official",
  "shanghao",
]);
const SUPABASE_AUTH_OPTIONS = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
} as const;

const toPersistedSession = (session: Session): PersistedAccountSession => ({
  accessToken: session.access_token,
  refreshToken: session.refresh_token,
  expiresAt: session.expires_at ?? Math.floor(Date.now() / 1_000) + session.expires_in,
  tokenType: session.token_type,
  provider: "supabase",
  userId: session.user?.id,
});

const isUsableSession = (value: unknown): value is Session => {
  if (!value || typeof value !== "object") return false;
  const session = value as Partial<Session>;
  return (
    typeof session.access_token === "string" &&
    Boolean(session.access_token) &&
    typeof session.refresh_token === "string" &&
    Boolean(session.refresh_token) &&
    typeof session.expires_in === "number" &&
    typeof session.token_type === "string"
  );
};

const accountApiBase = (relayServerUrl?: string): URL | undefined => {
  const value = relayServerUrl?.trim();
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.protocol !== "ws:" && url.protocol !== "wss:") return undefined;
  url.protocol = url.protocol === "wss:" ? "https:" : "http:";
  url.username = "";
  url.password = "";
  url.pathname = "/";
  url.search = "";
  url.hash = "";
  return url;
};

const isLoopback = (hostname: string): boolean =>
  hostname === "localhost" ||
  hostname === "127.0.0.1" ||
  hostname === "[::1]" ||
  hostname === "::1";

export class AccountDesktopService extends EventEmitter {
  private snapshot: AccountSnapshot = {
    status: "loading",
    configured: false,
    guestAllowed: false,
  };
  private session?: PersistedAccountSession;
  private authGeneration = 0;
  private sessionRefresh?: {
    generation: number;
    server?: string;
    forced: boolean;
    task: Promise<AccountAuthResponse>;
  };
  private refreshTimer?: NodeJS.Timeout;
  private recoveryTimer?: NodeJS.Timeout;
  private recoveryInFlight?: Promise<void>;
  private recoveryAttempts = 0;
  private supabase?: SupabaseClient;
  private cloudbase?: CloudBaseAccountClient;
  private cloudbaseNeedsRestore = false;
  private localCloudbaseConfig?: CloudBaseClientConfig;
  private cloudbaseEnvId?: string;
  private accountProvider: "supabase" | "cloudbase" = "supabase";
  /** The login form can opt out of keeping this session and its saved login. */
  private rememberSession = true;
  private readonly rememberedRecovery = new RememberedAccountRecovery();
  private supabaseUrl?: string;
  private supabasePublishableKey?: string;
  private usernameLoginUrl?: string;
  private developmentConnection = false;

  constructor(
    private readonly sessionStore: AccountSessionStore,
    private readonly getRelayServerUrl: () => string | undefined,
    private readonly fetcher: typeof fetch,
    private readonly writeLog?: (payload: RendererLogPayload) => Promise<void>,
    private readonly developmentGuestAllowed = false,
    private readonly sessionRecoveryDelaysMs: readonly number[] = SESSION_RECOVERY_DELAYS_MS,
  ) {
    super();
  }

  async initialize(): Promise<AccountSnapshot> {
    this.session = await this.sessionStore.read();
    this.cloudbaseNeedsRestore = this.session?.provider === "cloudbase";
    // A restored session necessarily came from the remembered-session store;
    // a fresh login should also default to remember-me until the user opts out.
    this.rememberSession = true;
    let serverStatus: AccountServerStatus | undefined;
    try {
      serverStatus = await this.request<AccountServerStatus>(
        "/api/account/status",
        { method: "GET" },
        false,
      );
    } catch (error) {
      this.updateSnapshot({
        status: "unavailable",
        configured: false,
        guestAllowed: this.developmentGuestAllowed,
        message: this.codeOf(error),
      });
      if (this.session && isTransientSessionError(error)) this.scheduleSessionRecovery();
      return this.getSnapshot();
    }

    // The renderer injects the current CloudBase client configuration from its
    // local Vite environment. Keep that explicit local configuration as the
    // source of truth; an older Relay status must not replace it during
    // hydration with stale server-side auth settings.
    const configured = this.localCloudbaseConfig
      ? this.cloudbase !== undefined
      : serverStatus.configured === true && this.configureProvider(serverStatus);
    const guestAllowed = serverStatus.guestAllowed === true;
    this.developmentConnection = serverStatus.insecureDevelopmentConnection === true;
    // In development, the renderer provides the CloudBase client config after
    // the main process has started. Do not interpret that short window as a
    // provider mismatch and delete a valid persisted CloudBase session.
    const providerConfigured = Boolean(
      this.localCloudbaseConfig || this.cloudbase || this.supabase,
    );
    if (
      this.session &&
      providerConfigured &&
      this.accountProvider !== (this.session.provider ?? "supabase")
    ) {
      this.suspendSession();
    }
    if (this.session && !providerConfigured) {
      // Keep the saved session for a later configureCloudBase call. Without a
      // provider there is no work in flight, so the UI must leave the splash.
      this.updateSnapshot({
        status: "unavailable",
        configured: false,
        guestAllowed,
        developmentConnection: this.developmentConnection,
        message: "account_not_configured",
      });
      return this.getSnapshot();
    }
    if (!this.session) {
      this.updateSnapshot({
        status: "signed_out",
        configured,
        guestAllowed,
        developmentConnection: this.developmentConnection,
      });
      return this.getSnapshot();
    }

    try {
      const result = await this.ensureFreshSession(true);
      this.updateSnapshot({
        status: "signed_in",
        configured,
        guestAllowed,
        developmentConnection: this.developmentConnection,
        profile: result.profile,
      });
      this.recoveryAttempts = 0;
      return this.getSnapshot();
    } catch (error) {
      const shouldRetry = Boolean(
        this.session && this.rememberSession && isTransientSessionError(error),
      );
      this.suspendSession();
      this.updateSnapshot({
        status: isTransientSessionError(error) ? "unavailable" : "signed_out",
        configured,
        guestAllowed,
        developmentConnection: this.developmentConnection,
        message: this.codeOf(error),
      });
      if (shouldRetry) this.scheduleSessionRecovery();
      return this.getSnapshot();
    }
  }

  getSnapshot(): AccountSnapshot {
    return {
      ...this.snapshot,
      profile: this.snapshot.profile ? { ...this.snapshot.profile } : undefined,
    };
  }

  async configureCloudBase(config: CloudBaseClientConfig): Promise<void> {
    this.authGeneration++;
    await this.cancelSessionRecovery();
    const envId = config.envId.trim();
    const region = config.region.trim();
    const publishableKey = config.publishableKey.trim();
    if (!envId || !region || !publishableKey) {
      throw new AccountDesktopError("account_not_configured");
    }
    const persistedProvider = this.session?.provider ?? this.accountProvider;
    if (persistedProvider !== "cloudbase" && this.session) {
      await this.clearSession();
    }
    this.accountProvider = "cloudbase";
    this.supabase = undefined;
    this.supabaseUrl = undefined;
    this.supabasePublishableKey = undefined;
    this.usernameLoginUrl = undefined;
    const localConfig = { envId, region, publishableKey };
    this.cloudbase = new CloudBaseAccountClient(localConfig, {
      onDiagnostic: (diagnostic) => {
        void this.log("warn", "CloudBase account request failed", { ...diagnostic }).catch(
          () => undefined,
        );
      },
    });
    this.cloudbaseNeedsRestore = this.session?.provider === "cloudbase";
    this.localCloudbaseConfig = localConfig;
    this.cloudbaseEnvId = envId;
    this.updateSnapshot({ ...this.snapshot, configured: true });

    // The main process may have deferred session hydration until this local
    // CloudBase config arrived. Finish that hydration here so the renderer
    // never has to ask the user for a password again after a restart.
    if (this.session) {
      try {
        const result = await this.ensureFreshSession(true);
        this.updateSnapshot({
          status: "signed_in",
          configured: true,
          guestAllowed: this.snapshot.guestAllowed,
          developmentConnection: this.developmentConnection,
          profile: result.profile,
        });
        this.recoveryAttempts = 0;
      } catch (error) {
        const shouldRetry = Boolean(
          this.session && this.rememberSession && isTransientSessionError(error),
        );
        this.suspendSession();
        this.updateSnapshot({
          status: isTransientSessionError(error) ? "unavailable" : "signed_out",
          configured: true,
          guestAllowed: this.snapshot.guestAllowed,
          developmentConnection: this.developmentConnection,
          message: this.codeOf(error),
        });
        if (shouldRetry) this.scheduleSessionRecovery();
      }
    }
  }

  getAccessToken(): string | undefined {
    return this.snapshot.status === "signed_in" ? this.session?.accessToken : undefined;
  }

  /**
   * Relay connections must not reuse an access token that is about to expire.
   * Keep this behind the main-process account service so there is still one
   * authoritative session/token source for the whole desktop app.
   */
  async getFreshAccessToken(forceRefresh = false): Promise<string | undefined> {
    if (this.snapshot.status !== "signed_in" || !this.session) return undefined;
    const generation = this.authGeneration,
      server = this.getRelayServerUrl();
    try {
      await this.ensureFreshSession(false, forceRefresh);
      if (
        generation !== this.authGeneration ||
        server !== this.getRelayServerUrl() ||
        this.snapshot.status !== "signed_in"
      )
        throw new AccountDesktopError("account_session_expired");
      return this.session?.accessToken;
    } catch (error) {
      if (
        generation === this.authGeneration &&
        server === this.getRelayServerUrl() &&
        this.snapshot.status === "signed_in"
      ) {
        const retry = Boolean(
          this.session && this.rememberSession && isTransientSessionError(error),
        );
        this.suspendSession();
        this.updateSnapshot({
          ...this.snapshot,
          status: isTransientSessionError(error) ? "unavailable" : "signed_out",
          profile: undefined,
          message: this.codeOf(error),
        });
        if (retry) this.scheduleSessionRecovery();
      }
      throw error;
    }
  }

  async listSavedAccounts(): Promise<SavedAccount[]> {
    const scope = this.savedAccountScope();
    return (await this.sessionStore.readRememberedLogins())
      .filter((login) => !login.scope || login.scope === scope)
      .map(({ id, identifier, profile }) => ({ id, identifier, profile }));
  }

  async loginSavedAccount(id: string, rememberMe: boolean): Promise<AccountSnapshot> {
    const generation = this.authGeneration;
    const scope = this.savedAccountScope();
    const login = (await this.sessionStore.readRememberedLogins()).find(
      (item) => item.id === id && (!item.scope || item.scope === scope),
    );
    if (
      !login ||
      !this.snapshot.configured ||
      this.snapshot.status === "signed_in" ||
      generation !== this.authGeneration ||
      scope !== this.savedAccountScope()
    )
      throw new AccountDesktopError("account_saved_login_unavailable");
    return this.login(
      { identifier: login.identifier, password: login.password, rememberMe },
      login.profile?.userId,
    );
  }

  async forgetSavedAccount(id: string): Promise<void> {
    await this.sessionStore.removeRememberedLogin(id, this.savedAccountScope());
  }

  async login(input: AccountLoginRequest, expectedUserId?: string): Promise<AccountSnapshot> {
    this.authGeneration++;
    const generation = this.authGeneration;
    await this.cancelSessionRecovery();
    this.rememberSession = input.rememberMe !== false;
    const identifier =
      this.accountProvider === "cloudbase"
        ? input.identifier.trim()
        : input.identifier.trim().toLowerCase();
    if (!identifier || !input.password || input.password.length > 128) {
      throw new AccountDesktopError("account_invalid_credentials");
    }
    if (this.accountProvider === "cloudbase") {
      const result = await this.requireCloudBase().login(identifier, input.password);
      if (
        generation !== this.authGeneration ||
        (expectedUserId && result.profile.userId !== expectedUserId)
      )
        throw new AccountDesktopError("account_session_expired");
      await this.acceptSession({ ...result.session, userId: result.profile.userId });
      const profile = await this.request<{ profile: AccountProfile }>(
        "/api/account/me",
        { method: "GET" },
        true,
      ).then(
        (response) => response.profile,
        (error: unknown) => {
          if (!isTransientSessionError(error)) throw error;
          return result.profile;
        },
      );
      if (generation !== this.authGeneration)
        throw new AccountDesktopError("account_session_expired");
      await this.persistRememberedLogin(identifier, input.password, profile);
      if (generation !== this.authGeneration)
        throw new AccountDesktopError("account_session_expired");
      this.updateSnapshot({
        status: "signed_in",
        configured: true,
        guestAllowed: this.snapshot.guestAllowed,
        developmentConnection: this.developmentConnection,
        profile,
      });
      await this.log("info", "account login completed", { userId: result.profile.userId });
      return this.getSnapshot();
    }
    const client = this.requireSupabase();
    let session: Session | undefined;
    try {
      if (identifier.includes("@")) {
        const { data, error } = await client.auth.signInWithPassword({
          email: identifier,
          password: input.password,
        });
        if (error || !data.session) throw new AccountDesktopError("account_invalid_credentials");
        session = data.session;
      } else {
        session = await this.loginWithUsername(identifier, input.password);
      }
    } catch (error) {
      if (error instanceof AccountDesktopError) throw error;
      throw new AccountDesktopError("account_network_error", { cause: error });
    }
    if (
      generation !== this.authGeneration ||
      (expectedUserId && session.user?.id !== expectedUserId)
    )
      throw new AccountDesktopError("account_session_expired");
    await this.acceptSession(toPersistedSession(session));
    const result = await this.ensureFreshSession(true);
    await this.persistRememberedLogin(identifier, input.password, result.profile);
    if (generation !== this.authGeneration)
      throw new AccountDesktopError("account_session_expired");
    this.updateSnapshot({
      status: "signed_in",
      configured: true,
      guestAllowed: this.snapshot.guestAllowed,
      developmentConnection: this.developmentConnection,
      profile: result.profile,
    });
    await this.log("info", "account login completed", { userId: result.profile.userId });
    return this.getSnapshot();
  }

  async register(input: AccountRegisterRequest): Promise<AccountSnapshot> {
    this.authGeneration++;
    await this.cancelSessionRecovery();
    // Registration is a successful sign-in flow too; keep the normal desktop
    // behavior even though the registration form does not ask about it again.
    this.rememberSession = true;
    const username =
      this.accountProvider === "cloudbase"
        ? input.username.trim()
        : input.username.trim().toLowerCase();
    const email = input.email?.trim().toLowerCase() ?? "";
    const displayName = input.displayName?.trim() || input.username.trim();
    if (this.accountProvider === "cloudbase") {
      if (!input.phone || !input.verificationCode) {
        throw new AccountDesktopError("account_verification_invalid");
      }
      if (!input.accountAvatarPresetId) {
        throw new AccountDesktopError("account_avatar_invalid");
      }
      const result = await this.requireCloudBase().registerByPhone({
        phone: input.phone,
        verificationCode: input.verificationCode,
        username,
        password: input.password,
        displayName,
      });
      await this.acceptSession({ ...result.session, userId: result.profile.userId });
      const profile = (
        await this.request<{ profile: AccountProfile }>(
          "/api/account/avatar",
          {
            method: "PUT",
            body: JSON.stringify({ accountAvatarPresetId: input.accountAvatarPresetId }),
          },
          true,
        )
      ).profile;
      await this.persistRememberedLogin(result.profile.username, input.password, profile);
      this.updateSnapshot({
        status: "signed_in",
        configured: true,
        guestAllowed: this.snapshot.guestAllowed,
        developmentConnection: this.developmentConnection,
        profile,
      });
      await this.log("info", "account registration completed", {
        userId: result.profile.userId,
        verificationRequired: false,
      });
      return this.getSnapshot();
    }
    this.validateRegistration(username, email, input.password, displayName);
    const client = this.requireSupabase();
    let data: Awaited<ReturnType<typeof client.auth.signUp>>["data"];
    let userId: string;
    try {
      const result = await client.auth.signUp({
        email,
        password: input.password,
        options: {
          data: { username, display_name: displayName },
          emailRedirectTo: SHANGHAO_AUTH_REDIRECT_URL,
        },
      });
      if (result.error || !result.data.user) {
        throw this.registrationError(result.error);
      }
      if (Array.isArray(result.data.user.identities) && result.data.user.identities.length === 0) {
        throw new AccountDesktopError("account_email_taken");
      }
      data = result.data;
      userId = result.data.user.id;
    } catch (error) {
      if (error instanceof AccountDesktopError) throw error;
      throw new AccountDesktopError("account_network_error", { cause: error });
    }
    if (data.session) {
      await this.acceptSession({ ...toPersistedSession(data.session), userId });
      let profile = (await this.ensureFreshSession(true)).profile;
      if (input.accountAvatarPresetId) {
        profile = await this.authorizedProfileRequest("/api/account/avatar", {
          method: "PUT",
          body: JSON.stringify({ accountAvatarPresetId: input.accountAvatarPresetId }),
        });
      }
      await this.persistRememberedLogin(email, input.password, profile);
      this.updateSnapshot({
        status: "signed_in",
        configured: true,
        guestAllowed: this.snapshot.guestAllowed,
        developmentConnection: this.developmentConnection,
        profile,
      });
    } else {
      this.updateSnapshot({
        status: "verification_required",
        configured: true,
        guestAllowed: this.snapshot.guestAllowed,
        developmentConnection: this.developmentConnection,
        profile: {
          userId,
          username,
          displayName,
          email,
        },
        message: "account_email_verification_required",
      });
    }
    await this.log("info", "account registration completed", {
      userId,
      verificationRequired: !data.session,
    });
    return this.getSnapshot();
  }

  async handleAuthDeepLink(rawUrl: string): Promise<AccountSnapshot> {
    if (!isDeepLinkAuthCallback(rawUrl)) return this.getSnapshot();
    this.authGeneration++;

    if (this.snapshot.message === "account_email_verified") {
      return this.getSnapshot();
    }

    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      return this.setAuthCallbackMessage("account_email_verification_failed");
    }

    const params = new URLSearchParams(url.hash.replace(/^#/, ""));
    for (const [key, value] of url.searchParams) params.set(key, value);
    const callbackError = params.get("error_code") ?? params.get("error");
    if (callbackError) {
      return this.setAuthCallbackMessage(this.authCallbackErrorCode(callbackError));
    }

    const code = params.get("code");
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    if (!code && (!accessToken || !refreshToken)) {
      return this.setAuthCallbackMessage("account_email_verification_failed");
    }

    try {
      if (!this.supabaseUrl || !this.supabasePublishableKey) {
        throw new AccountDesktopError("account_not_configured");
      }
      const callbackClient = createClient(this.supabaseUrl, this.supabasePublishableKey, {
        auth: SUPABASE_AUTH_OPTIONS,
      });
      const result = code
        ? await callbackClient.auth.exchangeCodeForSession(code)
        : await callbackClient.auth.setSession({
            access_token: accessToken as string,
            refresh_token: refreshToken as string,
          });
      if (result.error || !isUsableSession(result.data.session)) {
        return this.setAuthCallbackMessage(this.authCallbackErrorCode(result.error));
      }
      await callbackClient.auth.signOut({ scope: "local" }).catch(() => undefined);
      return this.setAuthCallbackMessage("account_email_verified");
    } catch (error) {
      return this.setAuthCallbackMessage(this.authCallbackErrorCode(error));
    }
  }

  async requestPasswordReset(input: AccountPasswordResetRequest): Promise<void> {
    if (this.accountProvider === "cloudbase") {
      await this.requireCloudBase().requestPasswordReset(
        input.email,
        input.verificationCode,
        input.newPassword,
      );
      return;
    }
    const email = input.email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email) || email.length > 254) {
      throw new AccountDesktopError("account_email_invalid");
    }
    try {
      if (input.verificationCode !== undefined || input.newPassword !== undefined) {
        if (!/^\d{6}$/.test(input.verificationCode ?? ""))
          throw new AccountDesktopError("account_verification_invalid");
        if (
          !input.newPassword ||
          input.newPassword.length < 8 ||
          input.newPassword.length > 32 ||
          !/[a-zA-Z]/.test(input.newPassword) ||
          !/\d/.test(input.newPassword)
        )
          throw new AccountDesktopError("account_password_weak");
        if (!this.supabaseUrl || !this.supabasePublishableKey)
          throw new AccountDesktopError("account_not_configured");
        const recovery = createClient(this.supabaseUrl, this.supabasePublishableKey, {
          auth: SUPABASE_AUTH_OPTIONS,
        });
        try {
          const verified = await recovery.auth.verifyOtp({
            email,
            token: input.verificationCode!,
            type: "recovery",
          });
          if (verified.error || !verified.data.session)
            throw new AccountDesktopError("account_verification_invalid");
          const updated = await recovery.auth.updateUser({ password: input.newPassword });
          if (updated.error) throw updated.error;
        } finally {
          await recovery.auth.signOut({ scope: "local" }).catch(() => undefined);
        }
        return;
      }
      const { error } = await this.requireSupabase().auth.resetPasswordForEmail(email);
      if (error) throw error;
    } catch (error) {
      if (error instanceof AccountDesktopError) throw error;
      throw new AccountDesktopError("account_network_error", { cause: error });
    }
  }

  async requestVerificationCode(phone: string): Promise<void> {
    if (this.accountProvider !== "cloudbase") {
      throw new AccountDesktopError("account_not_configured");
    }
    await this.requireCloudBase().requestVerificationCode(phone);
  }

  async updateProfile(input: AccountProfileUpdateRequest): Promise<AccountSnapshot> {
    if (this.accountProvider === "cloudbase") {
      await this.ensureFreshSession(false);
      const profile = await this.requireCloudBase().updateProfile(input.displayName);
      this.updateSnapshot({ ...this.snapshot, status: "signed_in", profile });
      await this.refreshRememberedProfile(profile);
      return this.getSnapshot();
    }
    const profile = await this.authorizedProfileRequest("/api/account/profile", {
      method: "PUT",
      body: JSON.stringify(input),
    });
    this.updateSnapshot({ ...this.snapshot, status: "signed_in", profile });
    await this.refreshRememberedProfile(profile);
    return this.getSnapshot();
  }

  async updateAvatar(input: AccountAvatarUpdateRequest): Promise<AccountSnapshot> {
    const ownerId = this.snapshot.profile?.userId;
    const serverUrl = this.getRelayServerUrl();
    if (!isAccountAvatarPresetId(input.accountAvatarPresetId)) {
      throw new AccountDesktopError("account_avatar_invalid");
    }
    const profile = await this.authorizedProfileRequest("/api/account/avatar", {
      method: "PUT",
      body: JSON.stringify({ accountAvatarPresetId: input.accountAvatarPresetId }),
    }).catch((error: unknown) => {
      if (
        this.accountProvider === "cloudbase" &&
        input.accountAvatarPresetId?.startsWith("ip-") &&
        error instanceof AccountDesktopError &&
        error.message === "account_avatar_invalid"
      ) {
        throw new AccountDesktopError("account_avatar_server_outdated", { cause: error });
      }
      throw error;
    });
    if (
      !ownerId ||
      profile.userId !== ownerId ||
      this.snapshot.profile?.userId !== ownerId ||
      this.snapshot.status !== "signed_in" ||
      this.getRelayServerUrl() !== serverUrl
    )
      throw new AccountDesktopError("account_session_expired");
    this.updateSnapshot({ ...this.snapshot, status: "signed_in", profile });
    await this.refreshRememberedProfile(profile);
    return this.getSnapshot();
  }

  async logout(): Promise<AccountSnapshot> {
    this.authGeneration++;
    await this.cancelSessionRecovery();
    const current = this.session;
    if (this.accountProvider === "cloudbase") {
      await this.cloudbase?.signOut();
    } else if (current && this.supabase) {
      try {
        await this.supabase.auth.setSession({
          access_token: current.accessToken,
          refresh_token: current.refreshToken,
        });
        await this.supabase.auth.signOut({ scope: "local" });
      } catch {
        // Local session removal remains authoritative if the network is unavailable.
      }
    }
    await this.clearSession();
    this.updateSnapshot({
      status: "signed_out",
      configured: this.snapshot.configured,
      guestAllowed: this.snapshot.guestAllowed,
      developmentConnection: this.developmentConnection,
    });
    return this.getSnapshot();
  }

  async continueAsGuest(): Promise<AccountSnapshot> {
    this.authGeneration++;
    await this.cancelSessionRecovery();
    if (!this.snapshot.guestAllowed) throw new AccountDesktopError("account_guest_not_allowed");
    await this.clearSession();
    this.updateSnapshot({
      status: "guest",
      configured: this.snapshot.configured,
      guestAllowed: true,
      developmentConnection: this.developmentConnection,
      guestId: `guest:${randomUUID()}`,
    });
    return this.getSnapshot();
  }

  dispose(): void {
    this.authGeneration++;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    this.recoveryTimer = undefined;
  }

  private async authorizedProfileRequest(
    pathname: string,
    init: RequestInit,
  ): Promise<AccountProfile> {
    await this.ensureFreshSession(false);
    const response = await this.request<{ profile: AccountProfile }>(pathname, init, true);
    return response.profile;
  }

  async personalAlmanac(input: PersonalAlmanacRequest): Promise<PersonalAlmanacState> {
    if (!input?.userId || this.getSnapshot().profile?.userId !== input.userId)
      throw new AccountDesktopError("account_session_expired");
    const generation = this.authGeneration;
    const server = this.getRelayServerUrl();
    const assertCurrent = () => {
      if (
        generation !== this.authGeneration ||
        server !== this.getRelayServerUrl() ||
        this.getSnapshot().profile?.userId !== input.userId
      )
        throw new AccountDesktopError("account_session_expired");
    };
    const init: RequestInit =
      input.action === "read"
        ? { method: "GET" }
        : input.action === "clear"
          ? { method: "DELETE" }
          : input.action === "draw"
            ? {
                method: "POST",
                body: JSON.stringify({
                  roomId: typeof input.roomId === "string" ? input.roomId.slice(0, 160) : undefined,
                }),
              }
            : input.action === "save"
              ? { method: "PUT", body: JSON.stringify({ profile: input.profile }) }
              : {};
    if (!init.method) throw new AccountDesktopError("account_invalid_request");
    await this.ensureFreshSession(false);
    assertCurrent();
    const state = await this.request<PersonalAlmanacState>("/api/account/almanac", init, true);
    assertCurrent();
    return state;
  }

  private ensureFreshSession(
    forceProfile: boolean,
    forceRefresh = false,
  ): Promise<AccountAuthResponse> {
    const active = this.sessionRefresh;
    const generation = this.authGeneration,
      server = this.getRelayServerUrl();
    if (active?.generation === generation && active.server === server) {
      if (forceRefresh && !active.forced)
        return active.task.then(() => this.ensureFreshSession(forceProfile, true));
      return active.task;
    }
    const task = this.refreshSession(forceProfile, forceRefresh).finally(() => {
      if (this.sessionRefresh?.task === task) this.sessionRefresh = undefined;
    });
    this.sessionRefresh = { generation, server, forced: forceRefresh, task };
    return task;
  }

  private async refreshSession(
    forceProfile: boolean,
    forceRefresh: boolean,
  ): Promise<AccountAuthResponse> {
    if (!this.session) throw new AccountDesktopError("account_session_expired");
    let owner = this.session;
    const generation = this.authGeneration,
      server = this.getRelayServerUrl();
    const assertCurrent = () => {
      if (
        generation !== this.authGeneration ||
        owner !== this.session ||
        server !== this.getRelayServerUrl()
      )
        throw new AccountDesktopError("account_session_expired");
    };
    const accept = async (next: PersistedAccountSession) => {
      assertCurrent();
      const persisted = this.acceptSession({ ...next, userId: next.userId ?? owner.userId });
      owner = this.session!;
      await persisted;
      assertCurrent();
    };
    if (this.accountProvider === "cloudbase") {
      try {
        const restored = this.cloudbaseNeedsRestore
          ? await this.requireCloudBase().restore(this.session)
          : undefined;
        assertCurrent();
        if (restored) this.cloudbaseNeedsRestore = false;
        if (!restored) {
          const sdkSession = await this.requireCloudBase().getSession();
          assertCurrent();
          if (
            sdkSession.accessToken !== this.session.accessToken ||
            sdkSession.refreshToken !== this.session.refreshToken
          ) {
            const sdkProfile = await this.requireCloudBase().getProfile();
            assertCurrent();
            if (this.snapshot.profile && sdkProfile.userId !== this.snapshot.profile.userId)
              throw new AccountDesktopError("account_session_expired");
            await accept(sdkSession);
          }
        }
        const needsRefresh =
          !restored &&
          (forceRefresh ||
            this.session.expiresAt - Math.floor(Date.now() / 1_000) <= REFRESH_EARLY_SECONDS);
        const result =
          restored ??
          (needsRefresh
            ? await this.requireCloudBase().refresh()
            : {
                session: this.session,
                profile: forceProfile
                  ? await this.requireCloudBase().getProfile()
                  : this.snapshot.profile,
              });
        if (!result.profile) throw new AccountDesktopError("account_profile_unavailable");
        assertCurrent();
        if (result.session !== this.session) await accept(result.session);
        const profile =
          forceProfile || needsRefresh
            ? await this.request<{ profile: AccountProfile }>(
                "/api/account/me",
                { method: "GET" },
                true,
              ).then(
                (response) => response.profile,
                (error: unknown) => {
                  if (!isTransientSessionError(error)) throw error;
                  return result.profile;
                },
              )
            : result.profile;
        if (!profile) throw new AccountDesktopError("account_profile_unavailable");
        assertCurrent();
        this.scheduleRefresh();
        return { profile, session: this.session };
      } catch (error) {
        const userId =
          owner.userId ??
          (this.snapshot.status === "signed_in" ? this.snapshot.profile?.userId : undefined);
        if (
          error instanceof AccountDesktopError &&
          error.code === "account_session_expired" &&
          this.rememberSession &&
          userId &&
          typeof this.sessionStore.readRememberedLogin === "function"
        ) {
          assertCurrent();
          const recovered = await this.rememberedRecovery.recover(
            `${generation}:${server}`,
            userId,
            {
              current: () =>
                generation === this.authGeneration &&
                owner === this.session &&
                server === this.getRelayServerUrl(),
              read: () =>
                this.sessionStore
                  .readRememberedLogin(userId, this.savedAccountScope())
                  .catch(() => undefined),
              login: (identifier, password) => this.requireCloudBase().login(identifier, password),
            },
          );
          if (recovered) {
            await accept({ ...recovered.session, userId });
            this.updateSnapshot({
              ...this.snapshot,
              profile: recovered.profile,
              message: undefined,
            });
            return { profile: recovered.profile, session: this.session };
          }
        }
        if (error instanceof AccountDesktopError) throw error;
        throw new AccountDesktopError("account_session_expired", { cause: error });
      }
    }
    const secondsRemaining = this.session.expiresAt - Math.floor(Date.now() / 1_000);
    if (forceRefresh || secondsRemaining <= REFRESH_EARLY_SECONDS) {
      let refreshed: Session | undefined;
      try {
        const { data, error } = await this.requireSupabase().auth.refreshSession({
          refresh_token: this.session.refreshToken,
        });
        if (error || !data.session) throw error;
        refreshed = data.session;
      } catch (error) {
        throw new AccountDesktopError(
          isRetryableSupabaseRefreshError(error)
            ? "account_network_error"
            : "account_session_expired",
          { cause: error },
        );
      }
      assertCurrent();
      await accept(toPersistedSession(refreshed));
      const profile = (
        await this.request<{ profile: AccountProfile }>("/api/account/me", { method: "GET" }, true)
      ).profile;
      assertCurrent();
      return { profile, session: this.session };
    }
    if (forceProfile) {
      const result = await this.request<{ profile: AccountProfile }>(
        "/api/account/me",
        { method: "GET" },
        true,
      );
      assertCurrent();
      this.scheduleRefresh();
      return { profile: result.profile, session: this.session };
    }
    return { profile: this.snapshot.profile as AccountProfile, session: this.session };
  }

  private async acceptSession(
    session: PersistedAccountSession,
    shouldPersist = this.rememberSession,
  ): Promise<void> {
    this.session = { ...session };
    if (this.accountProvider === "cloudbase") this.cloudbaseNeedsRestore = false;
    this.rememberSession = shouldPersist;
    if (shouldPersist) {
      await this.sessionStore.write(this.session);
    } else {
      // A previous remembered session must not survive a deliberate opt-out.
      await this.sessionStore.clear();
    }
    this.scheduleRefresh();
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    if (!this.session) return;
    const delay = Math.max(
      30_000,
      (this.session.expiresAt - Math.floor(Date.now() / 1_000) - REFRESH_EARLY_SECONDS) * 1_000,
    );
    this.refreshTimer = setTimeout(() => {
      const generation = this.authGeneration,
        server = this.getRelayServerUrl();
      void this.ensureFreshSession(false)
        .then((result) => {
          if (generation !== this.authGeneration || server !== this.getRelayServerUrl()) return;
          if (result.profile) this.updateSnapshot({ ...this.snapshot, profile: result.profile });
        })
        .catch(async (error) => {
          if (generation !== this.authGeneration || server !== this.getRelayServerUrl()) return;
          const shouldRetry = Boolean(
            this.session && this.rememberSession && isTransientSessionError(error),
          );
          this.suspendSession();
          this.updateSnapshot({
            status: isTransientSessionError(error) ? "unavailable" : "signed_out",
            configured: this.snapshot.configured,
            guestAllowed: this.snapshot.guestAllowed,
            developmentConnection: this.developmentConnection,
            message: this.codeOf(error),
          });
          if (shouldRetry) this.scheduleSessionRecovery();
        });
    }, delay);
    this.refreshTimer.unref?.();
  }

  private async clearSession(): Promise<void> {
    this.suspendSession();
    await this.sessionStore.clear();
  }

  private suspendSession(): void {
    this.authGeneration++;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined;
    this.session = undefined;
    this.cloudbaseNeedsRestore = false;
    this.rememberSession = true;
  }

  private scheduleSessionRecovery(): void {
    if (this.recoveryTimer || this.recoveryAttempts >= this.sessionRecoveryDelaysMs.length) return;
    const delay = this.sessionRecoveryDelaysMs[this.recoveryAttempts++]!;
    this.recoveryTimer = setTimeout(() => {
      this.recoveryTimer = undefined;
      const pending = this.initialize()
        .then(() => undefined)
        .catch(() => {
          this.suspendSession();
          this.updateSnapshot({
            status: "unavailable",
            configured: this.snapshot.configured,
            guestAllowed: this.snapshot.guestAllowed,
            developmentConnection: this.developmentConnection,
            message: "account_secure_storage_unavailable",
          });
        });
      this.recoveryInFlight = pending;
      void pending.finally(() => {
        if (this.recoveryInFlight === pending) this.recoveryInFlight = undefined;
      });
    }, delay);
    this.recoveryTimer.unref?.();
  }

  private async cancelSessionRecovery(): Promise<void> {
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    this.recoveryTimer = undefined;
    if (this.recoveryInFlight) await this.recoveryInFlight;
    if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    this.recoveryTimer = undefined;
    this.recoveryAttempts = 0;
  }

  private savedAccountScope(): string | undefined {
    return this.accountProvider === "cloudbase"
      ? this.cloudbaseEnvId && `cloudbase:${this.cloudbaseEnvId}`
      : this.supabaseUrl && `supabase:${this.supabaseUrl}`;
  }

  private async persistRememberedLogin(
    identifier: string,
    password: string,
    profile: AccountProfile,
  ): Promise<void> {
    const login = { identifier, password, profile };
    try {
      if (this.rememberSession)
        await this.sessionStore.writeRememberedLogin(login, this.savedAccountScope());
      else await this.sessionStore.removeRememberedAccount(login, this.savedAccountScope());
    } catch {
      await this.log("warn", "Saved account update deferred").catch(() => undefined);
    }
  }

  private async refreshRememberedProfile(profile: AccountProfile): Promise<void> {
    try {
      if (this.snapshot.profile?.userId !== profile.userId || !this.rememberSession) return;
      await this.sessionStore.updateRememberedProfile(profile, this.savedAccountScope());
    } catch {
      await this.log("warn", "Remembered account portrait refresh deferred").catch(() => undefined);
    }
  }

  private async request<T>(pathname: string, init: RequestInit, authorized = false): Promise<T> {
    const base = accountApiBase(this.getRelayServerUrl());
    if (!base) throw new AccountDesktopError("account_server_not_configured");
    const isPublicStatusProbe = pathname === "/api/account/status" && init.method === "GET";
    const isAuthorizedDevelopmentRequest = authorized && this.developmentConnection;
    if (
      base.protocol !== "https:" &&
      !isLoopback(base.hostname) &&
      !isPublicStatusProbe &&
      !isAuthorizedDevelopmentRequest
    ) {
      throw new AccountDesktopError("account_secure_transport_required");
    }
    const url = new URL(pathname, base);
    const headers = new Headers(init.headers);
    headers.set("accept", "application/json");
    if (init.body) headers.set("content-type", "application/json; charset=utf-8");
    if (authorized) {
      const token = this.session?.accessToken;
      if (!token) throw new AccountDesktopError("account_session_expired");
      headers.set("authorization", `Bearer ${token}`);
    }
    let response: Response;
    try {
      response = await this.fetcher(url.toString(), {
        ...init,
        headers,
        signal: AbortSignal.timeout(12_000),
      });
    } catch (error) {
      throw new AccountDesktopError("account_server_unreachable", { cause: error });
    }
    if (isPublicStatusProbe && response.status === 404) {
      throw new AccountDesktopError("account_server_upgrade_required");
    }
    if (response.status >= 500) {
      throw new AccountDesktopError("account_server_unreachable");
    }
    let body: T | AccountErrorBody;
    try {
      body = (await response.json()) as T | AccountErrorBody;
    } catch (error) {
      throw new AccountDesktopError(
        isPublicStatusProbe ? "account_not_configured" : "account_server_invalid_response",
        { cause: error },
      );
    }
    if (!response.ok) {
      if (isPublicStatusProbe) throw new AccountDesktopError("account_not_configured");
      const code = (body as AccountErrorBody).error?.code ?? "account_request_failed";
      throw new AccountDesktopError(code);
    }
    return body as T;
  }

  private configureSupabase(status: AccountServerStatus): boolean {
    const supabaseUrl = status.auth?.supabaseUrl?.trim();
    const publishableKey = status.auth?.publishableKey?.trim();
    const usernameLoginUrl = status.auth?.usernameLoginUrl?.trim();
    if (!supabaseUrl || !publishableKey) return false;
    try {
      const base = new URL(supabaseUrl);
      const login = usernameLoginUrl ? new URL(usernameLoginUrl) : undefined;
      if (base.protocol !== "https:" || base.username || base.password) return false;
      if (
        login &&
        (login.protocol !== "https:" ||
          base.origin !== login.origin ||
          login.username ||
          login.password)
      )
        return false;
      this.supabase = createClient(base.origin, publishableKey, { auth: SUPABASE_AUTH_OPTIONS });
      this.supabaseUrl = base.origin;
      this.supabasePublishableKey = publishableKey;
      this.usernameLoginUrl = login?.toString();
      return true;
    } catch {
      return false;
    }
  }

  private configureProvider(status: AccountServerStatus): boolean {
    this.accountProvider = status.auth?.provider === "cloudbase" ? "cloudbase" : "supabase";
    if (this.accountProvider === "cloudbase") {
      const envId = status.auth?.cloudbaseEnvId?.trim() || process.env.CLOUDBASE_ENV_ID?.trim();
      const region =
        status.auth?.cloudbaseRegion?.trim() ||
        process.env.CLOUDBASE_REGION?.trim() ||
        "ap-shanghai";
      const publishableKey =
        process.env.CLOUDBASE_PUBLISHABLE_KEY?.trim() ||
        status.auth?.cloudbasePublishableKey?.trim();
      if (!envId || !publishableKey) return false;
      this.cloudbaseEnvId = envId;
      try {
        this.cloudbase = new CloudBaseAccountClient(
          {
            envId,
            region,
            publishableKey,
          },
          {
            onDiagnostic: (diagnostic) => {
              void this.log("warn", "CloudBase account request failed", { ...diagnostic }).catch(
                () => undefined,
              );
            },
          },
        );
        return true;
      } catch {
        return false;
      }
    }
    return this.configureSupabase(status);
  }

  private requireSupabase(): SupabaseClient {
    if (!this.supabase) throw new AccountDesktopError("account_not_configured");
    return this.supabase;
  }

  private requireCloudBase(): CloudBaseAccountClient {
    if (!this.cloudbase) throw new AccountDesktopError("account_not_configured");
    return this.cloudbase;
  }

  private async loginWithUsername(identifier: string, password: string): Promise<Session> {
    if (!this.usernameLoginUrl || !this.supabasePublishableKey) {
      throw new AccountDesktopError("account_username_login_unavailable");
    }
    let response: Response;
    try {
      response = await this.fetcher(this.usernameLoginUrl, {
        method: "POST",
        headers: {
          accept: "application/json",
          apikey: this.supabasePublishableKey,
          authorization: `Bearer ${this.supabasePublishableKey}`,
          "content-type": "application/json; charset=utf-8",
        },
        body: JSON.stringify({ identifier, password }),
        signal: AbortSignal.timeout(12_000),
      });
    } catch (error) {
      throw new AccountDesktopError("account_username_login_network_error", { cause: error });
    }
    const body = (await response.json().catch(() => ({}))) as UsernameLoginResponse;
    const serverCode = body.error?.code;
    if (serverCode === "account_invalid_credentials" && response.status < 500) {
      throw new AccountDesktopError("account_invalid_credentials");
    }
    if (serverCode === "account_network_error") {
      throw new AccountDesktopError("account_username_login_network_error");
    }
    if (
      serverCode === "account_username_login_unavailable" ||
      response.status === 404 ||
      response.status >= 500 ||
      !isUsableSession(body.session)
    ) {
      throw new AccountDesktopError("account_username_login_unavailable");
    }
    return body.session;
  }

  private setAuthCallbackMessage(message: string): AccountSnapshot {
    this.updateSnapshot({
      status: this.snapshot.status === "signed_in" ? "signed_in" : "signed_out",
      configured: this.snapshot.configured,
      guestAllowed: this.snapshot.guestAllowed,
      developmentConnection: this.developmentConnection,
      profile: this.snapshot.status === "signed_in" ? this.snapshot.profile : undefined,
      message,
    });
    return this.getSnapshot();
  }

  private authCallbackErrorCode(error: unknown): string {
    const detail =
      error && typeof error === "object"
        ? `${"code" in error ? String(error.code) : ""} ${"message" in error ? String(error.message) : ""}`
        : String(error ?? "");
    const normalized = detail.toLowerCase();
    if (normalized.includes("expired") || normalized.includes("otp_expired")) {
      return "account_email_verification_expired";
    }
    if (normalized.includes("cancel") || normalized.includes("access_denied")) {
      return "account_email_verification_cancelled";
    }
    return normalized.includes("account_not_configured")
      ? "account_not_configured"
      : "account_email_verification_failed";
  }

  private validateRegistration(
    username: string,
    email: string,
    password: string,
    displayName: string,
  ): void {
    const isValidUsername =
      username.length >= 3 &&
      username.length <= 32 &&
      USERNAME_EDGE_CHARACTER.test(username[0] ?? "") &&
      USERNAME_EDGE_CHARACTER.test(username.at(-1) ?? "") &&
      /[a-z]/i.test(username) &&
      Array.from(username).every((character) => USERNAME_ALLOWED_CHARACTER.test(character));
    if (!isValidUsername) {
      throw new AccountDesktopError("account_username_invalid");
    }
    if (RESERVED_USERNAMES.has(username.toLowerCase())) {
      throw new AccountDesktopError("account_username_reserved");
    }
    if (!EMAIL_PATTERN.test(email) || email.length > 254) {
      throw new AccountDesktopError("account_email_invalid");
    }
    if (password.length < 8 || password.length > 128) {
      throw new AccountDesktopError("account_password_weak");
    }
    if (!displayName || Array.from(displayName).length > 32) {
      throw new AccountDesktopError("account_invalid_request");
    }
  }

  private registrationError(error: unknown): AccountDesktopError {
    const detail =
      error && typeof error === "object"
        ? `${"code" in error ? String(error.code) : ""} ${"message" in error ? String(error.message) : ""}`.toLowerCase()
        : "";
    if (detail.includes("username") || detail.includes("database error")) {
      return new AccountDesktopError("account_username_taken");
    }
    if (detail.includes("already") || detail.includes("registered") || detail.includes("exists")) {
      return new AccountDesktopError("account_email_taken");
    }
    return new AccountDesktopError("account_network_error");
  }

  private updateSnapshot(snapshot: AccountSnapshot): void {
    this.snapshot = snapshot;
    this.emit("change", this.getSnapshot());
  }

  private codeOf(error: unknown): string {
    return error instanceof AccountDesktopError || error instanceof Error
      ? error.message
      : "account_request_failed";
  }

  private async log(
    level: RendererLogPayload["level"],
    message: string,
    context?: Record<string, unknown>,
  ): Promise<void> {
    await this.writeLog?.({ category: "app", level, message, context });
  }
}
