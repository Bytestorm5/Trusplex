const { Card, Badge, Tag } = window.TrusplexDesignSystem_143d69;
function AuditScreen() {
  const d = window.TPX_DATA;
  return (
    <div className="tpx-main">
      <header className="tpx-main-head">
        <div><h1 className="tpx-h1">Audit log</h1><p className="tpx-sub">Every write, human or agent — actor, provider, diff</p></div>
        <div style={{ display: "flex", gap: 8 }}><Tag mono onRemove={() => {}}>project:acme-web</Tag><Tag mono onRemove={() => {}}>action:write</Tag></div>
      </header>
      <Card flush>
        <table className="tpx-table">
          <thead><tr><th>actor</th><th>action</th><th>target</th><th>note</th><th>when</th></tr></thead>
          <tbody>
            {d.audit.map((a, i) => (
              <tr key={i}>
                <td>{a.actor === "agent" ? <Badge tone="accent">agent</Badge> : <Badge>you</Badge>}</td>
                <td className="mono dim">{a.action}</td>
                <td className="mono">{a.target}</td>
                <td className="dim">{a.note}</td>
                <td className="mono dim">{a.time}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
window.TPXAuditScreen = AuditScreen;
