import "./App.css";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import {
  LayoutDashboard,
  MessageSquare,
  BookOpen,
  CalendarDays,
  BriefcaseBusiness,
  FileText,
  Settings,
  Bell,
  ArrowUpRight,
  Sparkles,
  GraduationCap,
  Clock3,
  ShieldCheck,
  Plus,
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  UserRound,
  ArrowRight,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Users
} from "lucide-react";

import { API_BASE, apiFetch, getErrorMessage } from "./api";
import type {
  CampusDocument,
  ChatAskResponse,
  ChatMessageItem,
  ConversationSummary,
  User
} from "./api";
import { ChatPanel } from "./components/ChatPanel";
import { DocumentsPanel } from "./components/DocumentsPanel";
import { AdminUsersPanel } from "./components/AdminUsersPanel";

interface Notice {
  type: "success" | "error";
  text: string;
}

const quickLinks = [
  {
    icon: BookOpen,
    title: "Academic Resources",
    description: "Find syllabi, study materials and course information.",
    color: "blue"
  },
  {
    icon: CalendarDays,
    title: "Examination Schedule",
    description: "Check examination dates and academic calendars.",
    color: "purple"
  },
  {
    icon: BriefcaseBusiness,
    title: "Placement Updates",
    description: "Explore companies and placement opportunities.",
    color: "orange"
  }
];

