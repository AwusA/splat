export interface PendingUpdate {
  available: true;
  version: string;
  notes?: string;
  install(onProgress?: (percent: number | null) => void): Promise<void>;
}

export type UpdateCheckResult = { available: false } | PendingUpdate;

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function checkForSplatUpdate(): Promise<UpdateCheckResult> {
  if (!isTauriRuntime()) {
    return { available: false };
  }

  const [{ check }, { relaunch }] = await Promise.all([
    import("@tauri-apps/plugin-updater"),
    import("@tauri-apps/plugin-process"),
  ]);

  const update = await check();
  if (!update) {
    return { available: false };
  }

  return {
    available: true,
    version: update.version,
    notes: update.body ?? undefined,
    async install(onProgress?: (percent: number | null) => void): Promise<void> {
      let totalBytes = 0;
      let downloadedBytes = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") {
          totalBytes = event.data.contentLength ?? 0;
          downloadedBytes = 0;
          onProgress?.(totalBytes > 0 ? 0 : null);
        } else if (event.event === "Progress") {
          downloadedBytes += event.data.chunkLength;
          if (totalBytes > 0) {
            onProgress?.(Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)));
          } else {
            onProgress?.(null);
          }
        } else if (event.event === "Finished") {
          onProgress?.(100);
        }
      });
      await relaunch();
    },
  };
}
