import { readFile } from "node:fs/promises";

// Parses JSON text, ignoring a leading UTF-8 byte-order mark.
// Windows PowerShell 5.1 (`Out-File -Encoding utf8`) and Notepad add one, and JSON.parse rejects it.
export function parseJsonText(text: string): unknown {
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
}

export async function readJsonFile(path: string): Promise<unknown> {
  return parseJsonText(await readFile(path, "utf8"));
}
