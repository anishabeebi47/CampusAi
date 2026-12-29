import { useState } from "react";
import type { FormEvent } from "react";
import {
  Sparkles,
  Send,
  FileText,
  Trash2,
  Plus,
  MessageSquare,
  AlertCircle,
} from "lucide-react";
import { apiFetch } from "../api";
import type {
  ChatAskResponse,
  ChatMessageItem,
  ConversationSummary,
} from "../api";

interface ChatPanelProps {
  token: string;
  conversations: ConversationSummary[];
  activeConversationId: number | null;
  messages: ChatMessageItem[];
  onSelectConversation: (id: number | null) => void;
  onConversationsChanged: () => void;
  onMessagesUpdated: (
    conversationId: number,
    nextMessages: ChatMessageItem[]
  ) => void;
}

export function ChatPanel({
  token,
  conversations,
  activeConversationId,
  messages,
  onSelectConversation,
  onConversationsChanged,
  onMessagesUpdated,
}: ChatPanelProps) {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAsk(e: FormEvent) {
    e.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 2 || loading) return;

    setError(null);
    setLoading(true);

    try {
      const result = await apiFetch<ChatAskResponse>("/api/chat/ask", token, {
        method: "POST",
        body: JSON.stringify({
          question: trimmed,
          conversation_id: activeConversationId,
          top_k: 4,
        }),
      });

      const appended: ChatMessageItem[] = [
        ...messages,
        {
          id: Date.now(),
          role: "user",
          content: trimmed,
          citations: [],
          model_used: "user",
        },
        {
          id: Date.now() + 1,
          role: "assistant",
          content: result.answer,
          citations: result.citations,
          model_used: result.model_used,
        },
      ];

      setQuestion("");
      onMessagesUpdated(result.conversation_id, appended);
      onConversationsChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to get answer from CampusAI."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteConversation(id: number) {
    try {
      await apiFetch(`/api/chat/conversations/${id}`, token, {
        method: "DELETE",
      });
      if (activeConversationId === id) {
        onSelectConversation(null);
      }
      onConversationsChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to delete conversation."
      );
    }
  }

  return (
    <section className="panel-grid">
      <div className="panel-card history-sidebar-card">
        <div className="panel-header-row">
          <div>
            <span className="eyebrow">HISTORY</span>
            <h3>Conversations</h3>
          </div>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => onSelectConversation(null)}
          >
            <Plus size={15} /> New
          </button>
        </div>

        {conversations.length === 0 ? (
          <p className="muted-text">No conversations yet. Ask a question to begin.</p>
        ) : (
          <ul className="conversation-list">
            {conversations.map((conv) => (
              <li
                key={conv.id}
                className={
                  conv.id === activeConversationId
                    ? "conversation-item active"
                    : "conversation-item"
                }
              >
                <button
                  type="button"
                  className="conversation-select"
                  onClick={() => onSelectConversation(conv.id)}
                >
                  <MessageSquare size={15} />
                  <span>{conv.title}</span>
                </button>
                <button
                  type="button"
                  className="icon-trash"
                  aria-label="Delete conversation"
                  onClick={() => handleDeleteConversation(conv.id)}
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="panel-card chat-main-card">
        <div className="panel-header-row">
          <div>
            <span className="eyebrow">RAG INTELLIGENCE</span>
            <h2>CampusAI Assistant</h2>
          </div>
        </div>

        {error && (
          <div className="inline-alert error">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <div className="chat-messages">
          {messages.length === 0 ? (
            <div className="empty-activity">
              <div className="empty-icon">
                <Sparkles size={22} />
              </div>
              <strong>Ask anything about your campus</strong>
              <p>
                Answers are retrieved strictly from documents authorized for your
                role and department.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className={`chat-bubble ${msg.role}`}>
                <div className="chat-bubble-role">
                  {msg.role === "user" ? "You" : "CampusAI"}
                </div>
                <div className="chat-bubble-text">{msg.content}</div>

                {msg.citations && msg.citations.length > 0 && (
                  <div className="citations-box">
                    <span className="citations-label">Sources</span>
                    <div className="citations-list">
                      {msg.citations.map((cit, i) => (
                        <div
                          key={`${cit.document_id}-${cit.chunk_index}-${i}`}
                          className="citation-chip"
                        >
                          <div className="citation-title">
                            <FileText size={13} />
                            <strong>{cit.title}</strong>
                            <span>
                              {cit.department} · {cit.category}
                            </span>
                          </div>
                          <p>{cit.excerpt}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <form className="chat-input-form" onSubmit={handleAsk}>
          <input
            type="text"
            placeholder="Ask about academics, examinations, placements..."
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            minLength={2}
            maxLength={1000}
            required
          />
          <button className="ask-button" type="submit" disabled={loading}>
            {loading ? "Thinking..." : "Ask AI"}
            <Send size={16} />
          </button>
        </form>
      </div>
    </section>
  );
}
