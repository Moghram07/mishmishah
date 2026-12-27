"use client";

import { useEffect, useState } from "react";
import { startRegistration, type PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { Note, buttonClass, inputClass, useAdminWords } from "./AdminFrame";
import { call, guessDevice, wasCancelled, when } from "./api";

interface Row {
  id: string;
  name: string;
  rpID: string;
  createdAt: string;
  lastUsedAt: string | null;
  current: boolean;
}

/** The passkeys (two for each address): add this device's while this address has room, remove one but never the last. */
export function PasskeyList({ initial, max }: { initial: Row[]; max: number }) {
  const w = useAdminWords();
  const { locale } = useI18n();
  const [rows, setRows] = useState(initial);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info" | "ok"; text: string } | null>(null);
  const [here, setHere] = useState<string | null>(null);
  useEffect(() => {
    setName((n) => n || guessDevice());
    setHere(window.location.hostname === "www.mishmishah.com" ? "mishmishah.com" : window.location.hostname);
  }, []);
  const room = here !== null && rows.filter((r) => r.rpID === here).length < max;

  const reload = async () => {
    const r = await call<{ passkeys: Row[] }>("/api/admin/passkeys", "GET");
    if (r.ok) setRows(r.data.passkeys.map((p) => ({ ...p, lastUsedAt: p.lastUsedAt ?? null })));
  };

  const add = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const opts = await call<PublicKeyCredentialCreationOptionsJSON>("/api/admin/auth/register/options", "POST", {});
      if (opts.status === 409) return setMsg({ kind: "error", text: w.full });
      if (!opts.ok) throw new Error(opts.data.error);
      const response = await startRegistration({ optionsJSON: opts.data });
      const done = await call("/api/admin/auth/register/verify", "POST", { name, response });
      if (!done.ok) throw new Error(done.data.error);
      await reload();
    } catch (err) {
      if (err instanceof Error && err.name === "InvalidStateError") setMsg({ kind: "info", text: w.deviceHasOne });
      else setMsg(wasCancelled(err) ? { kind: "info", text: w.cancelled } : { kind: "error", text: w.error });
    } finally {
      setBusy(false);
    }
  };

  const removeKey = async (row: Row) => {
    if (!window.confirm(w.confirmRemove)) return;
    const r = await call(`/api/admin/passkeys?id=${encodeURIComponent(row.id)}`, "DELETE");
    if (r.status === 409) return setMsg({ kind: "error", text: w.lastStays });
    if (!r.ok) return setMsg({ kind: "error", text: w.error });
    if (row.current) return window.location.assign("/admin/sign-in");
    await reload();
  };

  return (
    <section>
      <h1 className="text-[22px] font-bold text-foreground">{w.passkeys}</h1>
      <p className="mt-2 text-[14px] leading-6 text-muted-foreground">{w.passkeysLead}</p>
      <ul className="mt-4 space-y-3">
        {rows.map((p) => (
          <li key={p.id} className="rounded-2xl border border-border bg-card p-4" data-passkey>
            <div className="flex items-center justify-between gap-3">
              <p className="text-[16px] font-bold text-foreground">
                {p.name}
                {p.current && <span className="ms-2 rounded-full bg-apricot-100 px-2 py-0.5 text-[12px] font-semibold text-apricot-800 dark:bg-apricot-900/60 dark:text-apricot-200">{w.current}</span>}
              </p>
              <button
                type="button"
                onClick={() => removeKey(p)}
                disabled={rows.length <= 1}
                className="btn-focus rounded-full border border-border px-3 py-1.5 text-[13px] font-semibold text-muted-foreground hover:border-red-400 hover:text-red-700 disabled:opacity-40"
              >
                {w.remove}
              </button>
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
              <dt className="text-muted-foreground">{w.worksOn}</dt>
              <dd className="text-foreground"><bdi>{p.rpID}</bdi></dd>
              <dt className="text-muted-foreground">{w.created}</dt>
              <dd className="text-foreground">{when(p.createdAt, locale)}</dd>
              <dt className="text-muted-foreground">{w.lastUsed}</dt>
              <dd className="text-foreground">{when(p.lastUsedAt, locale)}</dd>
            </dl>
          </li>
        ))}
      </ul>
      {room ? (
        <div className="mt-5 space-y-3">
          <label className="block text-[14px] font-semibold text-foreground">
            {w.deviceName}
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Laptop" />
          </label>
          <button type="button" className={buttonClass} onClick={add} disabled={busy || !name.trim()}>
            {busy ? w.loading : w.addPasskey}
          </button>
        </div>
      ) : here !== null ? (
        <Note>{w.full}</Note>
      ) : null}
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}
    </section>
  );
}
