/** Save a file to the device. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  // Safari reads the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export const canShareFile = (file: File): boolean =>
  typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] });

/** Open the phone's share menu. Resolves false when the person backs out. */
export async function shareFile(file: File, text: string): Promise<boolean> {
  try {
    await navigator.share({ files: [file], title: file.name, text });
    return true;
  } catch (err) {
    if ((err as Error).name === 'AbortError') return false;
    throw err;
  }
}
