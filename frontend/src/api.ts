export const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";

export interface User {
  id: number;
  full_name: string;
  email: string;
  role: string;
  department: string;
  is_active: boolean;
  created_at?: string;
}

export interface CitationItem {
  document_id: number;
  title: string;
  department: string;
  category: string;
  chunk_index: number;
  score: number;
  excerpt: string;
}

export interface ChatAskResponse {
  conversation_id: number;
  question: string;
  answer: string;
  citations: CitationItem[];
  model_used: string;
}

export interface ConversationSummary {
  id: number;
  title: string;
  created_at?: string;
  updated_at?: string;
}

export interface ChatMessageItem {
  id: number;
  role: "user" | "assistant";
  content: string;
  citations: CitationItem[];
  model_used: string;
  created_at?: string;
}

export interface CampusDocument {
  id: number;
  title: string;
  filename: string;
  content_type: string;
  category: string;
  department: string;
  allowed_roles: string[];
  chunk_count: number;
  uploaded_by: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export async function getErrorMessage(response: Response): Promise<string> {
  const data = await response.json().catch(() => ({}));
  if (Array.isArray(data.detail)) {
    return data.detail
      .map((item: { msg?: string }) => item.msg || "Invalid input")
      .join(", ");
  }
  return data.detail || "Something went wrong. Please try again.";
}

export async function apiFetch<T>(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response));
  }
  return response.json() as Promise<T>;
}
