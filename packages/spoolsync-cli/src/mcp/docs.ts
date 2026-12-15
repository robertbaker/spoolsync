import contributing from "../../../../CONTRIBUTING.md" with { type: "text" };
import architecture from "../../../../docs/architecture.md" with { type: "text" };
import mcp from "../../../../docs/mcp.md" with { type: "text" };
import documentation from "../../../../docs/README.md" with { type: "text" };
import overview from "../../../../README.md" with { type: "text" };
import cli from "../../README.md" with { type: "text" };

// The guides are imported as text so `bun build` inlines them: an installed CLI has no repository
// to read them from.
export const DOCUMENTS = {
  architecture: { title: "Architecture guide", text: architecture },
  contributing: { title: "Contributor guide", text: contributing },
  overview: { title: "Project README", text: overview },
  cli: { title: "CLI guide", text: cli },
  mcp: { title: "MCP server guide", text: mcp },
  documentation: { title: "Documentation index", text: documentation },
} as const;

export type DocumentId = keyof typeof DOCUMENTS;

export async function readDocument(id: string): Promise<{ title: string; text: string }> {
  if (!Object.hasOwn(DOCUMENTS, id)) throw new Error(`Unknown SpoolSync document: ${id}`);
  const document = DOCUMENTS[id as DocumentId];
  return { title: document.title, text: document.text };
}

export async function searchDocuments(query: string, limit: number): Promise<string> {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) throw new Error("Search query cannot be empty.");

  const results: string[] = [];
  for (const [id, document] of Object.entries(DOCUMENTS)) {
    const lines = document.text.split(/\r?\n/);
    for (const [index, line] of lines.entries()) {
      if (!line.toLocaleLowerCase().includes(needle)) continue;
      results.push(`${document.title} (${id}), line ${index + 1}: ${line.trim()}`);
      if (results.length >= limit) return results.join("\n");
    }
  }
  return results.length ? results.join("\n") : "No matching documentation found.";
}
