import { useState } from "react";
import type { FormEvent } from "react";
import {
  FileText,
  Upload,
  Trash2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import { apiFetch } from "../api";
import type { CampusDocument, User } from "../api";

interface DocumentsPanelProps {
  token: string;
  user: User;
  documents: CampusDocument[];
  categoryFilter: string;
  onCategoryFilterChange: (category: string) => void;
  onDocumentsChanged: () => void;
}

const CATEGORIES = ["All", "Academics", "Examinations", "Placements", "General"];

export function DocumentsPanel({
  token,
  user,
  documents,
  categoryFilter,
  onCategoryFilterChange,
  onDocumentsChanged,
}: DocumentsPanelProps) {
  const canUpload = user.role === "faculty" || user.role === "admin";

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Academics");
  const [department, setDepartment] = useState(
    user.role === "admin" ? "General" : user.department
  );
  const [allowedRoles, setAllowedRoles] = useState<string[]>([
    "student",
    "faculty",
    "admin",
  ]);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  function toggleRole(role: string) {
    setAllowedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  }

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    if (!file || uploading) return;
    if (allowedRoles.length === 0) {
      setMessage({ type: "error", text: "Select at least one allowed role." });
      return;
    }

    setMessage(null);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("title", title.trim());
      formData.append("category", category);
      formData.append("department", department.trim() || "General");
      formData.append("allowed_roles", allowedRoles.join(","));

      await apiFetch<CampusDocument>("/api/documents/upload", token, {
        method: "POST",
        body: formData,
      });

      setTitle("");
      setFile(null);
      setMessage({
        type: "success",
        text: "Document uploaded, extracted, and indexed for RAG.",
      });
      onDocumentsChanged();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Document upload failed.",
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(docId: number) {
    setMessage(null);
    try {
      await apiFetch(`/api/documents/${docId}`, token, { method: "DELETE" });
      setMessage({ type: "success", text: "Document deleted." });
      onDocumentsChanged();
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Unable to delete document.",
      });
    }
  }

  const visibleDocs =
    categoryFilter === "All"
      ? documents
      : documents.filter(
          (d) => d.category.toLowerCase() === categoryFilter.toLowerCase()
        );

  return (
    <section className="panel-stack">
      {message && (
        <div className={`inline-alert ${message.type}`}>
          {message.type === "success" ? (
            <CheckCircle2 size={16} />
          ) : (
            <AlertCircle size={16} />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {canUpload && (
        <div className="panel-card">
          <div className="panel-header-row">
            <div>
              <span className="eyebrow">FACULTY & ADMIN</span>
              <h2>Upload Campus Document</h2>
            </div>
          </div>

          <form className="upload-form" onSubmit={handleUpload}>
            <div className="form-row-grid">
              <div className="form-group">
                <label>Document Title</label>
                <input
                  type="text"
                  placeholder="e.g., CS Midterm Schedule 2026"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  minLength={2}
                  required
                />
              </div>

              <div className="form-group">
                <label>Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="Academics">Academics</option>
                  <option value="Examinations">Examinations</option>
                  <option value="Placements">Placements</option>
                  <option value="General">General</option>
                </select>
              </div>

              <div className="form-group">
                <label>Department</label>
                <input
                  type="text"
                  placeholder="General or Department Name"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>Document File (PDF, TXT, MD)</label>
                <input
                  type="file"
                  accept=".pdf,.txt,.md"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  required
                />
              </div>
            </div>

            <div className="roles-checkbox-row">
              <span>Allowed Roles:</span>
              {["student", "faculty", "admin"].map((r) => (
                <label key={r} className="role-checkbox">
                  <input
                    type="checkbox"
                    checked={allowedRoles.includes(r)}
                    onChange={() => toggleRole(r)}
                  />
                  {r.charAt(0).toUpperCase() + r.slice(1)}
                </label>
              ))}
            </div>

            <button className="ask-button" type="submit" disabled={uploading}>
              <Upload size={16} />
              {uploading ? "Uploading & Indexing..." : "Upload Document"}
            </button>
          </form>
        </div>
      )}

      <div className="panel-card">
        <div className="panel-header-row">
          <div>
            <span className="eyebrow">AUTHORIZED KNOWLEDGE BASE</span>
            <h2>Campus Documents ({visibleDocs.length})</h2>
          </div>

          <div className="filter-pills">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={
                  categoryFilter === cat ? "filter-pill active" : "filter-pill"
                }
                onClick={() => onCategoryFilterChange(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {visibleDocs.length === 0 ? (
          <p className="muted-text">
            No authorized documents found in this category.
          </p>
        ) : (
          <div className="docs-grid">
            {visibleDocs.map((doc) => (
              <article key={doc.id} className="doc-item-card">
                <div className="doc-item-top">
                  <div className="doc-icon">
                    <FileText size={18} />
                  </div>
                  <div className="doc-meta">
                    <strong>{doc.title}</strong>
                    <span>
                      {doc.category} · {doc.department} · {doc.chunk_count} chunks
                    </span>
                  </div>
                  {canUpload &&
                    (user.role === "admin" || doc.uploaded_by === user.id) && (
                      <button
                        type="button"
                        className="icon-trash"
                        aria-label="Delete document"
                        onClick={() => handleDelete(doc.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                </div>

                <div className="doc-roles-badge">
                  <ShieldCheck size={13} />
                  Roles: {doc.allowed_roles.join(", ")}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
