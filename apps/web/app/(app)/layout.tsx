import type { ReactNode } from "react";
import Link from "next/link";
import {
  Activity,
  Cable,
  FolderGit2,
  Globe,
  LayoutDashboard,
  Rocket,
  ScrollText,
  Search,
  Users,
} from "lucide-react";
import { Button, Wordmark } from "@trusplex/ui";
import { requireUser } from "@/lib/session";
import { logoutAction } from "@/lib/actions";

export const dynamic = "force-dynamic";

// Design system: Lucide, 15px, 1.5px stroke — matches the hairline borders.
const ICON = { size: 15, strokeWidth: 1.5 } as const;

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user, held } = await requireUser();

  const nav = [
    { label: "Overview", href: "/", icon: <LayoutDashboard {...ICON} /> },
    {
      label: "Domain search",
      href: "/search",
      icon: <Search {...ICON} />,
      needs: "trusplex.domains.search",
    },
    { label: "DNS", href: "/dns", icon: <Globe {...ICON} />, needs: "trusplex.dns.read" },
    {
      label: "Deployments",
      href: "/deployments",
      icon: <Rocket {...ICON} />,
      needs: "trusplex.deployments.read",
    },
    {
      label: "Projects",
      href: "/projects",
      icon: <FolderGit2 {...ICON} />,
      needs: "trusplex.projects.read",
    },
    {
      label: "Monitoring",
      href: "/monitoring",
      icon: <Activity {...ICON} />,
      needs: "trusplex.monitoring.read",
    },
  ];
  const settings = [
    {
      label: "Connections",
      href: "/settings/connections",
      icon: <Cable {...ICON} />,
      needs: "trusplex.accounts.read",
    },
    {
      label: "Access",
      href: "/settings/access",
      icon: <Users {...ICON} />,
      needs: "trusplex.users.manage",
    },
    {
      label: "Audit",
      href: "/audit",
      icon: <ScrollText {...ICON} />,
      needs: "trusplex.audit.read",
    },
  ];

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <Link href="/" style={{ textDecoration: "none" }}>
          <Wordmark size={20} />
        </Link>
        <nav className="app-nav">
          {nav
            .filter((item) => !("needs" in item) || held.has(item.needs as string))
            .map((item) => (
              <Link key={item.href} href={item.href}>
                <span className="app-nav-icon">{item.icon}</span>
                {item.label}
              </Link>
            ))}
          {settings.some((item) => held.has(item.needs)) ? (
            <div className="app-nav-label">Settings</div>
          ) : null}
          {settings
            .filter((item) => held.has(item.needs))
            .map((item) => (
              <Link key={item.href} href={item.href}>
                <span className="app-nav-icon">{item.icon}</span>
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
