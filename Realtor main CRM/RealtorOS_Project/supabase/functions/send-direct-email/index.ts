// send-direct-email — Phase 2.
// Authenticated (verify_jwt = true). Sends one 1-to-1 email directly to a
// CRM contact accessible to the caller, preferring the caller's resolved
// connected mailbox (personal Gmail/Outlook or shared workspace mailbox per
// workspace_mailbox_policies) with Resend fallback when configured.
//
// Security & reliability guarantees:
//   * Uses userClient (RLS) to verify contact visibility & ownership scope.
//   * Atomic server claim via public.realtoros_claim_manual_send (service_role):
//     advisory lock, idempotency key + 30s lease retry, suppression/opt-out
//     checks, and burst + daily rate limits.
//   * Mailbox sends have no provider idempotency key: ambiguous outcomes stay
//     queued and leased retries resolve terminally (mailbox_outcome_unconfirmed)
//     rather than resending.
//   * Never logs PII, tokens, or secrets (no console.* anywhere).
import {
  createAdminClient,
  createUserClient,
  corsHeaders,
  isUuid,
  jsonResponse,
  readJsonBody,
} from "../_shared/runtime.ts";
import {
  markConnectionError,
  markConnectionRevoked,
  resolveRoute,
  sendViaGmail,
  sendViaMicrosoft,
} from "../_shared/mailbox-send.ts";
import { encryptRefreshToken } from "../_shared/mailbox-oauth.ts";

const DISPLAY_NAME_MAX = 100;
const SUBJECT_MAX = 200;
const BODY_MAX = 50_000;
const EMAIL_MAX = 254;
const CONTACT_ID_MAX = 128;
const CONTROL_CHARS = /[\x00-\x1F\x7F]/;
const UNSAFE_HEADER_CHARS = /[<>"\\,]/;
const EMAIL_SHAPE =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const DOMAIN_SHAPE =
  /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const PROVIDER_ID_MAX = 128;
const PROVIDER_ID_SHAPE = /^[A-Za-z0-9_.-]+$/;

const RATE_LIMIT_SHORT_WINDOW_SECONDS = 15 * 60;
const RATE_LIMIT_SHORT_MAX = 30;
const RATE_LIMIT_DAILY_WINDOW_SECONDS = 24 * 60 * 60;
const RATE_LIMIT_DAILY_MAX = 200;
const SEND_LEASE_SECONDS = 30;
const RESEND_TIMEOUT_MS = 10_000;

const MESSAGE_SELECT_COLUMNS =
  "id,status,provider,provider_message_id,recipient,subject,sender_display_name,sender_address,queued_at,sent_at,delivered_at,failed_at,error_code,error_message";

function isValidDisplayName(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    trimmed === value &&
    trimmed.length >= 1 &&
    trimmed.length <= DISPLAY_NAME_MAX &&
    !CONTROL_CHARS.test(trimmed) &&
    !UNSAFE_HEADER_CHARS.test(trimmed)
  );
}

function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== "string") return "RealtorCRM";
  const cleaned = raw
    .replace(CONTROL_CHARS, "")
    .replace(UNSAFE_HEADER_CHARS, "")
    .trim()
    .slice(0, DISPLAY_NAME_MAX);
  return cleaned || "RealtorCRM";
}

function isValidEmailAddress(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    trimmed === value &&
    trimmed.length >= 1 &&
    trimmed.length <= EMAIL_MAX &&
    !CONTROL_CHARS.test(trimmed) &&
    !trimmed.includes(",") &&
    EMAIL_SHAPE.test(trimmed)
  );
}

function senderAliasFor(userId: string): string {
  const hex = userId.replace(/[^a-f0-9]/gi, "").toLowerCase();
  return `agent-${hex.slice(0, 12)}`;
}

function isValidDomain(value: string): boolean {
  return value.length > 0 && value.length <= 253 && DOMAIN_SHAPE.test(value);
}

