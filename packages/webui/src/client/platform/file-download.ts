// Downloading workspace files from the browser.
//
// The file panel's multi-select download fetches each file from the same
// `/workspace-file` route the preview uses (the URL already carries the host's
// token) and hands the bytes to the browser as a named download. One failed
// file does not stop the rest: the caller reports the partial outcome with the
// official 「部分文件下载失败」 copy.

export interface WebuiFileDownloadItem {
  readonly url: string;
  readonly filename: string;
}

export interface WebuiFileDownloadResult {
  readonly total: number;
  readonly downloaded: number;
  readonly failed: number;
}

export type WebuiFileDownloader = (
  items: readonly WebuiFileDownloadItem[],
) => Promise<WebuiFileDownloadResult>;

async function saveOne(item: WebuiFileDownloadItem): Promise<boolean> {
  try {
    const response = await fetch(item.url, { credentials: "same-origin" });
    if (!response.ok) return false;
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = item.filename;
      anchor.rel = "noopener";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } finally {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
    return true;
  } catch {
    return false;
  }
}

export const downloadWebuiFiles: WebuiFileDownloader = async (items) => {
  let downloaded = 0;
  let failed = 0;
  for (const item of items) {
    if (await saveOne(item)) downloaded += 1;
    else failed += 1;
  }
  return { total: items.length, downloaded, failed };
};
