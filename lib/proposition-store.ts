import { promises as fs } from "node:fs";
import path from "node:path";
import type { PropositionDatabase, PropositionItem } from "@/lib/types";

let cachedDb: PropositionDatabase | null = null;

async function loadDatabase(): Promise<PropositionDatabase> {
  if (cachedDb) {
    return cachedDb;
  }

  const dbPath = path.join(process.cwd(), "data", "propositions.json");
  const raw = await fs.readFile(dbPath, "utf8");
  cachedDb = JSON.parse(raw) as PropositionDatabase;
  return cachedDb;
}

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9.\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1);
}

function scoreItem(queryTokens: string[], item: PropositionItem): number {
  if (queryTokens.length === 0) {
    return 0;
  }

  const bag = `${item.label} ${item.text}`.toLowerCase();
  let score = 0;

  for (const token of queryTokens) {
    if (item.number === token) {
      score += 8;
      continue;
    }

    if (item.label.toLowerCase().includes(token)) {
      score += 4;
      continue;
    }

    if (bag.includes(token)) {
      score += 1;
    }
  }

  return score;
}

export async function retrieveRelevantPropositions(query: string, limit = 6): Promise<PropositionItem[]> {
  const db = await loadDatabase();
  const queryTokens = tokenize(query);

  if (db.items.length === 0) {
    return [];
  }

  const ranked = db.items
    .map((item) => ({ item, score: scoreItem(queryTokens, item) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.item);

  return ranked;
}

export function formatContext(items: PropositionItem[]): string {
  if (items.length === 0) {
    return "No course propositions were retrieved for this query.";
  }

  return items
    .map((item, index) => {
      return [
        `${index + 1}. ${item.label}`,
        `Source: ${item.sourceFile} (page ${item.page})`,
        `Link: ${item.link}`,
        `Text: ${item.text}`
      ].join("\n");
    })
    .join("\n\n");
}
