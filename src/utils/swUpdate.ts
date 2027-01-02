export const SW_UPDATE_EVENT = 'svetopult:sw-update-available';

let pendingUpdater: ((reloadPage?: boolean) => Promise<void>) | null = null;
let updateAvailable = false;

function emitUpdateAvailable(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT));
  }
}

export function registerPendingSwUpdate(updater: (reloadPage?: boolean) => Promise<void>): void {
  pendingUpdater = updater;
  updateAvailable = true;
  emitUpdateAvailable();
}

export function hasPendingSwUpdater(): boolean {
  return Boolean(pendingUpdater);
}

export function isSwUpdateAvailable(): boolean {
  return updateAvailable;
}

export function reopenPendingSwUpdate(): boolean {
  if (!pendingUpdater) return false;
  updateAvailable = true;
  emitUpdateAvailable();
  return true;
}

export async function applyPendingSwUpdate(): Promise<boolean> {
  if (!pendingUpdater) return false;
  const run = pendingUpdater;
  try {
    await run(true);
    pendingUpdater = null;
    updateAvailable = false;
    return true;
  } catch (err) {
    // Preserve pendingUpdater so user can retry if a transient failure interrupted reload
    pendingUpdater = run;
    updateAvailable = true;
    throw err;
  }
}

export function dismissPendingSwUpdate(): void {
  updateAvailable = false;
}
