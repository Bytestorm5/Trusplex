const { StatusDot } = window.TrusplexDesignSystem_143d69;
function Sidebar({ view, setView, theme, setTheme }) {
  const caps = window.TPX_DATA.capabilities;
  const [open, setOpen] = React.useState("capabilities");
  React.useEffect(() => { lucide.createIcons(); }, [open]);
  const sections = [
    { id: "capabilities", label: "capabilities", items: caps.map((c) => ({ id: c.id, label: c.id, mono: true, status: c.status })) },
    { id: "plane", label: "control plane", items: [
      { id: "portability", label: "Portability", icon: "git-compare-arrows" },
      { id: "audit", label: "Audit log", icon: "scroll-text" },
      { id: "agent", label: "Agent", icon: "bot" },
    ] },
  ];
  const Item = ({ it }) => (
    <button onClick={() => setView(it.id)} className={`tpx-nav ${view === it.id ? "on" : ""}`} style={{ paddingLeft: 30 }}>
      {it.icon ? <i data-lucide={it.icon}></i> : null}
      <span className={it.mono ? "mono" : ""}>{it.label}</span>
      {it.status === "warn" || it.status === "danger" ? <span style={{ marginLeft: "auto" }}><StatusDot status={it.status} /></span> : null}
    </button>
  );
  return (
    <aside className="tpx-sidebar">
      <div className="tpx-side-brand">trus<b>plex</b></div>
      <div className="tpx-side-project"><i data-lucide="folder-git-2"></i><span>acme-web</span><i data-lucide="chevrons-up-down" style={{ marginLeft: "auto", opacity: 0.5 }}></i></div>
      <nav className="tpx-side-nav">
        <button onClick={() => setView("overview")} className={`tpx-nav ${view === "overview" ? "on" : ""}`}><i data-lucide="layout-dashboard"></i><span>Overview</span></button>
        {sections.map((s) => (
          <div key={s.id}>
            <button className="tpx-side-head" onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
              <span className={`chev ${open === s.id ? "open" : ""}`}><i data-lucide="chevron-right"></i></span>
              {s.label}
              <span className="count">{s.items.length}</span>
            </button>
            {open === s.id ? s.items.map((it) => <Item key={it.id} it={it} />) : null}
          </div>
        ))}
      </nav>
      <button className="tpx-theme-toggle" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
        <i data-lucide={theme === "dark" ? "sun" : "moon"}></i>{theme === "dark" ? "Light theme" : "Dark theme"}
      </button>
    </aside>
  );
}
window.TPXSidebar = Sidebar;
