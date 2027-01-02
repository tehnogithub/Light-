export const SW_UPDATE_EVENT = 'svetopult:sw-update-available';

let pendingUpdater: ((reloadPage?: boolean) => Promise<void>) | null = null;
let updateAvailable = false;

export function registerPendingSwUpdate(updater: (reloadPage?: boolean) => Promise<void>): void {
  pendingUpdater = updater;
  updateAvailable = true;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT));
  }
}

export function isSwUpdateAvailable(): boolean {
  return updateAvailable;
}

export async function applyPendingSwUpdate(): Promise<boolean> {
  if (!pendingUpdater) return false;
  const run = pendingUpdater;
  pendingUpdater = null;
  updateAvailable = false;
  await run(true);
  return true;
}

export function dismissPendingSwUpdate(): void {
  updateAvailable = false;
}
