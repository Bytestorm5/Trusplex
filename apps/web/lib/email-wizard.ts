/**
 * One parser for the email wizard's form vocabulary, shared by the page
 * (GET preview) and the server action (POST apply) so the plan the
 * operator saw and the plan that executes are built from the same fields.
 * Validation lives in the engine — this only shapes strings into input.
 */

import type { EmailSetupInput, SpfSender } from "@trusplex/engine";

export const SPF_PRESETS = [
  {
    key: "spf_google",
    label: "Google Workspace",
    mechanism: "include" as const,
    value: "_spf.google.com",
  },
  {
    key: "spf_m365",
    label: "Microsoft 365",
    mechanism: "include" as const,
    value: "spf.protection.outlook.com",
  },
] as const;

export const EMAIL_WIZARD_FIELDS = [
  "spf",
  "spf_google",
  "spf_m365",
  "spf_custom",
  "spf_all",
  "dkim_selector",
  "dkim_value",
  "dkim_selector2",
  "dkim_value2",
  "dmarc",
  "dmarc_policy",
  "dmarc_rua",
  "dmarc_pct",
] as const;

const SPF_MECHANISMS = new Set(["include", "a", "mx", "ip4", "ip6"]);

/** `include:mailgun.org ip4:203.0.113.9 mx` → SpfSender[]. */
function parseCustomSenders(raw: string): SpfSender[] {
  return raw
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const colon = token.indexOf(":");
      const mechanism = colon === -1 ? token : token.slice(0, colon);
      const value = colon === -1 ? "" : token.slice(colon + 1);
      // Unknown mechanisms pass through for the engine to reject with a
      // ValidationError naming the token — the page shows that message.
      return {
        mechanism: (SPF_MECHANISMS.has(mechanism)
          ? mechanism
          : token) as SpfSender["mechanism"],
        ...(value !== "" ? { value } : {}),
      };
    });
}

export function emailWizardInputFrom(
  zoneUrn: string,
  get: (key: string) => string,
): EmailSetupInput {
  const input: EmailSetupInput = { zone: zoneUrn as never };

  if (get("spf") === "on") {
    const senders: SpfSender[] = [];
    for (const preset of SPF_PRESETS) {
      if (get(preset.key) === "on") {
        senders.push({ mechanism: preset.mechanism, value: preset.value });
      }
    }
    senders.push(...parseCustomSenders(get("spf_custom")));
    const all = get("spf_all");
    input.spf = {
      senders,
      all: all === "fail" || all === "neutral" ? all : "softfail",
    };
  }

  const dkim: Array<{ selector: string; value: string }> = [];
  for (const suffix of ["", "2"]) {
    const selector = get(`dkim_selector${suffix}`);
    const value = get(`dkim_value${suffix}`);
    if (selector !== "" || value !== "") dkim.push({ selector, value });
  }
  if (dkim.length > 0) input.dkim = dkim;

  if (get("dmarc") === "on") {
    const policy = get("dmarc_policy");
    const rua = get("dmarc_rua");
    const pct = get("dmarc_pct");
    input.dmarc = {
      policy: policy === "quarantine" || policy === "reject" ? policy : "none",
      ...(rua !== "" ? { rua } : {}),
      ...(pct !== "" ? { pct: Number(pct) } : {}),
    };
  }

  return input;
}
