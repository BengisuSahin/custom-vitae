import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { api } from "../api/client";

/** Top bar shared by every screen. */
export default function Layout({ children }: { children: ReactNode }) {
  const [initial, setInitial] = useState("");
  useEffect(() => {
    api.getMaster().then((m) => setInitial(m.cv.header.fullName.trim().charAt(0).toUpperCase())).catch(() => {});
  }, []);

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
          <Link to="/master" className="avatar" aria-label="Your master CV">{initial || "?"}</Link>
        </div>
      </header>
      <main className="page">{children}</main>
    </div>
  );
}
