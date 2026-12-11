// The state travels whole, stamped with a revision and the id of the page that
// made it; every page keeps the newest, so reloaded pages pick up where others are.
import { createFilterState } from "$lib/stores";

export const defaultData = () => ({ filters: createFilterState(), lang: "en" });

export const initialState = () => ({ rev: 0, by: "", data: defaultData() });

export function isNewer(a, b) {
  if (!a || typeof a.rev !== "number" || !a.data) return false;
  if (!b) return true;
  return a.rev > b.rev || (a.rev === b.rev && String(a.by) > String(b.by));
}

export const next = (state, patch, by) => ({ rev: state.rev + 1, by, data: { ...state.data, ...patch } });

export const isDefault = (data) => JSON.stringify(data) === JSON.stringify(defaultData());

/** A number or string setting from the page address. */
export function param(name, fallback) {
  if (typeof location === "undefined") return fallback;
  const v = new URLSearchParams(location.search).get(name);
  if (v === null || v === "") return fallback;
  if (typeof fallback !== "number") return v;
  return Number.isFinite(Number(v)) ? Number(v) : fallback;
}

/** Keeps the screen on where the browser allows it (https or localhost). */
export function keepAwake() {
  let lock = null;
  const request = async () => {
    try {
      if (document.visibilityState === "visible" && "wakeLock" in navigator) lock = await navigator.wakeLock.request("screen");
    } catch {}
  };
  request();
  document.addEventListener("visibilitychange", request);
  const noMenu = (e) => e.preventDefault();
  window.addEventListener("contextmenu", noMenu);
  return () => {
    document.removeEventListener("visibilitychange", request);
    window.removeEventListener("contextmenu", noMenu);
    lock?.release?.().catch?.(() => {});
  };
}
