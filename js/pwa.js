let swReg = null;
let pendingWorker = null;
let deferredInstall = null;

export function initPWA({ onUpdateAvailable, onOfflineReady, onInstallAvailable }) {
  // Install prompt
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
    onInstallAvailable?.();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstall = null;
    onInstallAvailable?.(false);
  });

  if (!("serviceWorker" in navigator)) return;

  window.addEventListener("load", async () => {
    try {
      swReg = await navigator.serviceWorker.register("./sw.js", {
        scope: "./",
        updateViaCache: "none"
      });

      if (swReg.waiting) {
        pendingWorker = swReg.waiting;
        onUpdateAvailable?.();
      }

      swReg.addEventListener("updatefound", () => {
        const nw = swReg.installing;
        if (!nw) return;
        nw.addEventListener("statechange", () => {
          if (nw.state === "installed") {
            if (navigator.serviceWorker.controller) {
              pendingWorker = nw;
              onUpdateAvailable?.();
            } else {
              onOfflineReady?.();
            }
          }
        });
      });

      if (!navigator.serviceWorker.controller) {
        onOfflineReady?.();
      }
    } catch (e) {
      console.error("SW registration failed", e);
    }
  });

  let refreshing = false;
  navigator.serviceWorker?.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}

export async function checkForUpdates() {
  if (!navigator.onLine) {
    return { available: false, offline: true };
  }
  if (!swReg) {
    throw new Error("SW не зарегистрирован");
  }
  await swReg.update();
  // даём браузеру время на updatefound/statechange
  await new Promise((r) => setTimeout(r, 800));

  // Проверяем также waiting на случай, если он уже был
  if (swReg.waiting) pendingWorker = swReg.waiting;

  return { available: !!pendingWorker, offline: false };
}

export function applyUpdate() {
  if (!pendingWorker) return false;
  pendingWorker.postMessage({ type: "SKIP_WAITING" });
  return true;
}

export async function promptInstall() {
  if (!deferredInstall) return false;
  deferredInstall.prompt();
  const choice = await deferredInstall.userChoice;
  deferredInstall = null;
  return choice.outcome === "accepted";
}
