import type { ReactNode } from "react";
import Link from "next/link";
import { Button, Wordmark } from "@trusplex/ui";
import { requireUser } from "@/lib/session";
import { logoutAction } from "@/lib/actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user, held } = await requireUser();

  const nav: Array<{ label: string; href: string; needs?: string }> = [
    { label: "Overview", href: "/" },
    { label: "Domain search", href: "/search", needs: "trusplex.domains.search" },
    { label: "DNS", href: "/dns", needs: "trusplex.dns.read" },
    { label: "Audit", href: "/audit", needs: "trusplex.audit.read" },
  ];
  const settings: Array<{ label: string; href: string; needs: string }> = [
    { label: "Connections", href: "/settings/connections", needs: "trusplex.accounts.read" },
    { label: "Access", href: "/settings/access", needs: "trusplex.users.manage" },
  ];

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <Link href="/" style={{ textDecoration: "none" }}>
          <Wordmark size={20} />
        </Link>
        <nav className="app-nav">
          {nav
            .filter((item) => !item.needs || held.has(item.needs))
            .map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
              </Link>
            ))}
          <div className="app-nav-label">Settings</div>
          {settings
            .filter((item) => held.has(item.needs))
            .map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
              </Link>
            ))}
        </nav>
        <div className="app-sidebar-footer">
          <span className="mono dim">{user.username}</span>
          <form action={logoutAction}>
            <Button variant="ghost" size="sm" type="submit">
              Sign out
            </Button>
          </form>
        </div>
      </aside>
      <main className="app-main">{children}</main>
    </div>
  );
}
