import { promises as fs } from "node:fs";
import path from "node:path";
import type { PropositionDatabase, PropositionItem } from "../lib/types";

const CONTENT_DIR = path.join(process.cwd(), "Content");
const OUTPUT_PATH = path.join(process.cwd(), "data", "propositions.json");
const TARGET_KINDS = ["Proposition", "Definition", "Theorem", "Lemma", "Corollary"] as const;

type PropositionKind = PropositionItem["kind"];

function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildItemId(sourceFile: string, label: string, page: number, index: number): string {
  return `${slugify(sourceFile)}-${slugify(label)}-p${page}-${index}`;
}

function buildSourceLink(sourceFile: string, page: number): string {
  return `/api/source?file=${encodeURIComponent(sourceFile)}#page=${page}`;
}

function extractEntriesFromPage(pageText: string, sourceFile: string, page: number): PropositionItem[] {
  const normalized = normalizeWhitespace(pageText);
  const matches = Array.from(
    normalized.matchAll(new RegExp(`(${TARGET_KINDS.join("|")})\\s+(\\d+(?:\\.\\d+)+)`, "gi"))
  );

  if (matches.length === 0) {
    return [];
  }

  const items: PropositionItem[] = [];

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const kind = match[1] as PropositionKind;
    const number = match[2];
    const start = match.index ?? 0;
    const nextStart = matches[i + 1]?.index ?? Math.min(start + 1200, normalized.length);
    const excerpt = normalizeWhitespace(normalized.slice(start, nextStart)).slice(0, 900);

    items.push({
      id: buildItemId(sourceFile, `${kind} ${number}`, page, i + 1),
      kind,
      number,
      label: `${kind} ${number}`,
      text: excerpt,
      sourceFile,
      page,
      link: buildSourceLink(sourceFile, page)
    });
  }

  return items;
}

async function extractPageText(pdfPath: string): Promise<{ pages: string[]; totalPages: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const bytes = await fs.readFile(pdfPath);
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(bytes), disableWorker: true });
  const document = await loadingTask.promise;
  const pages: string[] = [];

  for (let i = 1; i <= document.numPages; i += 1) {
    const page = await document.getPage(i);
    const text = await page.getTextContent();
    const chunks = text.items
      .map((item) => ("str" in item ? item.str : ""))
      .filter((chunk): chunk is string => chunk.length > 0);

    pages.push(chunks.join(" "));
  }

  return { pages, totalPages: document.numPages };
}

async function main() {
  const allFiles = await fs.readdir(CONTENT_DIR);
  const pdfFiles = allFiles.filter((file) => file.toLowerCase().endsWith(".pdf")).sort();

  if (pdfFiles.length === 0) {
    throw new Error(`No PDF files found in ${CONTENT_DIR}`);
  }

  const database: PropositionDatabase = {
    generatedAt: new Date().toISOString(),
    documents: [],
    items: []
  };

  for (const file of pdfFiles) {
    const absolutePath = path.join(CONTENT_DIR, file);
    const { pages, totalPages } = await extractPageText(absolutePath);
    let itemCount = 0;

    for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
      const pageNumber = pageIndex + 1;
      const entries = extractEntriesFromPage(pages[pageIndex], file, pageNumber);

      if (entries.length > 0) {
        itemCount += entries.length;
        database.items.push(...entries);
      }
    }

    database.documents.push({
      file,
      pages: totalPages,
      itemCount
    });
  }

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(database, null, 2)}\n`, "utf8");

  console.log(`Indexed ${database.items.length} items from ${database.documents.length} documents.`);
  console.log(`Saved: ${OUTPUT_PATH}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
