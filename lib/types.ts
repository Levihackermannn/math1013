export type MessageRole = "user" | "assistant";

export interface Citation {
  label: string;
  sourceFile: string;
  page: number;
  link: string;
}

export interface ChatMessage {
  role: MessageRole;
  content: string;
  citations?: Citation[];
  imageDataUrl?: string;
}

export interface PropositionItem {
  id: string;
  kind: "Proposition" | "Definition" | "Theorem" | "Lemma" | "Corollary";
  number: string;
  label: string;
  text: string;
  sourceFile: string;
  page: number;
  link: string;
}

export interface PropositionDatabase {
  generatedAt: string;
  documents: Array<{
    file: string;
    pages: number;
    itemCount: number;
  }>;
  items: PropositionItem[];
}
