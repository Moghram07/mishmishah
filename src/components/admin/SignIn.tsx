"use client";

import { useState } from "react";
import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { Note, buttonClass, useAdminWords } from "./AdminFrame";
import { call, wasCancelled } from "./api";

/** Face ID sign-in: the phone finds its own passkey, so no name is typed and no list is sent. */
export function SignIn({ noStore }: { noStore: boolean }) {
  const w = useAdminWords();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [noKey, setNoKey] = useState(false);

  const go = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const opts = await call<PublicKeyCredentialRequestOptionsJSON & { setup?: boolean }>("/api/admin/auth/sign-in/options");
      if (opts.status === 409 && opts.data.setup) {
        setNoKey(true);
        return;
      }
      if (!opts.ok) throw new Error(opts.data.error);
      const response = await startAuthentication({ optionsJSON: opts.data });
      const done = await call("/api/admin/auth/sign-in/verify", "POST", { response });
      if (!done.ok) throw new Error(done.data.error);
      window.location.assign("/admin");
    } catch (e) {
      setMsg(wasCancelled(e) ? { kind: "info", text: w.cancelled } : { kind: "error", text: w.signInFailed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h1 className="text-[22px] font-bold text-foreground">{w.signInTitle}</h1>
      <p className="mt-2 text-[14px] leading-6 text-muted-foreground">{w.signInLead}</p>
      {noStore && <Note kind="error">{w.noStore}</Note>}
      <button type="button" className={`${buttonClass} mt-5`} onClick={go} disabled={busy || noStore} data-admin-signin>
        {busy ? w.loading : w.signInButton}
      </button>
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}
      {noKey && (
        <Note>
          {w.noPasskeyHere}{" "}
          <a href="/admin/setup" className="font-semibold text-apricot-700 underline underline-offset-4 dark:text-apricot-300">
            {w.setupLink}
          </a>
        </Note>
      )}
      <p className="mt-6 text-center text-[13px] text-muted-foreground">
        <a href="/admin/setup" className="underline underline-offset-4">
          {w.setupLink}
        </a>
      </p>
    </section>
  );
}
