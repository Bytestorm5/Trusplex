const { Button, CapabilityChip, Badge } = window.TrusplexDesignSystem_143d69;
function Hero() {
  return (
    <section className="mkt-hero">
      <nav className="mkt-nav">
        <div className="mkt-brand">trus<b>plex</b></div>
        <div className="mkt-nav-links"><a href="#tiers">Capabilities</a><a href="#feel">Product</a><a href="#pricing">Pricing</a><a href="#">Docs</a></div>
        <div style={{ display: "flex", gap: 8 }}><Button variant="ghost" size="sm">Sign in</Button><Button size="sm">Self-host free</Button></div>
      </nav>
      <div className="mkt-hero-body">
        <div className="mkt-kicker">provider-agnostic control plane</div>
        <h1>One contract over <em>every provider</em>.<br />One dashboard. One surface<br />the agent can actually see.</h1>
        <p className="mkt-lede">Your AI can already build the app. Trusplex is how it can see the app running — every provider behind one typed contract, 95% of ops in one dashboard, every write audited.</p>
        <div className="mkt-cta"><Button size="lg">Self-host free</Button><Button size="lg" variant="secondary">Read the capability map</Button></div>
        <div className="mkt-caps">
          <CapabilityChip id="dns" tier={1} /><CapabilityChip id="object_storage" tier={1} /><CapabilityChip id="tls" tier={1} /><CapabilityChip id="email_sending" tier={1} /><CapabilityChip id="edge_proxy" tier={2} /><CapabilityChip id="cdn_cache" tier={2} /><CapabilityChip id="uptime" tier={4} /><CapabilityChip id="feature_flags" tier={4} />
        </div>
      </div>
    </section>
  );
}
window.MktHero = Hero;
