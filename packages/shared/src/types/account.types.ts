import type { AccountAvatarPresetId } from "../constants/account-avatars";

export type AccountStatus =
  "loading" | "signed_out" | "signed_in" | "guest" | "verification_required" | "unavailable";

export interface AccountProfile {
  userId: string;
  username: string;
  displayName: string;
  email?: string;
  avatarUrl?: string;
  accountAvatarPresetId?: AccountAvatarPresetId;
}

export interface AccountSnapshot {
  status: AccountStatus;
  configured: boolean;
  guestAllowed: boolean;
  /** True only while the relay explicitly permits access-token auth over a development ws/http link. */
  developmentConnection?: boolean;
  profile?: AccountProfile;
  guestId?: string;
  message?: string;
}

export interface AccountLoginRequest {
  identifier: string;
  password: string;
  /** Keep the encrypted session and local sign-in for this account. Defaults to true. */
  rememberMe?: boolean;
}

/** Local sign-in stored encrypted and read only by the desktop main process. */
export interface AccountRememberedLogin {
  identifier: string;
  password: string;
  /** Last authenticated identity, stored with these encrypted credentials, not local settings. */
  profile?: AccountProfile;
}

/** Metadata for the local account picker. Credentials stay in the main process. */
export interface SavedAccount {
  id: string;
  identifier: string;
  profile?: AccountProfile;
}

export interface CloudBaseClientConfig {
  envId: string;
  region: string;
  publishableKey: string;
}

export interface AccountRegisterRequest {
  username: string;
  /** CloudBase registration uses a phone number and SMS verification. */
  phone?: string;
  verificationCode?: string;
  /** Kept optional only for the staged Supabase fallback path. */
  email?: string;
  password: string;
  displayName?: string;
  accountAvatarPresetId?: AccountAvatarPresetId;
}

export interface AccountPasswordResetRequest {
  email: string;
  verificationCode?: string;
  newPassword?: string;
}

export interface AccountProfileUpdateRequest {
  displayName: string;
}

export interface AccountAvatarUpdateRequest {
  accountAvatarPresetId: AccountAvatarPresetId;
}
