const { Card, Badge, Button, StatusDot, CapabilityChip } = window.TrusplexDesignSystem_143d69;
function AgentScreen() {
  const [approved, setApproved] = React.useState(false);
  return (
    <div className="tpx-main">
      <header className="tpx-main-head">
        <div><h1 className="tpx-h1">Agent</h1><p className="tpx-sub">One normalized surface · 14 capabilities · 2 tools exposed</p></div>
        <StatusDot status="ok" label="Connected · session #142" pulse />
      </header>
      <div className="tpx-agent-log">
        <div className="tpx-agent-msg you"><div className="who">you</div><p>Email is silently failing but the deploy went green. What's wrong?</p></div>
        <div className="tpx-agent-msg"><div className="who">agent</div>
          <p>Read <CapabilityChip id="email_sending" tier={1} /> and <CapabilityChip id="dns" tier={1} /> — the DKIM record <code>resend._domainkey</code> was never propagated after last week's registrar move. Bounce rate rose to 34% the same day.</p>
          <div className="tpx-agent-proposal">
            <div className="k">proposed write · awaiting approval</div>
            <pre className="tpx-diff"><span className="add">+ TXT resend._domainkey.acme.dev  p=MIGfMA0GCSqGSIb3…</span></pre>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {approved ? <Badge tone="ok">Applied · audited</Badge> : <React.Fragment><Button size="sm" onClick={() => setApproved(true)}>Approve &amp; apply</Button><Button size="sm" variant="secondary">Edit</Button></React.Fragment>}
              <span className="dim" style={{ font: "var(--text-small)" }}>No linked writes · scope ok</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
window.TPXAgentScreen = AgentScreen;
