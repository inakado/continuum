"use client";

import { Activity, createContext, useContext, type ReactNode } from 'react';

export const SessionHidden = createContext(false);

// A portal escapes the page's display:none. Suspend just its content so modal
// effects release focus without stopping the page's save and unload guards.
export function SessionPortal({ children }: { children: ReactNode }) {
  const hidden = useContext(SessionHidden);
  return <Activity mode={hidden ? "hidden" : "visible"}>{children}</Activity>;
}
