"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function AppShell({ children }) {
  const path = usePathname();
  const [user, setUser] = useState(null);
  const publicPage = path === "/login" || path === "/setup";
  useEffect(() => {
    if (publicPage) return;
    let active = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then(response => response.json())
      .then(data => {
        if (!active) return;
        if (!data.user) window.location.replace("/login");
        else setUser(data.user);
      });
    return () => { active = false; };
  }, [path, publicPage]);

  if (publicPage) return children;
  if (!user) return <p>Betöltés…</p>;
  return <div className="shell">
    <nav className="navigation">
      <strong>Eszköznyilvántartó</strong>
      <Link href="/devices/list?type=phone">Telefonok</Link>
      <Link href="/devices/list?type=laptop">Laptopok</Link>
      {user.role === "admin" && <Link href="/devices/import">Excel-import</Link>}
      <button className="secondary-button" onClick={() => window.history.back()}>Vissza</button>
      <button className="secondary-button" onClick={async () => {
        const response = await fetch("/api/auth/logout", { method: "POST" });
        if (response.ok) window.location.replace("/login");
      }}>Kilépés</button>
    </nav>
    <div style={{ minWidth: 0 }}>{children}</div>
  </div>;
}
