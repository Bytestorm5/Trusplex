const { Card, Badge, TierBadge, CapabilityChip, StatusDot, Button } = window.TrusplexDesignSystem_143d69;
function OverviewScreen({ setView }) {
  const d = window.TPX_DATA;
  const issues = d.capabilities.filter((c) => c.status === "warn" || c.status === "danger");
  return (
    <div className="tpx-main">
      <header className="tpx-main-head">
        <div><h1 className="tpx-h1">Overview</h1><p className="tpx-sub">9 capabilities · 5 providers · 1 audit trail</p></div>
        <Button variant="secondary" size="sm">Re-read all state</Button>
      </header>
      {issues.length ? (
        <div className="tpx-banner">
          <StatusDot status="danger" />
          <span><b>{issues.length} capabilities need attention.</b> email_sending: DKIM record never propagated after the registrar move.</span>
          <Button size="sm" onClick={() => setView("agent")}>Ask the agent</Button>
        </div>
      ) : null}
      <div className="tpx-grid">
        {d.capabilities.map((c) => (
          <button key={c.id} className="tpx-cap-card" onClick={() => setView(c.id === "dns" ? "dns" : "dns")}>
            <div className="tpx-cap-card-top"><span className="mono">{c.id}</span><TierBadge tier={c.tier} compact /></div>
            <div className="tpx-cap-card-mid"><StatusDot status={c.status} label={c.detail} /></div>
            <div className="tpx-cap-card-bot">{c.provider}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
window.TPXOverviewScreen = OverviewScreen;
