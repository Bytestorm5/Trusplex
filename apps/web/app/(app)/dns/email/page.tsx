import Link from "next/link";
import { Badge, Button, Card } from "@trusplex/ui";
import type { EmailSetupPlan } from "@trusplex/engine";
import { engine } from "@/lib/engine";
import { requireUser } from "@/lib/session";
import { errorMessage } from "@/lib/format";
import { emailWizardApplyAction } from "@/lib/actions";
import {
  EMAIL_WIZARD_FIELDS,
  SPF_PRESETS,
  emailWizardInputFrom,
} from "@/lib/email-wizard";

export const dynamic = "force-dynamic";

const ACTION_TONE = { create: "ok", update: "warn", noop: "neutral" } as const;

/**
 * The email wizard: SPF, DKIM, and DMARC for one zone. Two phases, both
 * server-rendered — configure (a GET form, so the plan survives reloads
 * and back buttons) and preview (the engine's plan, record for record,
 * with current versus proposed). Apply recomputes the plan server-side
 * and writes through the standard DNS edit path.
 */
export default async function EmailWizardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { auth, held } = await requireUser();
  const params = await searchParams;
  const eng = await engine();
  const project = eng.defaultProject();
  const canWrite = held.has("trusplex.dns.write");

  const zones = await eng.dns.listZones(auth, project.id);
  const zoneUrn = params.zone ?? "";
  const zone = zones.find((entry) => entry.zone.urn === zoneUrn);

  const get = (key: string): string => (params[key] ?? "").trim();
  const wantsPlan = params.plan === "1" || params.done !== undefined;
  let plan: EmailSetupPlan | null = null;
  let planError: string | null = null;
  if (zone && wantsPlan && !params.error) {
    try {
      plan = await eng.wizards.planEmailSetup(
        auth,
        project.id,
        emailWizardInputFrom(zone.zone.urn, get),
      );
    } catch (error) {
      planError = errorMessage(error);
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Email setup.</h1>
          <p>
            SPF, DKIM, and DMARC as they should be — declare who may send,
            publish the signing key, and tell receivers what to do when
            neither checks out. Nothing is written until you apply the plan.
          </p>
        </div>
        {zone ? (
          <Link
            href={`/dns/records?zone=${encodeURIComponent(zone.zone.urn)}`}
            className="mono"
          >
            {zone.zone.core.name} records →
          </Link>
        ) : null}
      </div>

      {params.error ? (
        <div className="banner banner--error">{params.error}</div>
      ) : null}
      {params.done !== undefined ? (
        <div className="banner banner--ok">
          Applied — {params.done} record{params.done === "1" ? "" : "s"}{" "}
          written, propagation tracking on each. Watch them land under{" "}
          <Link href={`/dns/records?zone=${encodeURIComponent(zoneUrn)}`}>
            {zone?.zone.core.name ?? "the zone"}
          </Link>
          .
        </div>
      ) : null}

      <div className="stack">
        {!zone ? (
          <Card title="Pick a zone." flush>
            <table className="tpx-table">
              <thead>
                <tr>
                  <th>Zone</th>
                  <th>Connection</th>
                </tr>
              </thead>
              <tbody>
                {zones.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="dim">
                      No zones. Wizards need a connection serving{" "}
                      <span className="mono">dns</span> — add one under
                      Settings → Connections.
                    </td>
                  </tr>
                ) : (
                  zones.map((entry) => (
                    <tr key={entry.zone.urn}>
                      <td className="mono">
                        <Link
                          href={`/dns/email?zone=${encodeURIComponent(entry.zone.urn)}`}
                        >
                          {entry.zone.core.name}
                        </Link>
                      </td>
                      <td>{entry.account.label}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        ) : (
          <>
            <Card title="Configure.">
              <form method="get" className="stack" style={{ gap: "var(--space-4)" }}>
                <input type="hidden" name="zone" value={zone.zone.urn} />
                <input type="hidden" name="plan" value="1" />

                <fieldset className="wizard-section">
                  <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input
                      type="checkbox"
                      name="spf"
                      defaultChecked={get("spf") === "on" || !wantsPlan}
                    />
                    <span style={{ color: "var(--text-heading)" }}>SPF</span>
                    <span className="dim">— which servers may send as {zone.zone.core.name}</span>
                  </label>
                  <div className="row" style={{ marginTop: "var(--space-2)", flexWrap: "wrap" }}>
                    {SPF_PRESETS.map((preset) => (
                      <label
                        key={preset.key}
                        style={{ display: "flex", gap: 6, alignItems: "center" }}
                      >
                        <input
                          type="checkbox"
                          name={preset.key}
                          defaultChecked={get(preset.key) === "on"}
                        />
                        {preset.label}{" "}
                        <span className="mono dim">
                          {preset.mechanism}:{preset.value}
                        </span>
                      </label>
                    ))}
                  </div>
                  <label className="tpx-field" style={{ marginTop: "var(--space-2)" }}>
                    <span className="tpx-field-label">
                      Other senders — space-separated mechanisms
                    </span>
                    <input
                      className="tpx-input tpx-input--mono"
                      name="spf_custom"
                      defaultValue={get("spf_custom")}
                      placeholder="include:mailgun.org ip4:203.0.113.9"
                    />
                  </label>
                  <label className="tpx-field" style={{ marginTop: "var(--space-2)", maxWidth: 380 }}>
                    <span className="tpx-field-label">Everything else</span>
                    <select
                      name="spf_all"
                      className="tpx-select-el"
                      defaultValue={get("spf_all") || "softfail"}
                    >
                      <option value="softfail">~all — softfail (recommended while rolling out)</option>
                      <option value="fail">-all — fail (strict)</option>
                      <option value="neutral">?all — neutral (asserts nothing)</option>
                    </select>
                  </label>
                </fieldset>

                <fieldset className="wizard-section">
                  <div style={{ color: "var(--text-heading)" }}>
                    DKIM{" "}
                    <span className="dim" style={{ font: "var(--text-body)" }}>
                      — the signing key your mail provider hands you, published
                      verbatim
                    </span>
                  </div>
                  {["", "2"].map((suffix) => (
                    <div className="row" key={suffix} style={{ marginTop: "var(--space-2)" }}>
                      <label className="tpx-field" style={{ width: 180 }}>
                        <span className="tpx-field-label">Selector</span>
                        <input
                          className="tpx-input tpx-input--mono"
                          name={`dkim_selector${suffix}`}
                          defaultValue={get(`dkim_selector${suffix}`)}
                          placeholder={suffix === "" ? "google" : "second selector"}
                        />
                      </label>
                      <label className="tpx-field" style={{ flex: 1 }}>
                        <span className="tpx-field-label">Record value</span>
                        <input
                          className="tpx-input tpx-input--mono"
                          name={`dkim_value${suffix}`}
                          defaultValue={get(`dkim_value${suffix}`)}
                          placeholder="v=DKIM1; k=rsa; p=MIIBIjANBg…"
                        />
                      </label>
                    </div>
                  ))}
                </fieldset>

                <fieldset className="wizard-section">
                  <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input
                      type="checkbox"
                      name="dmarc"
                      defaultChecked={get("dmarc") === "on" || !wantsPlan}
                    />
                    <span style={{ color: "var(--text-heading)" }}>DMARC</span>
                    <span className="dim">
                      — what receivers do when SPF and DKIM both fail
                    </span>
                  </label>
                  <div className="row" style={{ marginTop: "var(--space-2)", flexWrap: "wrap" }}>
                    <label className="tpx-field" style={{ width: 260 }}>
                      <span className="tpx-field-label">Policy</span>
                      <select
                        name="dmarc_policy"
                        className="tpx-select-el"
                        defaultValue={get("dmarc_policy") || "quarantine"}
                      >
                        <option value="none">p=none — observe only</option>
                        <option value="quarantine">p=quarantine — to spam</option>
                        <option value="reject">p=reject — refuse outright</option>
                      </select>
                    </label>
                    <label className="tpx-field" style={{ width: 260 }}>
                      <span className="tpx-field-label">Aggregate reports to</span>
                      <input
                        className="tpx-input tpx-input--mono"
                        name="dmarc_rua"
                        defaultValue={get("dmarc_rua")}
                        placeholder="dmarc@example.com"
                      />
                    </label>
                    <label className="tpx-field" style={{ width: 120 }}>
                      <span className="tpx-field-label">Percent</span>
                      <input
                        className="tpx-input tpx-input--mono"
                        name="dmarc_pct"
                        defaultValue={get("dmarc_pct")}
                        placeholder="100"
                      />
                    </label>
                  </div>
                </fieldset>

                <div>
                  <Button type="submit" variant="secondary">
                    Preview plan
                  </Button>
                </div>
              </form>
            </Card>

            {planError ? (
              <div className="banner banner--error">{planError}</div>
            ) : null}

            {plan ? (
              <Card title="The plan.">
                {plan.warnings.map((warning) => (
                  <div key={warning} className="banner banner--warn">
                    {warning}
                  </div>
                ))}
                <div className="stack" style={{ gap: "var(--space-3)" }}>
                  {plan.steps.map((step) => (
                    <div key={step.key}>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <Badge tone={ACTION_TONE[step.action]}>{step.action}</Badge>
                        <span style={{ color: "var(--text-heading)" }}>{step.title}</span>
                        <span className="mono dim">TXT {step.recordName}</span>
                      </div>
                      {step.action === "noop" ? (
                        <div className="dim" style={{ font: "var(--text-small)", marginTop: 4 }}>
                          Already exactly this — nothing to write.
                        </div>
                      ) : (
                        <div className="tpx-diff" style={{ marginTop: 6 }}>
                          {step.current !== null ? (
                            <div className="tpx-diff-line tpx-diff-del">
                              - {step.current}
                            </div>
                          ) : null}
                          <div className="tpx-diff-line tpx-diff-add">
                            + {step.proposed}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {canWrite ? (
                  <form
                    action={emailWizardApplyAction}
                    style={{ marginTop: "var(--space-4)" }}
                  >
                    <input type="hidden" name="zoneUrn" value={zone.zone.urn} />
                    {EMAIL_WIZARD_FIELDS.map((field) => (
                      <input
                        key={field}
                        type="hidden"
                        name={field}
                        value={get(field)}
                      />
                    ))}
                    <Button type="submit">
                      Apply {plan.steps.filter((step) => step.action !== "noop").length}{" "}
                      record change
                      {plan.steps.filter((step) => step.action !== "noop").length === 1
                        ? ""
                        : "s"}
                    </Button>
                  </form>
                ) : (
                  <p className="dim" style={{ marginTop: "var(--space-3)" }}>
                    Applying needs <span className="mono">trusplex.dns.write</span>.
                  </p>
                )}
              </Card>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}
