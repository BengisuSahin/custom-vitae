import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../auth";

/** Top bar shared by every signed-in screen. */
export default function Layout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const initial = (user?.name || user?.email || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="app">
      <header className="topbar-wrap no-print">
        <div className="topbar">
          <Link to="/" className="brand">
            <span className="brand-mark" aria-hidden="true">CV<span className="brand-dot" /></span>
            <span className="brand-name">Custom Vitae</span>
          </Link>
          <nav aria-label="Main" className="nav-pill">
            <NavLink to="/" end>Applications</NavLink>
            <NavLink to="/master">Master CV</NavLink>
            <NavLink to="/job-posts">Job posts</NavLink>
          </nav>
          <div className="grow" />
          <Link to="/account" className="avatar" aria-label={`Account: ${user?.email ?? ""}`} title={user?.email}>{initial}</Link>
        </div>
      </header>
      <main className="page">{children}</main>
    </div>
  );
}
