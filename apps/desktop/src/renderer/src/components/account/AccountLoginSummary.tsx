import { Check, ChevronDown, Plus, X } from "lucide-react";
import { useRef } from "react";
import type { SavedAccount } from "@private-voice/shared";

import { accountProfileAvatarSource } from "../../features/account/accountAvatarPresets";
import { AccountAvatar } from "./AccountAvatar";
import "./AccountLoginSummary.css";

function SavedAccountIdentity({ account }: { account: SavedAccount }) {
  const name = account.profile?.displayName ?? account.identifier;
  return (
    <>
      <AccountAvatar
        className="account-remembered-avatar"
        name={name}
        src={account.profile?.avatarUrl}
        fallbackSrc={accountProfileAvatarSource(account.profile)}
      />
      <span className="account-remembered-copy">
        <strong>{name}</strong>
        {account.profile?.username && <small>@{account.profile.username}</small>}
      </span>
    </>
  );
}

export function AccountLoginSummary({
  accounts,
  selected,
  disabled,
  onSelect,
  onForget,
}: {
  accounts: SavedAccount[];
  selected?: SavedAccount;
  disabled: boolean;
  onSelect: (account?: SavedAccount) => void;
  onForget: (id: string) => void;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  if (accounts.length === 0) return null;

  const select = (account?: SavedAccount) => {
    if (details.current) details.current.open = false;
    trigger.current?.focus();
    onSelect(account);
  };

  return (
    <details
      ref={details}
      className="account-login-summary"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.preventDefault();
        event.currentTarget.open = false;
        trigger.current?.focus();
      }}
    >
      <summary
        ref={trigger}
        className="account-remembered-identity"
        aria-label="选择已保存的账号"
        aria-disabled={disabled || undefined}
        onClick={(event) => {
          if (disabled) event.preventDefault();
        }}
      >
        {selected ? <SavedAccountIdentity account={selected} /> : <strong>选择已保存的账号</strong>}
        <ChevronDown className="account-saved-chevron" size={16} aria-hidden="true" />
      </summary>
      <div className="account-saved-menu" role="group" aria-label="本机保存的账号">
        <ul>
          {accounts.map((account) => (
            <li key={account.id}>
              <button
                type="button"
                className="account-saved-option"
                aria-pressed={selected?.id === account.id}
                disabled={disabled}
                onClick={() => select(account)}
              >
                <SavedAccountIdentity account={account} />
                {selected?.id === account.id && <Check size={15} aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="account-saved-forget"
                aria-label={`移除本机记录 ${account.profile?.displayName ?? account.identifier}`}
                title="移除本机记录"
                disabled={disabled}
                onClick={() => {
                  trigger.current?.focus();
                  onForget(account.id);
                }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="account-saved-new"
          disabled={disabled}
          onClick={() => select()}
        >
          <Plus size={15} aria-hidden="true" />
          使用其他账号
        </button>
      </div>
    </details>
  );
}
