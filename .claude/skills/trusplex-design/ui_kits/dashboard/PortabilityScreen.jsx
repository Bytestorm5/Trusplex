const { Card, Badge, Button, CapabilityChip } = window.TrusplexDesignSystem_143d69;
function PortabilityScreen() {
  const d = window.TPX_DATA;
  return (
    <div className="tpx-main">
      <header className="tpx-main-head">
        <div><h1 className="tpx-h1">Portability ledger</h1><p className="tpx-sub">Lock-in as a number, not a feeling</p></div>
        <Button size="sm">Generate migration report</Button>
      </header>
      <div className="tpx-stats">
        <div className="tpx-stat"><div className="k">extension portability ratio</div><div className="v">91<span className="dim">%</span></div><div className="s dim">standard + common / all extension uses</div></div>
        <div className="tpx-stat"><div className="k">proprietary uses</div><div className="v">3</div><div className="s dim">across 2 extensions</div></div>
        <div className="tpx-stat"><div className="k">hard blockers → Route53</div><div className="v" style={{ color: "var(--warn)" }}>2</div><div className="s dim">no equivalent on target</div></div>
      </div>
      <Card title="Extension usage" flush>
        <table className="tpx-table">
          <thead><tr><th>extension</th><th>capability</th><th>portability</th><th>resources</th><th>blocks migration</th></tr></thead>
          <tbody>
            {d.extensions.map((e) => (
              <tr key={e.ext}>
                <td className="mono">{e.ext}</td>
                <td><CapabilityChip id={e.capability} /></td>
                <td><Badge tone={e.portability === "proprietary" ? "accent" : e.portability === "common" ? "info" : "ok"}>{e.portability}</Badge></td>
                <td className="mono dim">{e.used}</td>
                <td>{e.blocker ? <Badge tone="warn">yes</Badge> : <span className="dim">no</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
window.TPXPortabilityScreen = PortabilityScreen;
