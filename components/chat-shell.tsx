"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";
import { BookOpenText, ImagePlus, SendHorizonal, Sparkles } from "lucide-react";
import type { ChatMessage, Citation } from "@/lib/types";

interface ChatApiResponse {
  answer: string;
  citations: Citation[];
  usedContextCount: number;
  error?: string;
}

type ChatMode = "tutor" | "assignments";

const MODE_CONFIG: Record<
  ChatMode,
  {
    title: string;
    subtitle: string;
    initialMessage: string;
    placeholder: string;
  }
> = {
  tutor: {
    title: "Tutor",
    subtitle: "Standard step-by-step tutoring with proposition citations",
    initialMessage:
      "Ask a math question or upload a photo of a problem. I will solve it step-by-step and cite course propositions when available.",
    placeholder: "Type your math question, or paste a screenshot here (Cmd/Ctrl+V)"
  },
  assignments: {
    title: "Assignments",
    subtitle: "Clean copy-ready workings formatted for writing on paper",
    initialMessage:
      "Assignment mode is active. I will format solutions clearly with tidy step-by-step workings so you can copy them down on paper, while still citing course propositions.",
    placeholder: "Ask an assignment-style question for clean copy-down steps"
  }
};

const INITIAL_MESSAGES_BY_MODE: Record<ChatMode, ChatMessage[]> = {
  tutor: [
    {
      role: "assistant",
      content: MODE_CONFIG.tutor.initialMessage
    }
  ],
  assignments: [
    {
      role: "assistant",
      content: MODE_CONFIG.assignments.initialMessage
    }
  ]
};

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to encode image."));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read image."));
    reader.readAsDataURL(file);
  });
}

