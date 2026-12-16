/** Strips a leading UTF-8 byte order mark that some editors and exporters add to text files. */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Decodes the bytes of an exported text file. UTF-16 files (PowerShell's `>` redirection and
 * Excel's "Unicode Text" export write them) are recognized by their byte order mark. Other bytes
 * decode as UTF-8, or as Windows-1252 when they are not valid UTF-8 (Excel's "CSV" export in many
 * locales), so accented names are kept instead of turning into replacement characters.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
