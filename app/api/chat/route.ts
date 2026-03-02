import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { formatContext, retrieveRelevantPropositions } from "@/lib/proposition-store";
import type { ChatMessage, Citation, PropositionItem } from "@/lib/types";

export const runtime = "nodejs";

interface ChatRequestBody {
  messages?: ChatMessage[];
  userInput?: string;
  imageDataUrl?: string;
  mode?: "tutor" | "assignments";
}

interface ModelPayload {
  answer_markdown: string;
  citations: string[];
}

const BASE_URL = process.env.OPENAI_BASE_URL?.trim();
const MODEL_NAME = process.env.OPENAI_MODEL ?? (BASE_URL ? "qwen-vl-max-latest" : "gpt-4o");
const USE_JSON_RESPONSE_FORMAT =
  process.env.OPENAI_USE_RESPONSE_FORMAT === "true" || !BASE_URL;

const TUTOR_SYSTEM_PROMPT = [
  "You are a college math tutor.",
  "You must solve problems step-by-step.",
  "For every major step, identify if a Proposition or Definition from the provided course context applies.",
  "When course context applies, cite it explicitly in both the answer text and the citations array.",
  "If the user asks about something not in the course context, provide a general math answer and clearly note it is outside the specific course notes.",
  "Return valid JSON only with this shape:",
  "{",
  '  "answer_markdown": "string",',
  '  "citations": ["Proposition 1.4", "Definition 2.1"]',
  "}"
].join("\n");

const ASSIGNMENTS_SYSTEM_PROMPT = [
  "You are a college math tutor preparing assignment-ready model solutions.",
  "Solve problems step-by-step with clear, copy-friendly working that students can write down on paper.",
  "Use this output structure in answer_markdown:",
  "1) Given",
  "2) Required",
  "3) Working (numbered equations, one logical step per line)",
  "4) Final Answer",
  "Keep notation neat and concise. Avoid conversational filler.",
  "For every major step, identify if a Proposition or Definition from the provided course context applies.",
  "When course context applies, cite it explicitly in both the answer text and citations array.",
  "Format references exactly as bold labels like **Proposition 1.4**.",
  "If the concept is outside the course notes, state that clearly and then provide the general math method.",
  "Return valid JSON only with this shape:",
  "{",
  '  "answer_markdown": "string",',
  '  "citations": ["Proposition 1.4", "Definition 2.1"]',
  "}"
].join("\n");

function getSystemPrompt(mode: ChatRequestBody["mode"]): string {
  return mode === "assignments" ? ASSIGNMENTS_SYSTEM_PROMPT : TUTOR_SYSTEM_PROMPT;
}

function toLookupMap(items: PropositionItem[]): Map<string, PropositionItem> {
  const map = new Map<string, PropositionItem>();

  for (const item of items) {
    map.set(item.label.toLowerCase(), item);
    map.set(item.number.toLowerCase(), item);
  }

  return map;
}

function resolveCitations(rawCitations: unknown, contextItems: PropositionItem[], answerText: string): Citation[] {
  const lookup = toLookupMap(contextItems);
  const collected = new Map<string, Citation>();

  if (Array.isArray(rawCitations)) {
    for (const rawCitation of rawCitations) {
      if (typeof rawCitation !== "string") {
        continue;
      }

      const normalized = rawCitation.trim().toLowerCase();
      const exact = lookup.get(normalized);

      if (exact) {
        collected.set(exact.id, {
          label: exact.label,
          sourceFile: exact.sourceFile,
          page: exact.page,
          link: exact.link
        });
      }
    }
  }

  for (const item of contextItems) {
    if (answerText.toLowerCase().includes(item.label.toLowerCase())) {
      collected.set(item.id, {
        label: item.label,
        sourceFile: item.sourceFile,
        page: item.page,
        link: item.link
      });
    }
  }

  return Array.from(collected.values());
}

function safeJsonParse(input: string): ModelPayload | null {
  try {
    const parsed = JSON.parse(input) as ModelPayload;

    if (typeof parsed.answer_markdown !== "string" || !Array.isArray(parsed.citations)) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Missing OPENAI_API_KEY. Add it to your .env.local file." },
      { status: 500 }
    );
  }

  let body: ChatRequestBody;

  try {
    body = (await request.json()) as ChatRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const userInput = body.userInput?.trim() ?? "";

  if (!userInput) {
    return NextResponse.json({ error: "userInput is required." }, { status: 400 });
  }

  const imageDataUrl = body.imageDataUrl;
  const mode = body.mode ?? "tutor";
  const history = Array.isArray(body.messages) ? body.messages.slice(-10) : [];
  const relevantPropositions = await retrieveRelevantPropositions(userInput);
  const contextBlock = formatContext(relevantPropositions);

  const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    ...(BASE_URL ? { baseURL: BASE_URL } : {})
  });

  try {
    const completion = await openai.chat.completions.create({
      model: MODEL_NAME,
      temperature: 0.2,
      ...(USE_JSON_RESPONSE_FORMAT ? { response_format: { type: "json_object" as const } } : {}),
      messages: [
        {
          role: "system",
          content: getSystemPrompt(mode)
        },
        {
          role: "system",
          content: `Course context:\n${contextBlock}`
        },
        ...history.map((message) => ({
          role: message.role,
          content: message.content
        })),
        {
          role: "user",
          content: [
            {
              type: "text",
              text: userInput
            },
            ...(imageDataUrl
              ? [
                  {
                    type: "image_url" as const,
                    image_url: { url: imageDataUrl }
                  }
                ]
              : [])
          ]
        }
      ]
    });

    const raw = completion.choices[0]?.message?.content;

    if (!raw) {
      return NextResponse.json({ error: "Model returned no output." }, { status: 502 });
    }

    const parsed = safeJsonParse(raw);

    if (!parsed) {
      return NextResponse.json(
        {
          answer: raw,
          citations: [] as Citation[],
          usedContextCount: relevantPropositions.length
        },
        { status: 200 }
      );
    }

    const citations = resolveCitations(parsed.citations, relevantPropositions, parsed.answer_markdown);

    return NextResponse.json(
      {
        answer: parsed.answer_markdown,
        citations,
        usedContextCount: relevantPropositions.length
      },
      { status: 200 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to generate response.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
