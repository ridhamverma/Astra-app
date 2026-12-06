"use client";

import { useSyncExternalStore } from "react";

const sendKey = "astra:send-on-enter:v1:";
const preferenceChanged = "astra:chat-preferences-changed";

function subscribe(callback: () => void) {
  window.addEventListener(preferenceChanged, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(preferenceChanged, callback);
    window.removeEventListener("storage", callback);
  };
}

export function useSendOnEnter(userId: string) {
  return useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(sendKey + userId) !== "false"; }
    catch { return true; }
  }, () => true);
}

export function setSendOnEnter(userId: string, enabled: boolean) {
  localStorage.setItem(sendKey + userId, String(enabled));
  window.dispatchEvent(new Event(preferenceChanged));
}