export function ChatShell() {
  const [activeMode, setActiveMode] = useState<ChatMode>("tutor");
  const [messagesByMode, setMessagesByMode] =
    useState<Record<ChatMode, ChatMessage[]>>(INITIAL_MESSAGES_BY_MODE);
  const [input, setInput] = useState("");
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messageListRef = useRef<HTMLElement | null>(null);

  const activeMessages = messagesByMode[activeMode];
  const modeConfig = MODE_CONFIG[activeMode];

  const imagePreviewUrl = useMemo(() => {
    if (!attachedFile) {
      return null;
    }

    return URL.createObjectURL(attachedFile);
  }, [attachedFile]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  useEffect(() => {
    const messageList = messageListRef.current;
    if (!messageList) {
      return;
    }

    messageList.scrollTo({
      top: messageList.scrollHeight,
      behavior: "smooth"
    });
  }, [activeMessages, activeMode, isSending]);

  function resetAttachment() {
    setAttachedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function switchMode(mode: ChatMode) {
    if (mode === activeMode) {
      return;
    }

    setActiveMode(mode);
    setInput("");
    setError(null);
    resetAttachment();
  }

  function onPickImage(file: File | null) {
    if (!file) {
      return;
    }

    if (!file.type.startsWith("image/")) {
      setError("Only image files are supported.");
      return;
    }

    setError(null);
    setAttachedFile(file);
  }

  function onPasteToAttachImage(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = Array.from(event.clipboardData.items);
    const imageItem = items.find((item) => item.type.startsWith("image/"));

    if (!imageItem) {
      return;
    }

    const file = imageItem.getAsFile();
    if (!file) {
      return;
    }

    event.preventDefault();
    onPickImage(file);
  }

  async function onSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if ((!input.trim() && !attachedFile) || isSending) {
      return;
    }

    const prompt = input.trim() || "Please solve the problem shown in the image.";
    const history = messagesByMode[activeMode];
    const optimisticUserMessage: ChatMessage = {
      role: "user",
      content: prompt,
      imageDataUrl: imagePreviewUrl ?? undefined
    };

    setMessagesByMode((previous) => ({
      ...previous,
      [activeMode]: [...previous[activeMode], optimisticUserMessage]
    }));
    setInput("");
    setIsSending(true);
    setError(null);

    try {
      const encodedImage = attachedFile ? await fileToDataUrl(attachedFile) : undefined;
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          mode: activeMode,
          messages: history,
          userInput: prompt,
          imageDataUrl: encodedImage
        })
      });

      const payload = (await response.json()) as ChatApiResponse;

      if (!response.ok) {
        throw new Error(payload.error ?? "Request failed.");
      }

      setMessagesByMode((previous) => ({
        ...previous,
        [activeMode]: [
          ...previous[activeMode],
          {
            role: "assistant",
            content: payload.answer,
            citations: payload.citations
          }
        ]
      }));
      resetAttachment();
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Something went wrong.";
      setError(message);
      setMessagesByMode((previous) => ({
        ...previous,
        [activeMode]: [
          ...previous[activeMode],
          {
            role: "assistant",
            content: `I could not complete that request. Error: ${message}`
          }
        ]
      }));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="mx-auto flex h-screen h-[100dvh] min-h-0 max-w-[1600px] flex-col p-4 md:p-6">
      <div className="flex min-h-0 h-full flex-1 gap-4 overflow-hidden rounded-3xl border border-slate-200/80 bg-white/75 p-3 shadow-panel backdrop-blur md:gap-6 md:p-5">
        <aside className="hidden w-[280px] shrink-0 rounded-2xl bg-sidebar p-5 text-slate-100 md:flex md:flex-col">
          <div className="mb-8 flex items-center gap-3">
            <div className="rounded-xl bg-white/10 p-2">
              <BookOpenText className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm text-slate-300">Course Companion</p>
              <h1 className="text-lg font-semibold">Math Assistant</h1>
            </div>
          </div>

          <div className="space-y-3 rounded-xl bg-white/5 p-4 text-sm">
            <p className="font-semibold text-white">Active Tab</p>
            <p className="text-slate-300">{modeConfig.title}</p>
            <p className="text-slate-300">{modeConfig.subtitle}</p>
          </div>

          <div className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
            <p className="mb-2 font-semibold text-white">Citation Badge</p>
            <p className="text-slate-300">Example:</p>
            <span className="mt-2 inline-flex rounded-full bg-blue-500/20 px-3 py-1 text-xs font-medium text-blue-200">
              [Source: Proposition 1.4]
            </span>
          </div>
        </aside>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/90">
          <header className="border-b border-slate-200 px-4 py-3 md:px-6">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {(Object.keys(MODE_CONFIG) as ChatMode[]).map((mode) => {
                const isActive = mode === activeMode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => switchMode(mode)}
                    className={`rounded-full px-3 py-1.5 text-sm font-semibold transition ${
                      isActive
                        ? "bg-accent text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {MODE_CONFIG[mode].title}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">Math Class Assistant</h2>
                <p className="text-sm text-slate-500">{modeConfig.subtitle}</p>
              </div>
              <div className="hidden items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 md:flex">
                <Sparkles className="h-3.5 w-3.5" />
                OpenAI-compatible
              </div>
            </div>
          </header>

          <section
            ref={messageListRef}
            className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 md:px-6"
          >
            {activeMessages.map((message, index) => {
              const isAssistant = message.role === "assistant";

              return (
                <div key={`${message.role}-${index}`} className={`flex ${isAssistant ? "justify-start" : "justify-end"}`}>
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 md:max-w-[78%] ${
                      isAssistant
                        ? "border border-slate-200 bg-slate-50 text-slate-900"
                        : "bg-accent text-white shadow"
                    }`}
                  >
                    {message.imageDataUrl ? (
                      <img
                        src={message.imageDataUrl}
                        alt="Uploaded problem"
                        className="mb-3 max-h-64 w-full rounded-lg object-contain"
                      />
                    ) : null}

                    {isAssistant ? (
                      <div className="markdown">
                        <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                          {message.content}
                        </ReactMarkdown>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>
                    )}

                    {isAssistant && message.citations && message.citations.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {message.citations.map((citation) => (
                          <a
                            key={`${citation.label}-${citation.sourceFile}-${citation.page}`}
                            href={citation.link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100"
                            title={`${citation.sourceFile} (page ${citation.page})`}
                          >
                            [Source: {citation.label}]
                          </a>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {isSending ? (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
                  Thinking...
                </div>
              </div>
            ) : null}
          </section>

          <footer className="border-t border-slate-200 p-4 md:p-5">
            <form
              className={`rounded-2xl border bg-slate-50 p-3 transition ${
                isDragging ? "border-blue-400 ring-2 ring-blue-200" : "border-slate-200"
              }`}
              onSubmit={onSend}
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                const file = event.dataTransfer.files?.[0] ?? null;
                onPickImage(file);
              }}
            >
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onPaste={onPasteToAttachImage}
                placeholder={modeConfig.placeholder}
                className="min-h-[84px] w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none ring-blue-500 transition focus:ring"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
                  >
                    <ImagePlus className="h-4 w-4" />
                    Add Image
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      onPickImage(file);
                    }}
                  />

                  {attachedFile ? (
                    <div className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-600">
                      <span className="max-w-44 truncate">{attachedFile.name}</span>
                      <button
                        type="button"
                        className="font-semibold text-red-500"
                        onClick={resetAttachment}
                      >
                        Remove
                      </button>
                    </div>
                  ) : null}
                </div>

                <button
                  type="submit"
                  disabled={isSending || (!input.trim() && !attachedFile)}
                  className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
                >
                  Send
                  <SendHorizonal className="h-4 w-4" />
                </button>
              </div>

              {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
            </form>
          </footer>
        </main>
      </div>
    </div>
  );
}
