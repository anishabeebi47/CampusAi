import { useState } from "react";
import type { FormEvent } from "react";
import { UserPlus, AlertCircle, CheckCircle2 } from "lucide-react";
import { apiFetch } from "../api";
import type { User } from "../api";

interface AdminUsersPanelProps {
  token: string;
  currentUser: User;
  users: User[];
  onUsersChanged: () => void;
}

export function AdminUsersPanel({
  token,
  currentUser,
  users,
  onUsersChanged,
}: AdminUsersPanelProps) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [department, setDepartment] = useState("Computer Science");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleCreateFaculty(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    setSubmitting(true);

    try {
      await apiFetch<User>("/api/admin/faculty", token, {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          department: department.trim(),
        }),
      });
      setFullName("");
      setEmail("");
      setPassword("");
      setNotice({ type: "success", text: "Faculty account created." });
      onUsersChanged();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to create faculty.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(userId: number, role: string) {
    setNotice(null);
    try {
      await apiFetch<User>(`/api/admin/users/${userId}`, token, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      setNotice({ type: "success", text: "User role updated." });
      onUsersChanged();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update role.",
      });
    }
  }

  async function handleDepartmentChange(userId: number, nextDept: string) {
    const cleaned = nextDept.trim();
    if (!cleaned) return;
    setNotice(null);
    try {
      await apiFetch<User>(`/api/admin/users/${userId}`, token, {
        method: "PATCH",
        body: JSON.stringify({ department: cleaned }),
      });
      setNotice({ type: "success", text: "User department updated." });
      onUsersChanged();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update department.",
      });
    }
  }

  async function handleToggleStatus(targetUser: User) {
    setNotice(null);
    try {
      await apiFetch<User>(`/api/admin/users/${targetUser.id}/status`, token, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !targetUser.is_active }),
      });
      setNotice({
        type: "success",
        text: `User ${!targetUser.is_active ? "activated" : "deactivated"}.`,
      });
      onUsersChanged();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update status.",
      });
    }
  }

  return (
    <section className="panel-stack">
      {notice && (
        <div className={`inline-alert ${notice.type}`}>
          {notice.type === "success" ? (
            <CheckCircle2 size={16} />
          ) : (
            <AlertCircle size={16} />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="panel-card">
        <div className="panel-header-row">
          <div>
            <span className="eyebrow">ADMIN MANAGEMENT</span>
            <h2>Create Faculty Account</h2>
          </div>
        </div>

        <form className="upload-form" onSubmit={handleCreateFaculty}>
          <div className="form-row-grid">
            <div className="form-group">
              <label>Full Name</label>
              <input
                type="text"
                placeholder="Dr. Ada Lovelace"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                minLength={2}
                required
              />
            </div>

            <div className="form-group">
              <label>Email</label>
              <input
                type="email"
                placeholder="faculty@campus.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>Temporary Password (min 8 chars)</label>
              <input
                type="password"
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>

            <div className="form-group">
              <label>Department</label>
              <input
                type="text"
                placeholder="Computer Science"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                required
              />
            </div>
          </div>

          <button className="ask-button" type="submit" disabled={submitting}>
            <UserPlus size={16} />
            {submitting ? "Creating..." : "Create Faculty"}
          </button>
        </form>
      </div>

      <div className="panel-card">
        <div className="panel-header-row">
          <div>
            <span className="eyebrow">REGISTERED ACCOUNTS</span>
            <h2>All Users ({users.length})</h2>
          </div>
        </div>

        <div className="users-table-wrap">
          <table className="users-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Department</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = u.id === currentUser.id;
                return (
                  <tr key={u.id}>
                    <td>{u.full_name}</td>
                    <td>{u.email}</td>
                    <td>
                      <select
                        value={u.role}
                        disabled={isSelf}
                        onChange={(e) => handleRoleChange(u.id, e.target.value)}
                      >
                        <option value="student">student</option>
                        <option value="faculty">faculty</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="text"
                        defaultValue={u.department}
                        onBlur={(e) => {
                          if (e.target.value.trim() !== u.department) {
                            handleDepartmentChange(u.id, e.target.value);
                          }
                        }}
                      />
                    </td>
                    <td>
                      <span
                        className={
                          u.is_active ? "status-badge active" : "status-badge"
                        }
                      >
                        {u.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="secondary-btn"
                        disabled={isSelf}
                        onClick={() => handleToggleStatus(u)}
                      >
                        {u.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
