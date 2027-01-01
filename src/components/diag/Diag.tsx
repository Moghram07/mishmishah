"use client";

import { useEffect, useState, type ComponentType } from "react";
import { DIAG_KEY, diagOn } from "@/lib/diag/flag";

/*
  The diagnostic mode's switch in the page — see `lib/diag/flag.ts`. With the
  mode off (always, unless `?diag=1` turned it on in this browser) it draws
  nothing and fetches nothing; on, it fetches the panel, which starts
  measuring.
*/
export function Diag() {
  const [Panel, setPanel] = useState<ComponentType | null>(null);
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(DIAG_KEY);
    } catch {
      /* storage closed: only the address can turn it on */
    }
    if (!diagOn(location.search, stored)) return;
    let live = true;
    void import("./DiagPanel").then((m) => {
      if (live) setPanel(() => m.default);
    });
    return () => {
      live = false;
    };
  }, []);
  return Panel ? <Panel /> : null;
}
