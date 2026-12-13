import { readFile } from "node:fs/promises";
import path from "node:path";

export const repositoryRoot = path.resolve(import.meta.dirname, "../../..");

export const DOCUMENTS = {
  architecture: {
    title: "Architecture guide",
    path: "docs/architecture.md",
  },
  contributing: {
    title: "Contributor guide",
    path: "CONTRIBUTING.md",
  },
  overview: {
    title: "Project README",
    path: "README.md",
  },
  cli: {
    title: "CLI guide",
    path: "packages/spoolsync-cli/README.md",
  },
  mcp: {
    title: "MCP server guide",
    path: "packages/spoolsync-mcp/README.md",
  },
  documentation: {
    title: "Documentation index",
    path: "docs/README.md",
  },
  webAppParity: {
    title: "Web app parity audit",
    path: "docs/web-app-parity.md",
  },
} as const;

export type DocumentId = keyof typeof DOCUMENTS;

export async function readDocument(id: string): Promise<{ title: string; text: string }> {
  if (!Object.hasOwn(DOCUMENTS, id)) throw new Error(`Unknown SpoolSync document: ${id}`);
  const document = DOCUMENTS[id as DocumentId];
  const text = await readFile(path.join(repositoryRoot, document.path), "utf8");
  return { title: document.title, text };
}

export async function searchDocuments(query: string, limit: number): Promise<string> {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) throw new Error("Search query cannot be empty.");

  const results: string[] = [];
  for (const [id, document] of Object.entries(DOCUMENTS)) {
    const contents = await readFile(path.join(repositoryRoot, document.path), "utf8");
    const lines = contents.split(/\r?\n/);
    for (const [index, line] of lines.entries()) {
      if (!line.toLocaleLowerCase().includes(needle)) continue;
      results.push(`${document.title} (${id}), line ${index + 1}: ${line.trim()}`);
      if (results.length >= limit) return results.join("\n");
    }
  }
  return results.length ? results.join("\n") : "No matching documentation found.";
}