function App() {
  const [user, setUser] = useState<User | null>(null);

  const [view, setView] = useState<"login" | "register">("login");
  const [activeTab, setActiveTab] = useState<
    "dashboard" | "assistant" | "resources" | "admin"
  >("dashboard");
  const [docCategoryFilter, setDocCategoryFilter] = useState<string>("All");

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [documents, setDocuments] = useState<CampusDocument[]>([]);
  const [adminUsers, setAdminUsers] = useState<User[]>([]);

  const [quickQuestion, setQuickQuestion] = useState("");
  const [quickAsking, setQuickAsking] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const [token, setToken] = useState<string | null>(
    () => sessionStorage.getItem("campusai_token")
  );

  const [checkingSession, setCheckingSession] = useState(true);
  const [loading, setLoading] = useState(false);

  const [notice, setNotice] = useState<Notice | null>(null);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Restore authenticated session
  useEffect(() => {
    let active = true;

    async function restoreSession() {
      if (!token) {
        setCheckingSession(false);
        return;
      }

      try {
        const response = await fetch(`${API_BASE}/api/auth/me`, {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        if (!response.ok) {
          throw new Error("Session expired. Please log in again.");
        }

        const profile: User = await response.json();

        if (active) {
          setUser(profile);
        }
      } catch {
        sessionStorage.removeItem("campusai_token");

        if (active) {
          setToken(null);
          setUser(null);
          setNotice({
            type: "error",
            text: "Your session expired. Please log in again."
          });
        }
      } finally {
        if (active) {
          setCheckingSession(false);
        }
      }
    }

    restoreSession();

    return () => {
      active = false;
    };
  }, [token]);

  async function refreshConversations(authToken: string) {
    try {
      const data = await apiFetch<ConversationSummary[]>(
        "/api/chat/conversations",
        authToken
      );
      setConversations(data);
    } catch {
      // Keep UI resilient if history fails to load
    }
  }

  async function refreshDocuments(authToken: string) {
    try {
      const data = await apiFetch<CampusDocument[]>("/api/documents", authToken);
      setDocuments(data);
    } catch {
      // Keep UI resilient
    }
  }

  async function refreshAdminUsers(authToken: string, role: string) {
    if (role !== "admin") return;
    try {
      const data = await apiFetch<User[]>("/api/admin/users", authToken);
      setAdminUsers(data);
    } catch {
      // Keep UI resilient
    }
  }

  useEffect(() => {
    if (!token || !user) return;
    refreshConversations(token);
    refreshDocuments(token);
    refreshAdminUsers(token, user.role);
  }, [token, user]);

  async function handleSelectConversation(conversationId: number | null) {
    setActiveConversationId(conversationId);
    if (conversationId === null || !token) {
      setChatMessages([]);
      return;
    }
    try {
      const msgs = await apiFetch<ChatMessageItem[]>(
        `/api/chat/conversations/${conversationId}/messages`,
        token
      );
      setChatMessages(msgs);
    } catch (err) {
      setDashboardError(
        err instanceof Error ? err.message : "Unable to load messages."
      );
    }
  }

  async function handleQuickAsk(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = quickQuestion.trim();
    if (!token || trimmed.length < 2 || quickAsking) return;

    setDashboardError(null);
    setQuickAsking(true);
    try {
      const result = await apiFetch<ChatAskResponse>("/api/chat/ask", token, {
        method: "POST",
        body: JSON.stringify({ question: trimmed, top_k: 4 })
      });
      setQuickQuestion("");
      setActiveConversationId(result.conversation_id);
      setChatMessages([
        {
          id: Date.now(),
          role: "user",
          content: trimmed,
          citations: [],
          model_used: "user"
        },
        {
          id: Date.now() + 1,
          role: "assistant",
          content: result.answer,
          citations: result.citations,
          model_used: result.model_used
        }
      ]);
      setActiveTab("assistant");
      refreshConversations(token);
    } catch (err) {
      setDashboardError(
        err instanceof Error ? err.message : "Failed to query CampusAI."
      );
    } finally {
      setQuickAsking(false);
    }
  }

  // Student registration
  async function handleRegister(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setNotice(null);

    if (password !== confirmPassword) {
      setNotice({
        type: "error",
        text: "Passwords do not match."
      });
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(`${API_BASE}/api/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password
        })
      });

      if (!response.ok) {
        throw new Error(await getErrorMessage(response));
      }

      setNotice({
        type: "success",
        text: "Account created successfully! Please log in."
      });

      setView("login");
      setPassword("");
      setConfirmPassword("");
      setFullName("");

    } catch (error) {
      setNotice({
        type: "error",
        text: error instanceof Error
          ? error.message
          : "Registration failed."
      });
    } finally {
      setLoading(false);
    }
  }

  // Student login
  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setNotice(null);
    setLoading(true);

    try {
      const formData = new URLSearchParams();

      formData.append("username", email.trim().toLowerCase());
      formData.append("password", password);

      const response = await fetch(`${API_BASE}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: formData.toString()
      });

      if (!response.ok) {
        throw new Error(await getErrorMessage(response));
      }

      const data = await response.json();

      sessionStorage.setItem("campusai_token", data.access_token);
      setToken(data.access_token);

      // Fetch actual user profile
      const profileResponse = await fetch(`${API_BASE}/api/auth/me`, {
        headers: {
          Authorization: `Bearer ${data.access_token}`
        }
      });

      if (!profileResponse.ok) {
        sessionStorage.removeItem("campusai_token");
        throw new Error("Unable to retrieve your profile.");
      }

      const profile: User = await profileResponse.json();

      setUser(profile);
      setPassword("");
      setEmail("");

    } catch (error) {
      setNotice({
        type: "error",
        text: error instanceof Error
          ? error.message
          : "Login failed. Please try again."
      });
    } finally {
      setLoading(false);
    }
  }

  // Logout
  function handleLogout() {
    sessionStorage.removeItem("campusai_token");

    setToken(null);
    setUser(null);
    setView("login");
    setActiveTab("dashboard");
    setConversations([]);
    setActiveConversationId(null);
    setChatMessages([]);
    setDocuments([]);
    setAdminUsers([]);

    setPassword("");
    setEmail("");

    setNotice({
      type: "success",
      text: "You have logged out successfully."
    });
  }

  function switchView(nextView: "login" | "register") {
    setView(nextView);
    setNotice(null);
    setPassword("");
    setConfirmPassword("");
  }

  const initials = user?.full_name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "ST";

  if (checkingSession) {
    return (
      <div className="loading-screen">
        <div className="loading-logo">
          <GraduationCap size={30} />
        </div>
        <div className="loading-spinner" />
        <p>Preparing your CampusAI workspace...</p>
      </div>
    );
  }

  // AUTHENTICATION SCREEN
  if (!user) {
    return (
      <div className="auth-page">
        <div className="auth-shell">

          {/* LEFT SHOWCASE */}
          <section className="auth-showcase">

            <div className="auth-brand">
              <div className="auth-brand-icon">
                <GraduationCap size={25} />
              </div>

              <div>
                <h2>CampusAI</h2>
                <span>SMART CAMPUS ASSISTANT</span>
              </div>
            </div>

            <div className="showcase-content">
              <div className="showcase-tag">
                <Sparkles size={14} />
                YOUR CAMPUS, CONNECTED
              </div>

              <h1>
                Your campus.
                <br />
                Your knowledge.
                <br />
                <span>One intelligent space.</span>
              </h1>

              <p>
                Discover a smarter way to access academic
                resources, campus information and opportunities.
                Everything you need, all in one place.
              </p>

              <div className="showcase-features">
                <div>
                  <ShieldCheck size={19} />
                  <span>Secure information access</span>
                </div>

                <div>
                  <Sparkles size={19} />
                  <span>AI-powered campus assistance</span>
                </div>

                <div>
                  <BookOpen size={19} />
                  <span>Your academic resources, connected</span>
                </div>
              </div>
            </div>

            <div className="showcase-bottom">
              <div className="showcase-decoration">
                <GraduationCap size={66} />
                <Sparkles className="decoration-sparkle" size={23} />
              </div>

              <span>© 2026 CampusAI · Smart information. Secure access.</span>
            </div>

          </section>

          {/* RIGHT AUTH FORM */}
          <section className="auth-panel">

            <div className="auth-panel-top">
              <span className="auth-mobile-brand">
                <GraduationCap size={20} /> CampusAI
              </span>

              <span className="secure-label">
                <ShieldCheck size={15} />
                SECURE ACCESS
              </span>
            </div>

            <div className="auth-form-container">

              <div className="auth-heading">
                <div className="auth-heading-icon">
                  {view === "login"
                    ? <LockKeyhole size={23} />
                    : <UserRound size={23} />
                  }
                </div>

                <span className="eyebrow">
                  {view === "login"
                    ? "WELCOME BACK"
                    : "JOIN CAMPUSAI"
                  }
                </span>

                <h2>
                  {view === "login"
                    ? "Welcome back."
                    : "Create your account."
                  }
                </h2>

                <p>
                  {view === "login"
                    ? "Sign in to continue your campus journey."
                    : "Start exploring your smarter campus today."
                  }
                </p>
              </div>

              <div className="auth-tabs">
                <button
                  type="button"
                  className={view === "login" ? "auth-tab active" : "auth-tab"}
                  onClick={() => switchView("login")}
                >
                  Sign in
                </button>

                <button
                  type="button"
                  className={view === "register" ? "auth-tab active" : "auth-tab"}
                  onClick={() => switchView("register")}
                >
                  Create account
                </button>
              </div>

              {notice && (
                <div className={`auth-notice ${notice.type}`}>
                  {notice.type === "success"
                    ? <CheckCircle2 size={18} />
                    : <AlertCircle size={18} />
                  }
                  <span>{notice.text}</span>
                </div>
              )}

              <form
                className="auth-form"
                onSubmit={view === "login" ? handleLogin : handleRegister}
              >

                {view === "register" && (
                  <div className="form-group">
                    <label htmlFor="fullName">Full name</label>

                    <div className="input-wrapper">
                      <UserRound size={18} />

                      <input
                        id="fullName"
                        type="text"
                        placeholder="Enter your full name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        minLength={2}
                        maxLength={100}
                        autoComplete="name"
                        required
                      />
                    </div>
                  </div>
                )}

                <div className="form-group">
                  <label htmlFor="email">College email address</label>

                  <div className="input-wrapper">
                    <Mail size={18} />

                    <input
                      id="email"
                      type="email"
                      placeholder="Enter your email address"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      required
                    />
                  </div>
                </div>

                <div className="form-group">
                  <div className="label-row">
                    <label htmlFor="password">Password</label>

                    {view === "login" && (
                      <span className="password-hint">
                        Secure sign in
                      </span>
                    )}
                  </div>

                  <div className="input-wrapper">
                    <LockKeyhole size={18} />

                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      minLength={8}
                      maxLength={128}
                      autoComplete={
                        view === "login"
                          ? "current-password"
                          : "new-password"
                      }
                      required
                    />

                    <button
                      type="button"
                      className="password-toggle"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword(!showPassword)}
                    >
                      {showPassword
                        ? <EyeOff size={18} />
                        : <Eye size={18} />
                      }
                    </button>
                  </div>

                  {view === "register" && (
                    <span className="field-hint">
                      Use at least 8 characters.
                    </span>
                  )}
                </div>

                {view === "register" && (
                  <div className="form-group">
                    <label htmlFor="confirmPassword">
                      Confirm password
                    </label>

                    <div className="input-wrapper">
                      <LockKeyhole size={18} />

                      <input
                        id="confirmPassword"
                        type={showConfirmPassword ? "text" : "password"}
                        placeholder="Re-enter your password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        autoComplete="new-password"
                        required
                      />

                      <button
                        type="button"
                        className="password-toggle"
                        aria-label={
                          showConfirmPassword
                            ? "Hide password"
                            : "Show password"
                        }
                        onClick={() =>
                          setShowConfirmPassword(!showConfirmPassword)
                        }
                      >
                        {showConfirmPassword
                          ? <EyeOff size={18} />
                          : <Eye size={18} />
                        }
                      </button>
                    </div>
                  </div>
                )}

                {view === "login" && (
                  <div className="remember-row">
                    <span>
                      <ShieldCheck size={15} />
                      Your account is protected
                    </span>
                  </div>
                )}

                <button
                  className="auth-submit"
                  type="submit"
                  disabled={loading}
                >
                  {loading
                    ? "Please wait..."
                    : view === "login"
                      ? "Sign in to CampusAI"
                      : "Create student account"
                  }

                  {!loading && <ArrowRight size={18} />}
                </button>

              </form>

              <div className="auth-switch">
                {view === "login" ? (
                  <>
                    New to CampusAI?
                    <button onClick={() => switchView("register")}>
                      Create an account
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?
                    <button onClick={() => switchView("login")}>
                      Sign in
                    </button>
                  </>
                )}
              </div>

              <div className="auth-security-note">
                <ShieldCheck size={16} />
                Your credentials are securely processed by CampusAI.
              </div>

            </div>

            <div className="auth-footer">
              <span>© 2026 CampusAI</span>
              <span>Smart information. Secure access.</span>
            </div>

          </section>
        </div>
      </div>
    );
  }

  // AUTHENTICATED DASHBOARD
  return (
    <div className="app-layout">

      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <GraduationCap size={23} />
          </div>

          <div>
            <h2>CampusAI</h2>
            <span>SMART CAMPUS ASSISTANT</span>
          </div>
        </div>

        <div className="nav-section">
          <p className="nav-label">WORKSPACE</p>

          <button
            type="button"
            className={activeTab === "dashboard" ? "nav-item active" : "nav-item"}
            onClick={() => setActiveTab("dashboard")}
          >
            <LayoutDashboard size={19} />
            Dashboard
          </button>

          <button
            type="button"
            className={activeTab === "assistant" ? "nav-item active" : "nav-item"}
            onClick={() => setActiveTab("assistant")}
          >
            <MessageSquare size={19} />
            AI Assistant
          </button>

          <button
            type="button"
            className={
              activeTab === "resources" && docCategoryFilter === "All"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={() => {
              setDocCategoryFilter("All");
              setActiveTab("resources");
            }}
          >
            <BookOpen size={19} />
            Resources
          </button>

          <button
            type="button"
            className={
              activeTab === "resources" && docCategoryFilter === "Examinations"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={() => {
              setDocCategoryFilter("Examinations");
              setActiveTab("resources");
            }}
          >
            <CalendarDays size={19} />
            Academic Calendar
          </button>

          <button
            type="button"
            className={
              activeTab === "resources" && docCategoryFilter === "Placements"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={() => {
              setDocCategoryFilter("Placements");
              setActiveTab("resources");
            }}
          >
            <BriefcaseBusiness size={19} />
            Placements
          </button>

          {user.role === "admin" && (
            <button
              type="button"
              className={activeTab === "admin" ? "nav-item active" : "nav-item"}
              onClick={() => setActiveTab("admin")}
            >
              <Users size={19} />
              User Management
            </button>
          )}
        </div>

        <div className="sidebar-bottom">
          <div className="security-card">
            <ShieldCheck size={20} />

            <div>
              <strong>Secure Campus</strong>
              <span>Protected information access</span>
            </div>
          </div>

          <a className="nav-item">
            <Settings size={19} />
            Settings
          </a>

          <div className="profile">
            <div className="avatar">{initials}</div>

            <div className="profile-info">
              <strong>{user.full_name}</strong>
              <span>
                {user.role.charAt(0).toUpperCase() + user.role.slice(1)}
                {" · "}
                {user.department}
              </span>
            </div>
          </div>

          <button className="nav-item logout-item" onClick={handleLogout}>
            <LogOut size={19} />
            Sign out
          </button>
        </div>
      </aside>

      <main className="main-content">

        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span>{" "}
            {activeTab === "dashboard"
              ? "Dashboard"
              : activeTab === "assistant"
                ? "AI Assistant"
                : activeTab === "resources"
                  ? "Resources"
                  : "User Management"}
          </div>

          <div className="top-actions">
            <button
              className="icon-button"
              aria-label="Notifications"
              onClick={() => setActiveTab("assistant")}
            >
              <Bell size={19} />
              <span className="notification-dot" />
            </button>

            <div className="top-avatar">{initials}</div>
          </div>
        </header>

        <section className="dashboard-content">
          {dashboardError && (
            <div className="inline-alert error">
              <AlertCircle size={16} />
              <span>{dashboardError}</span>
            </div>
          )}

          {activeTab === "assistant" && token && (
            <ChatPanel
              token={token}
              conversations={conversations}
              activeConversationId={activeConversationId}
              messages={chatMessages}
              onSelectConversation={handleSelectConversation}
              onConversationsChanged={() => refreshConversations(token)}
              onMessagesUpdated={(convId, nextMessages) => {
                setActiveConversationId(convId);
                setChatMessages(nextMessages);
              }}
            />
          )}

          {activeTab === "resources" && token && (
            <DocumentsPanel
              token={token}
              user={user}
              documents={documents}
              categoryFilter={docCategoryFilter}
              onCategoryFilterChange={setDocCategoryFilter}
              onDocumentsChanged={() => refreshDocuments(token)}
            />
          )}

          {activeTab === "admin" && user.role === "admin" && token && (
            <AdminUsersPanel
              token={token}
              currentUser={user}
              users={adminUsers}
              onUsersChanged={() => refreshAdminUsers(token, user.role)}
            />
          )}

          {activeTab === "dashboard" && (
            <>
              <div className="welcome-section">
                <div>
                  <div className="welcome-tag">
                    <Sparkles size={14} />
                    YOUR CAMPUS, CONNECTED
                  </div>

                  <h1>
                    Welcome back,
                    <br />
                    <span>{user.full_name.split(" ")[0]}.</span>
                  </h1>

                  <p>
                    Everything you need for your academic journey,
                    <br className="desktop-break" />
                    brought together in one intelligent workspace.
                  </p>
                </div>

                <div className="welcome-art">
                  <div className="art-circle">
                    <GraduationCap size={65} />
                  </div>

                  <div className="art-badge">
                    <Sparkles size={16} />
                    AI Powered
                  </div>
                </div>
              </div>

              <section className="assistant-section">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">CAMPUS INTELLIGENCE</span>
                    <h2>Ask CampusAI anything.</h2>
                    <p>Find answers from your authorized college resources.</p>
                  </div>
                </div>

                <form className="search-panel" onSubmit={handleQuickAsk}>
                  <div className="search-icon">
                    <Sparkles size={21} />
                  </div>

                  <input
                    type="text"
                    placeholder="Ask about academics, examinations, placements..."
                    aria-label="Ask CampusAI"
                    value={quickQuestion}
                    onChange={(e) => setQuickQuestion(e.target.value)}
                    minLength={2}
                    maxLength={1000}
                    required
                  />

                  <button className="ask-button" type="submit" disabled={quickAsking}>
                    {quickAsking ? "Asking..." : "Ask AI"} <ArrowUpRight size={17} />
                  </button>

                  <div className="search-footer">
                    <span>
                      <ShieldCheck size={14} />
                      Role-protected information
                    </span>

                    <span>Powered by RAG intelligence</span>
                  </div>
                </form>
              </section>

              <section className="quick-section">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">EXPLORE YOUR CAMPUS</span>
                    <h2>Quick access</h2>
                  </div>

                  <button
                    className="view-all"
                    type="button"
                    onClick={() => {
                      setDocCategoryFilter("All");
                      setActiveTab("resources");
                    }}
                  >
                    View all <ArrowUpRight size={15} />
                  </button>
                </div>

                <div className="quick-grid">
                  {quickLinks.map((item) => {
                    const Icon = item.icon;
                    const targetCategory =
                      item.title === "Academic Resources"
                        ? "Academics"
                        : item.title === "Examination Schedule"
                          ? "Examinations"
                          : "Placements";

                    return (
                      <article
                        className="quick-card"
                        key={item.title}
                        onClick={() => {
                          setDocCategoryFilter(targetCategory);
                          setActiveTab("resources");
                        }}
                      >
                        <div className={`quick-icon ${item.color}`}>
                          <Icon size={22} />
                        </div>

                        <h3>{item.title}</h3>
                        <p>{item.description}</p>

                        <div className="card-arrow">
                          Explore <ArrowUpRight size={15} />
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>

              <section className="bottom-section">
                <div className="activity-card">
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">YOUR WORKSPACE</span>
                      <h2>Recent activity</h2>
                    </div>

                    <Clock3 size={19} />
                  </div>

                  {conversations.length === 0 ? (
                    <div className="empty-activity">
                      <div className="empty-icon">
                        <MessageSquare size={22} />
                      </div>

                      <strong>No conversations yet</strong>
                      <p>Your recent AI conversations will appear here.</p>
                    </div>
                  ) : (
                    <ul className="recent-activity-list">
                      {conversations.slice(0, 4).map((conv) => (
                        <li key={conv.id}>
                          <button
                            type="button"
                            className="recent-activity-item"
                            onClick={() => {
                              handleSelectConversation(conv.id);
                              setActiveTab("assistant");
                            }}
                          >
                            <MessageSquare size={16} />
                            <span>{conv.title}</span>
                            <ArrowUpRight size={15} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="help-card">
                  <div className="help-icon">
                    <FileText size={23} />
                  </div>

                  <span className="eyebrow">NEED SOME HELP?</span>

                  <h3>Everything about your campus, in one place.</h3>

                  <p>
                    Ask questions and get reliable answers
                    from your college knowledge base.
                  </p>

                  <button
                    className="help-button"
                    type="button"
                    onClick={() => setActiveTab("assistant")}
                  >
                    <Plus size={16} /> Start exploring
                  </button>
                </div>
              </section>
            </>
          )}

          <footer className="footer">
            <span>© 2026 CampusAI</span>
            <span>Smart information. Secure access.</span>
          </footer>

        </section>
      </main>
    </div>
  );
}

export default App;
