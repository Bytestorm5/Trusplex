const { Card, Badge, TierBadge, CapabilityChip, StatusDot, Button, IconButton, Tabs, Switch, Dialog } = window.TrusplexDesignSystem_143d69;
function DnsScreen() {
  const d = window.TPX_DATA;
  const [tab, setTab] = React.useState("records");
  const [confirm, setConfirm] = React.useState(null); // record name pending proxied toggle
  const [rows, setRows] = React.useState(d.records);
  const apply = () => {
    setRows(rows.map((r) => (r.name === confirm ? { ...r, proxied: !r.proxied } : r)));
    setConfirm(null);
  };
  const pending = rows.find((r) => r.name === confirm);
  return (
    <div className="tpx-main">
      <header className="tpx-main-head">
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}><h1 className="tpx-h1 mono">dns</h1><TierBadge tier={1} /><Badge tone="warn">Drift</Badge></div>
          <p className="tpx-sub">zone acme.dev · Cloudflare · last re-read 40s ago</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}><Button variant="secondary" size="sm">Re-read</Button><Button size="sm">Add record</Button></div>
      </header>
      <Tabs items={[{ id: "records", label: "Records", count: rows.length }, { id: "extensions", label: "Extensions", count: 1 }, { id: "audit", label: "Audit" }, { id: "settings", label: "Settings" }]} active={tab} onChange={setTab} />
      <div style={{ height: 16 }}></div>
      <Card flush>
        <table className="tpx-table">
          <thead><tr><th>type</th><th>name</th><th>value</th><th>ttl</th><th>proxied</th><th>portability</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name + r.type} className={r.status !== "ok" ? "attn" : ""}>
                <td className="mono dim">{r.type}</td>
                <td className="mono">{r.name}</td>
                <td className="mono dim" style={{ maxWidth: 210, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.value}</td>
                <td className="mono dim">{r.ttl}</td>
                <td>{r.proxied === null ? <span className="dim">—</span> : <Switch checked={r.proxied} onChange={() => setConfirm(r.name)} />}</td>
                <td><Badge tone={r.portability === "proprietary" ? "accent" : "ok"}>{r.portability}</Badge></td>
                <td style={{ textAlign: "right" }}>{r.status === "danger" ? <Badge tone="danger">not propagated</Badge> : r.status === "warn" ? <Badge tone="warn">p=none</Badge> : <IconButton size="sm" label="Copy value"><i data-lucide="copy"></i></IconButton>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Dialog open={!!confirm} title="Apply 2 linked changes" onClose={() => setConfirm(null)}
        footer={<React.Fragment><Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button><Button onClick={apply}>Apply both</Button></React.Fragment>}>
        <p style={{ marginBottom: 10 }}>Toggling <CapabilityChip id="edge_proxy" tier={2} /> is a linked write — it also rewrites this DNS record:</p>
        {pending ? (
          <pre className="tpx-diff"><span className="del">- {pending.type} {pending.name}  proxied: {String(pending.proxied)}</span>{"\n"}<span className="add">+ {pending.type} {pending.name}  proxied: {String(!pending.proxied)}</span></pre>
        ) : null}
        <p className="dim" style={{ marginTop: 10, font: "var(--text-small)" }}>Both writes are audited with actor, provider, and diff.</p>
      </Dialog>
    </div>
  );
}
window.TPXDnsScreen = DnsScreen;
