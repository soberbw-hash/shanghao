import assert from "node:assert/strict";
import test from "node:test";
import { CloudBaseAccountClient, type CloudBaseAccountAuth } from "../src/main/cloudbase-account";

const fixture = () => {
  const recipients: string[] = [];
  const submitted: unknown[] = [];
  let failure = false;
  let sendError: unknown;
  const client = new CloudBaseAccountClient(
    { envId: "test", region: "ap-shanghai", publishableKey: "test" },
    {
      auth: {
        resetPasswordForEmail: async (target: string) => {
          recipients.push(target);
          if (sendError) return { data: null, error: sendError };
          return {
            data: {
              updateUser: async (input: unknown) => {
                submitted.push(input);
                return failure ? { error: { code: "invalid_verification_code" } } : { data: {} };
              },
            },
          };
        },
      } as unknown as CloudBaseAccountAuth,
    },
  );
  return {
    client,
    recipients,
    submitted,
    fail: (value: boolean) => {
      failure = value;
    },
    setSendError: (error: unknown) => {
      sendError = error;
    },
  };
};

test("password reset requires an issued challenge bound to the same account", async () => {
  const { client, submitted } = fixture();
  await assert.rejects(client.requestPasswordReset("13800000000", "123456", "TestPass123"), {
    code: "account_verification_expired",
  });
  await client.requestPasswordReset("13800000000");
  await assert.rejects(client.requestPasswordReset("13900000000", "123456", "TestPass123"), {
    code: "account_verification_expired",
  });
  assert.equal(submitted.length, 0);
});

test("password reset forwards the nonce and password only after local validation and consumes success", async () => {
  const { client, submitted } = fixture();
  await client.requestPasswordReset("13800000000");
  await assert.rejects(client.requestPasswordReset("13800000000", "12", "TestPass123"), {
    code: "account_verification_invalid",
  });
  await assert.rejects(client.requestPasswordReset("13800000000", "123456", "short"), {
    code: "account_password_weak",
  });
  assert.equal(submitted.length, 0);
  await client.requestPasswordReset("13800000000", "123456", "TestPass123");
  assert.deepEqual(submitted, [{ nonce: "123456", password: "TestPass123" }]);
  await assert.rejects(client.requestPasswordReset("13800000000", "123456", "TestPass123"), {
    code: "account_verification_expired",
  });
});

test("provider verification failure never becomes success and permits a corrected code", async () => {
  const { client, fail, submitted } = fixture();
  await client.requestPasswordReset("13800000000");
  fail(true);
  await assert.rejects(client.requestPasswordReset("13800000000", "000000", "TestPass123"));
  fail(false);
  await client.requestPasswordReset("13800000000", "123456", "TestPass123");
  assert.equal(submitted.length, 2);
});

test("password reset sends a canonical phone number or email and accepts the same target format", async () => {
  const { client, recipients, submitted } = fixture();
  await client.requestPasswordReset("138-0000-0000");
  await client.requestPasswordReset("+86 138 0000 0000", "123456", "TestPass123");
  await client.requestPasswordReset("User@Example.com");
  await client.requestPasswordReset("user@example.com", "123456", "TestPass123");
  assert.deepEqual(recipients, ["+86 13800000000", "user@example.com"]);
  assert.equal(submitted.length, 2);
  await assert.rejects(client.requestPasswordReset("display-name"), {
    code: "account_phone_invalid",
  });
  assert.equal(recipients.length, 2);
});

test("reset send errors identify the channel or limit and a failed resend preserves the first code", async () => {
  const { client, setSendError, submitted } = fixture();
  await client.requestPasswordReset("13800000000");
  setSendError({ code: "resource_exhausted" });
  await assert.rejects(client.requestPasswordReset("13800000000"), {
    code: "account_verification_rate_limited",
  });
  await client.requestPasswordReset("13800000000", "123456", "TestPass123");
  assert.equal(submitted.length, 1);
  setSendError({ code: "provider_not_enabled" });
  await assert.rejects(client.requestPasswordReset("13800000000"), {
    code: "account_sms_channel_unavailable",
  });
  await assert.rejects(client.requestPasswordReset("user@example.com"), {
    code: "account_email_channel_unavailable",
  });
  setSendError({ code: "internal", message: "verification dispatch failed" });
  await assert.rejects(client.requestPasswordReset("13800000000"), {
    code: "account_verification_send_failed",
  });
});
