# Trusplex App UI kit

The operator control plane — the product's core surface. **No shipped product exists**; these screens are designed from `uploads/trusplex-pitch.md` (§3 mechanisms, §4 "What it feels like"), not recreated from an existing UI.

Screens (all in `index.html`, click the sidebar to switch; theme toggle bottom-left):
- **Overview** — capability grid with tier badges, health dots, attention banner.
- **dns** (default) — records table with proxied toggles; toggling one opens the **linked-write Dialog** with a pre-apply diff. Capability nav items reuse this screen as a stand-in.
- **Portability** — the ledger: portability ratio stats + extension usage table.
- **Audit log** — actor (you/agent) on every write.
- **Agent** — a debug session with a proposed write awaiting approval.

Layout: 232px panel sidebar, borders-not-shadows, mono for all machine strings, 11px uppercase mono labels for table headers.