function isValidProviderMessageId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    trimmed === value &&
    trimmed.length > 0 &&
    trimmed.length <= PROVIDER_ID_MAX &&
    PROVIDER_ID_SHAPE.test(trimmed)
  );
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405, {
      Allow: "POST, OPTIONS",
    });
  }

  try {
    const authorization = request.headers.get("authorization") ?? "";
    if (!authorization.startsWith("Bearer ")) {
      return jsonResponse({ error: "authentication_required" }, 401);
    }
    const userClient = createUserClient(authorization);
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) {
      return jsonResponse({ error: "authentication_required" }, 401);
    }

    let input: {
      contact_id?: unknown;
      subject?: unknown;
      body_text?: unknown;
      template_id?: unknown;
      idempotency_key?: unknown;
    };
    try {
      input = await readJsonBody(request, 120_000) as typeof input;
    } catch (error) {
      if (error instanceof RangeError) {
        return jsonResponse({ error: "request_too_large" }, 413);
      }
      return jsonResponse({ error: "invalid_json" }, 400);
    }

    const contactId = typeof input.contact_id === "string" ? input.contact_id.trim() : "";
    const subject = typeof input.subject === "string" ? input.subject.trim() : "";
    const bodyText = typeof input.body_text === "string" ? input.body_text.trim() : "";
    const idempotencyKey = input.idempotency_key;
    const rawTemplateId = input.template_id;
    const templateId = rawTemplateId === undefined || rawTemplateId === null || rawTemplateId === ""
      ? null
      : rawTemplateId;

    if (
      !contactId ||
      contactId.length > CONTACT_ID_MAX ||
      CONTROL_CHARS.test(contactId) ||
      typeof idempotencyKey !== "string" || !isUuid(idempotencyKey) ||
      (templateId !== null && (typeof templateId !== "string" || !isUuid(templateId)))
    ) {
      return jsonResponse({ error: "invalid_request" }, 422);
    }

    if (!subject || subject.length > SUBJECT_MAX || CONTROL_CHARS.test(subject)) {
      return jsonResponse({ error: "invalid_subject" }, 422);
    }
    if (!bodyText || bodyText.length > BODY_MAX) {
      return jsonResponse({ error: "invalid_body" }, 422);
    }

    // Verify contact access strictly via RLS on the caller's userClient.
    const { data: contact, error: contactError } = await userClient
      .from("contacts")
      .select("id,email,unsubscribe_detected_at")
      .eq("id", contactId)
      .maybeSingle();
    if (contactError) {
      return jsonResponse({ error: "internal_error" }, 500);
    }
    if (!contact) {
      return jsonResponse({ error: "contact_not_found" }, 404);
    }
    if (!isValidEmailAddress(contact.email)) {
      return jsonResponse({ error: "contact_missing_email" }, 422);
    }
    if (contact.unsubscribe_detected_at) {
      return jsonResponse({ error: "suppressed_recipient" }, 422);
    }
    const recipientEmail = contact.email.trim();

    const admin = createAdminClient();

    // Optional template verification: only attach a template_id owned in the caller's workspace.
    if (templateId !== null) {
      const { data: tpl, error: tplErr } = await userClient
        .from("message_templates")
        .select("id,channel")
        .eq("id", templateId)
        .maybeSingle();
      if (tplErr) {
        return jsonResponse({ error: "internal_error" }, 500);
      }
      if (!tpl || tpl.channel !== "email") {
        return jsonResponse({ error: "template_not_found" }, 404);
      }
    }

    // Check sender profile (if present & explicitly turned off, respect that switch).
    const { data: senderProfile, error: senderProfileError } = await admin
      .from("email_sender_profiles")
      .select("user_id,display_name,reply_to_email,is_enabled,provider")
      .eq("user_id", user.id)
      .maybeSingle();
    if (senderProfileError) {
      return jsonResponse({ error: "internal_error" }, 500);
    }
    if (senderProfile && senderProfile.is_enabled === false) {
      return jsonResponse({ error: "sender_profile_disabled" }, 422);
    }

    // Resolve sending route (personal mailbox -> shared mailbox -> Resend per workspace policy).
    const encryptionKey = Deno.env.get("MAILBOX_TOKEN_ENCRYPTION_KEY") ?? "";
    const hasGoogleSecrets = Boolean(
      encryptionKey && Deno.env.get("GOOGLE_CLIENT_ID") && Deno.env.get("GOOGLE_CLIENT_SECRET"),
    );
    const hasMicrosoftSecrets = Boolean(
      encryptionKey && Deno.env.get("MICROSOFT_CLIENT_ID") && Deno.env.get("MICROSOFT_CLIENT_SECRET"),
    );
    const route = await resolveRoute(admin, user.id);
    const mailboxStep = route.steps.find((step): step is Extract<typeof step, { via: "gmail" | "microsoft" }> => {
      if (step.via === "gmail") return hasGoogleSecrets;
      if (step.via === "microsoft") return hasMicrosoftSecrets;
      return false;
    }) ?? null;

    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const resendSendingDomain = Deno.env.get("RESEND_SENDING_DOMAIN");
    const resendEnvReady = Boolean(
      resendApiKey && resendApiKey.trim() &&
      resendSendingDomain && isValidDomain(resendSendingDomain.trim()),
    );
    const senderProfileReady = Boolean(
      senderProfile &&
      senderProfile.is_enabled === true &&
      isValidDisplayName(senderProfile.display_name) &&
      isValidEmailAddress(senderProfile.reply_to_email) &&
      senderProfile.provider === "resend",
    );

    if (!mailboxStep && !resendEnvReady) {
      return jsonResponse({ error: "provider_not_configured" }, 503);
    }
    if (!mailboxStep && !senderProfileReady) {
      return jsonResponse({ error: "sender_profile_incomplete" }, 422);
    }

    const senderDisplayName = (senderProfile && isValidDisplayName(senderProfile.display_name))
      ? senderProfile.display_name
      : sanitizeDisplayName(user.user_metadata?.full_name || user.user_metadata?.name || "");
    const replyToEmail = (senderProfile && isValidEmailAddress(senderProfile.reply_to_email))
      ? senderProfile.reply_to_email
      : (mailboxStep ? mailboxStep.connection.email_address : (isValidEmailAddress(user.email) ? user.email.trim() : ""));
    if (!replyToEmail) {
      return jsonResponse({ error: "sender_profile_incomplete" }, 422);
    }
    const senderAddress = mailboxStep
      ? mailboxStep.connection.email_address
      : `${senderAliasFor(user.id)}@${resendSendingDomain!.trim().toLowerCase()}`;

    // Atomic claim + suppression + rate limit.
    const { data: claimData, error: claimError } = await admin.rpc("realtoros_claim_manual_send", {
      p_user_id: user.id,
      p_contact_id: contactId,
      p_idempotency_key: idempotencyKey,
      p_template_id: templateId,
      p_recipient: recipientEmail,
      p_subject: subject,
      p_body_snapshot: bodyText,
      p_sender_display_name: senderDisplayName,
      p_sender_address: senderAddress,
      p_reply_to_email: replyToEmail,
      p_short_window_seconds: RATE_LIMIT_SHORT_WINDOW_SECONDS,
      p_short_window_max: RATE_LIMIT_SHORT_MAX,
      p_daily_window_seconds: RATE_LIMIT_DAILY_WINDOW_SECONDS,
      p_daily_window_max: RATE_LIMIT_DAILY_MAX,
      p_lease_seconds: SEND_LEASE_SECONDS,
    });
    if (claimError || !claimData || typeof claimData !== "object") {
      return jsonResponse({ error: "internal_error" }, 500);
    }
    const claim = claimData as {
      outcome?: unknown;
      message_id?: unknown;
      retry_after_seconds?: unknown;
    };

    if (claim.outcome === "not_in_workspace") {
      return jsonResponse({ error: "forbidden" }, 403);
    }
    if (claim.outcome === "contact_not_found") {
      return jsonResponse({ error: "contact_not_found" }, 404);
    }
    if (claim.outcome === "suppressed_recipient") {
      return jsonResponse({ error: "suppressed_recipient" }, 422);
    }
    if (claim.outcome === "rate_limited") {
      const retryAfter = typeof claim.retry_after_seconds === "number" ? claim.retry_after_seconds : 900;
      return jsonResponse({ error: "rate_limited", retry_after_seconds: retryAfter }, 429, {
        "Retry-After": String(retryAfter),
      });
    }
    if (claim.outcome === "in_progress") {
      const retryAfter = typeof claim.retry_after_seconds === "number" ? claim.retry_after_seconds : SEND_LEASE_SECONDS;
      return jsonResponse({ error: "send_in_progress", retry_after_seconds: retryAfter }, 409, {
        "Retry-After": String(retryAfter),
      });
    }
    if (claim.outcome === "existing") {
      if (typeof claim.message_id !== "string") return jsonResponse({ error: "internal_error" }, 500);
      const { data: existingRow, error: existingFetchError } = await admin
        .from("outbound_messages")
        .select(MESSAGE_SELECT_COLUMNS)
        .eq("id", claim.message_id)
        .maybeSingle();
      if (existingFetchError || !existingRow) return jsonResponse({ error: "internal_error" }, 500);
      return jsonResponse({ ok: true, message: existingRow });
    }
    if (claim.outcome !== "created" && claim.outcome !== "retry_claimed") {
      return jsonResponse({ error: "internal_error" }, 500);
    }
    if (typeof claim.message_id !== "string") {
      return jsonResponse({ error: "internal_error" }, 500);
    }
    const messageId = claim.message_id;

    // Leased retry of a mailbox-pinned row never resends.
    if (claim.outcome === "retry_claimed") {
      const { data: pinnedRow } = await admin
        .from("outbound_messages")
        .select("provider")
        .eq("id", messageId)
        .maybeSingle();
      if (pinnedRow && (pinnedRow.provider === "gmail" || pinnedRow.provider === "microsoft")) {
        const { data: resolvedRow, error: resolveError } = await admin
          .from("outbound_messages")
          .update({
            status: "failed",
            failed_at: new Date().toISOString(),
            error_code: "mailbox_outcome_unconfirmed",
            error_message: "The earlier mailbox send attempt could not be confirmed, and mailbox sends cannot be retried safely. Send a new email to try again.",
          })
          .eq("id", messageId)
          .select(MESSAGE_SELECT_COLUMNS)
          .single();
        if (resolveError) return jsonResponse({ error: "message_update_failed" }, 500);
        return jsonResponse({ ok: true, message: resolvedRow });
      }
    }

    // Fresh claim with connected mailbox route: pin provider BEFORE sending.
    if (claim.outcome === "created" && mailboxStep) {
      const mailbox = mailboxStep.connection;
      const { error: pinError } = await admin
        .from("outbound_messages")
        .update({ provider: mailbox.provider, sender_address: mailbox.email_address })
        .eq("id", messageId)
        .eq("status", "queued");
      if (pinError) return jsonResponse({ error: "internal_error" }, 500);

      const mailboxMessage = {
        fromName: senderDisplayName,
        fromEmail: mailbox.email_address,
        to: recipientEmail,
        replyTo: [replyToEmail],
        subject,
        text: bodyText,
      };
      const sendResult = mailbox.provider === "microsoft"
        ? await sendViaMicrosoft({
          connection: mailbox,
          encryptionKey,
          clientId: Deno.env.get("MICROSOFT_CLIENT_ID") ?? "",
          clientSecret: Deno.env.get("MICROSOFT_CLIENT_SECRET") ?? "",
          message: mailboxMessage,
        })
        : await sendViaGmail({
          connection: mailbox,
          encryptionKey,
          clientId: Deno.env.get("GOOGLE_CLIENT_ID") ?? "",
          clientSecret: Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "",
          message: mailboxMessage,
        });

      if (sendResult.outcome === "sent" && "rotatedRefreshToken" in sendResult && sendResult.rotatedRefreshToken) {
        try {
          const encrypted = await encryptRefreshToken(encryptionKey, sendResult.rotatedRefreshToken);
          await admin.from("mailbox_connections").update({
            refresh_token_ciphertext: encrypted.ciphertext,
            refresh_token_iv: encrypted.iv,
          }).eq("id", mailbox.id);
        } catch { /* best effort */ }
      }
      if (sendResult.outcome === "sent") {
        const { data: sentRow, error: sentUpdateError } = await admin
          .from("outbound_messages")
          .update({ status: "sent", sent_at: new Date().toISOString(), provider_message_id: sendResult.providerMessageId })
          .eq("id", messageId)
          .select(MESSAGE_SELECT_COLUMNS)
          .single();
        if (sentUpdateError) {
          return jsonResponse({ ok: false, error: "provider_ambiguous", retryable: true }, 200);
        }
        return jsonResponse({ ok: true, message: sentRow });
      }
      if (sendResult.outcome === "ambiguous") {
        return jsonResponse({ ok: false, error: "provider_ambiguous", retryable: true }, 200);
      }
      if (sendResult.code === "token_revoked") {
        // Definitive: the grant is gone at the provider. Clear the
        // stored address + token now (never on network/ambiguous).
        await markConnectionRevoked(admin, mailbox.id);
      } else if (sendResult.tokenInvalid) {
        await markConnectionError(admin, mailbox.id, sendResult.code);
      }
      const label = mailbox.provider === "microsoft" ? "Microsoft" : "Gmail";
      const { data: failedRow, error: failedUpdateError } = await admin
        .from("outbound_messages")
        .update({
          status: "failed",
          failed_at: new Date().toISOString(),
          error_code: sendResult.code.slice(0, 100),
          error_message: `${label} responded with status ${sendResult.httpStatus} (${sendResult.code}).`,
        })
        .eq("id", messageId)
        .select(MESSAGE_SELECT_COLUMNS)
        .single();
      if (failedUpdateError) return jsonResponse({ error: "message_update_failed" }, 500);
      return jsonResponse({ ok: true, message: failedRow });
    }

    // Resend fallback (only when no mailbox route is active and Resend + sender profile are ready).
    if (!resendEnvReady) {
      return jsonResponse({ error: "provider_not_configured" }, 503);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
    const fromHeader = `${senderDisplayName} via RealtorCRM <${senderAddress}>`;

    let outcome: "sent" | "failed" | "ambiguous" = "ambiguous";
    let providerMessageId: string | null = null;
    let failureCode = "provider_error";
    let failureMessage = "The email provider returned an error.";
    try {
      const resendResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Authorization": `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          from: fromHeader,
          to: [recipientEmail],
          reply_to: [replyToEmail],
          subject,
          text: bodyText,
        }),
      });
      if (resendResponse.ok) {
        const parsed = await resendResponse.json().catch(() => null);
        const candidateId = parsed && typeof parsed === "object" ? (parsed as { id?: unknown }).id : undefined;
        if (isValidProviderMessageId(candidateId)) {
          outcome = "sent";
          providerMessageId = candidateId;
        } else {
          outcome = "ambiguous";
        }
      } else {
        const parsedError = await resendResponse.json().catch(() => null);
        if (parsedError && typeof parsedError === "object") {
          outcome = "failed";
          failureCode = resendResponse.status === 429 ? "provider_rate_limited" : "provider_error";
          failureMessage = `Provider responded with status ${resendResponse.status}.`;
        } else {
          outcome = "ambiguous";
        }
      }
    } catch (error) {
      outcome = "ambiguous";
      if (error instanceof Error && error.name === "AbortError") {
        failureCode = "provider_timeout";
      }
    } finally {
      clearTimeout(timeout);
    }

    if (outcome === "ambiguous") {
      return jsonResponse({ ok: false, error: "provider_ambiguous", retryable: true }, 200);
    }

    if (outcome === "failed") {
      const { data: updated, error: updateError } = await admin
        .from("outbound_messages")
        .update({ status: "failed", failed_at: new Date().toISOString(), error_code: failureCode, error_message: failureMessage })
        .eq("id", messageId)
        .select(MESSAGE_SELECT_COLUMNS)
        .single();
      if (updateError) return jsonResponse({ error: "message_update_failed" }, 500);
      return jsonResponse({ ok: true, message: updated });
    }

    const { data: sentRow, error: sentUpdateError } = await admin
      .from("outbound_messages")
      .update({ status: "sent", sent_at: new Date().toISOString(), provider_message_id: providerMessageId })
      .eq("id", messageId)
      .select(MESSAGE_SELECT_COLUMNS)
      .single();
    if (sentUpdateError) {
      return jsonResponse({ ok: false, error: "provider_ambiguous", retryable: true }, 200);
    }
    return jsonResponse({ ok: true, message: sentRow });
  } catch {
    return jsonResponse({ error: "internal_error" }, 500);
  }
});
