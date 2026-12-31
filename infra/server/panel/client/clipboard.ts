/** Copies a text and says whether it did. A page without HTTPS has no clipboard at all. */
export default async function copied(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Expected: no clipboard, or a browser that refuses it. The button says so.
    return false;
  }
}
