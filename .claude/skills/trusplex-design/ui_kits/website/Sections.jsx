const { Button, TierBadge, Badge } = window.TrusplexDesignSystem_143d69;
function Tiers() {
  const tiers = [
    { t: 1, name: "Normalize", desc: "A real cross-vendor standard exists and will hold. Full typed common interface.", ex: "DNS · S3 · ACME · SMTP · OIDC · OCI" },
    { t: 2, name: "Wrap", desc: "Lifecycle verbs normalize; provider config stays a declared, typed extension.", ex: "deploys · edge functions · CI/CD · secrets" },
    { t: 3, name: "Passthrough", desc: "Genuinely irreducible. Provider-shaped UI, no abstraction pretense.", ex: "Durable Objects · WAF rule bodies" },
    { t: 4, name: "Capture", desc: "Own the implementation, emit an open standard anyone can swap against.", ex: "uptime → OTLP · flags → OpenFeature" },
  ];
  return (
    <section className="mkt-section" id="tiers">
      <div className="mkt-rule"><i className="a"></i><i className="b"></i><i className="c"></i></div>
      <div className="mkt-kicker">four honest tiers</div>
      <h2>Capabilities, not vendors.</h2>
      <p className="mkt-lede">Fifteen years of abstraction libraries died in the lowest-common-denominator trap. Trusplex admits up front which capabilities normalize — and which never will.</p>
      <div className="mkt-tier-grid">
        {tiers.map((x) => (
          <div key={x.t} className="mkt-tier-card">
            <TierBadge tier={x.t} />
            <p>{x.desc}</p>
            <code>{x.ex}</code>
          </div>
        ))}
      </div>
    </section>
  );
}
function Feel() {
  const rows = [
    { k: "Launching", body: "Domain, zone, cert, bucket, env vars, uptime check, SPF/DKIM/DMARC — one screen, one audit trail, and a validator that knows p=none isn't finished.", was: "six dashboards, one hour" },
    { k: "Debugging at 2am", body: "The agent queries typed cross-provider state, finds the DKIM record that never propagated, proposes a diff, discloses the linked write, and waits for your approval.", was: "forty minutes of copy-paste" },
    { k: "Quoting a migration", body: "Query the portability ledger: fourteen resources on proprietary extensions, three hard blockers. A scoped, defensible proposal in an afternoon.", was: "a guess and a prayer" },
  ];
  return (
    <section className="mkt-section" id="feel">
      <div className="mkt-rule"><i className="a"></i><i className="b"></i><i className="c"></i></div>
      <div className="mkt-kicker">what it feels like</div>
      <h2>The round-trip costs one message.</h2>
      <div className="mkt-feel-grid">
        {rows.map((r) => (
          <div key={r.k} className="mkt-feel-card">
            <h3>{r.k}</h3>
            <p>{r.body}</p>
            <div className="was">was: {r.was}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
function Pricing() {
  const plans = [
    { name: "Self-host", price: "$0", desc: "Full single-operator capability. Source-available — the anti-lock-in promise, kept.", cta: "Read the source", v: "secondary" },
    { name: "Solo Cloud", price: "$15", per: "/mo", desc: "Hosted, one operator, generous providers and projects, agent credits included.", cta: "Start free", v: "primary" },
    { name: "Team / Agency", price: "$32", per: "/seat/mo", desc: "Unlimited providers, more clients, SSO, RBAC, a larger agent pool.", cta: "Start a team", v: "secondary" },
  ];
  return (
    <section className="mkt-section" id="pricing">
      <div className="mkt-rule"><i className="a"></i><i className="b"></i><i className="c"></i></div>
      <div className="mkt-kicker">pricing</div>
      <h2>Charge for the operator and the agent.<br />Never for breadth.</h2>
      <div className="mkt-price-grid">
        {plans.map((p) => (
          <div key={p.name} className={`mkt-price-card ${p.v === "primary" ? "hot" : ""}`}>
            <div className="name">{p.name}</div>
            <div className="price">{p.price}<span>{p.per || ""}</span></div>
            <p>{p.desc}</p>
            <Button variant={p.v === "primary" ? "primary" : "secondary"} style={{ width: "100%" }}>{p.cta}</Button>
          </div>
        ))}
      </div>
      <p className="mkt-fine">Agent credits are prepaid and metered on write-actions, with hard guardrails. Reads stay free — the whole point is the complete view.</p>
    </section>
  );
}
function Footer() {
  return (
    <footer className="mkt-footer">
      <div className="mkt-brand">trus<b>plex</b></div>
      <div className="mkt-footer-links"><a href="#">Capability map</a><a href="#">Docs</a><a href="#">Source</a><a href="#">Portability ledger</a></div>
      <code className="dim">$ trus dns diff --zone acme.dev</code>
    </footer>
  );
}
Object.assign(window, { MktTiers: Tiers, MktFeel: Feel, MktPricing: Pricing, MktFooter: Footer });
