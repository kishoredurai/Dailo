export type Theme = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "dailo-theme";

// Runs in <head> before first paint so the stored theme never flashes.
export const themeScript = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);var e=document.documentElement;e.classList.toggle("dark",d);e.style.colorScheme=d?"dark":"light"}catch(_){}})()`;
