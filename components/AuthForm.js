"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AuthForm({ setup = false }) {
  const router = useRouter();
  const [form, setForm] = useState({ username: "", fullName: "", email: "", identity: "", password: "", passwordConfirmation: "" });
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    if (setup && form.password !== form.passwordConfirmation) {
      setMessage("A két jelszó nem egyezik. Ellenőrizd őket, majd próbáld újra.");
      return;
    }
    setSaving(true);
    setMessage("");
    const response = await fetch(setup ? "/api/auth/setup" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const result = await response.json();
    setSaving(false);
    if (!response.ok) {
      setMessage(result.message || "A művelet sikertelen.");
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <p className="page-kicker">ESZKÖZNYILVÁNTARTÓ</p>
        <h1>{setup ? "Első adminisztrátor beállítása" : "Belépés"}</h1>
        <p>{setup ? "Hozd létre az első rendszergazdai fiókot. Ezt később az IT-adminisztrátor kezelheti." : "Add meg a felhasználónevedet vagy e-mail-címedet és jelszavadat."}</p>
        <form className="auth-form" onSubmit={submit}>
          {setup && <>
            <label>Teljes név<input name="fullName" value={form.fullName} onChange={updateField} autoComplete="name" /></label>
            <label>Felhasználónév<input name="username" value={form.username} onChange={updateField} autoComplete="username" /></label>
            <label>E-mail-cím<input type="email" name="email" value={form.email} onChange={updateField} autoComplete="email" /></label>
          </>}
          {!setup && <label>Felhasználónév vagy e-mail-cím<input name="identity" value={form.identity} onChange={updateField} autoComplete="username" /></label>}
          <label>Jelszó<input type="password" name="password" value={form.password} onChange={updateField} autoComplete={setup ? "new-password" : "current-password"} /></label>
          {setup && <label>Jelszó megerősítése<input type="password" name="passwordConfirmation" value={form.passwordConfirmation} onChange={updateField} autoComplete="new-password" /></label>}
          {message && <p className="form-message form-error-message">{message}</p>}
          <button type="submit" className="button" disabled={saving}>{saving ? "Feldolgozás…" : setup ? "Adminisztrátor létrehozása" : "Belépés"}</button>
        </form>
      </section>
    </main>
  );
}
