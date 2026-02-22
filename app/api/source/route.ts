import { promises as fs } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const CONTENT_DIR = path.resolve(process.cwd(), "Content");

function isSafePath(filePath: string): boolean {
  const resolved = path.resolve(CONTENT_DIR, filePath);
  return resolved.startsWith(CONTENT_DIR + path.sep);
}

export async function GET(request: NextRequest) {
  const fileParam = request.nextUrl.searchParams.get("file");

  if (!fileParam) {
    return NextResponse.json({ error: "Missing file parameter." }, { status: 400 });
  }

  const sanitized = fileParam.replaceAll("\\", "/").replace(/^\/+/, "");

  if (!isSafePath(sanitized)) {
    return NextResponse.json({ error: "Invalid file path." }, { status: 400 });
  }

  const absolutePath = path.resolve(CONTENT_DIR, sanitized);

  try {
    const file = await fs.readFile(absolutePath);
    const filename = path.basename(absolutePath);

    return new NextResponse(file, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${filename}"`
      }
    });
  } catch {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }
}
