"use client";

import { useEffect, useState } from "react";
import { startRegistration, type PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { Note, buttonClass, inputClass, useAdminWords } from "./AdminFrame";
import { call, guessDevice, wasCancelled } from "./api";

/**
 * A passkey made with the setup code: the first two (the iPhone's and the
 * laptop's) need no phone and laptop together. Signed in with one, the
 * passkeys page adds the other instead.
 */
export function Setup({ codeSet, noStore }: { codeSet: boolean; noStore: boolean }) {
  const w = useAdminWords();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [host, setHost] = useState("");
  useEffect(() => {
    setName((n) => n || guessDevice());
    setHost(window.location.hostname.replace(/^www\./, ""));
  }, []);

  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const opts = await call<PublicKeyCredentialCreationOptionsJSON>("/api/admin/auth/register/options", "POST", { setupCode: code });
      if (opts.status === 401) return setMsg({ kind: "error", text: w.wrongCode });
      if (opts.status === 409) return setMsg({ kind: "error", text: w.twoAlready });
      if (!opts.ok) throw new Error(opts.data.error);
      const response = await startRegistration({ optionsJSON: opts.data });
      const done = await call("/api/admin/auth/register/verify", "POST", { setupCode: code, name, response });
      if (!done.ok) throw new Error(done.data.error);
      window.location.assign("/admin");
    } catch (err) {
      if (err instanceof Error && err.name === "InvalidStateError") setMsg({ kind: "info", text: w.deviceHasOne });
      else setMsg(wasCancelled(err) ? { kind: "info", text: w.cancelled } : { kind: "error", text: w.error });
    } finally {
      setBusy(false);
    }
  };

  const closed = !codeSet || noStore;
  return (
    <section>
      <h1 className="text-[22px] font-bold text-foreground">{w.setupTitle}</h1>
      <p className="mt-2 text-[14px] leading-6 text-muted-foreground">{w.setupLead}</p>
      {noStore && <Note kind="error">{w.noStore}</Note>}
      {!codeSet && <Note kind="error">{w.setupClosed}</Note>}
      <form onSubmit={go} className="mt-5 space-y-4">
        <label className="block text-[14px] font-semibold text-foreground">
          {w.setupCode}
          <input
            className={inputClass}
            type="password"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            disabled={closed}
            required
            minLength={16}
            dir="ltr"
          />
        </label>
        <label className="block text-[14px] font-semibold text-foreground">
          {w.deviceName}
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} disabled={closed} required placeholder="iPhone" />
        </label>
        {host && (
          <p className="text-[13px] leading-5 text-muted-foreground">
            {w.thisAddressOnly} <bdi className="font-semibold text-foreground">{host}</bdi>
          </p>
        )}
        <button type="submit" className={buttonClass} disabled={busy || closed}>
          {busy ? w.loading : w.setupButton}
        </button>
      </form>
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}
      <p className="mt-6 text-center text-[13px] text-muted-foreground">
        <a href="/admin/sign-in" className="underline underline-offset-4">
          {w.signInTitle}
        </a>
      </p>
    </section>
  );
}
