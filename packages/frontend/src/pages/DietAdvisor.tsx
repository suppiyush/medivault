import { useState, useEffect, useRef } from "react";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../api/client";
import type { RecordListItem } from "../api/client";
import { b64ToBuf, unwrapDEK, decryptText } from "../crypto/crypto";
import profileImg from "../assets/profile.png";
import mascotBg from "../assets/mascot-landing-page.png";
import { mdToSafeHtml } from "../utils/markdown";

const MD_STYLE = `
.md-body p { margin: 0 0 8px; }
.md-body p:last-child { margin-bottom: 0; }
.md-body ul, .md-body ol { margin: 4px 0 8px; padding-left: 20px; }
.md-body li { margin: 2px 0; }
.md-body .md-h { font-weight: 800; margin: 6px 0 4px; }
.md-body strong { font-weight: 800; }
.md-body code { background: #E9F1EC; border: 1px solid #CDE2D2; border-radius: 4px; padding: 0 4px; font-family: 'IBM Plex Mono', monospace; font-size: 12px; }
.md-body a { color: #1B5E4B; font-weight: 700; }
`;

interface DietAdvice {
  eat: Array<{ food: string; reason: string; dailyLimit: string }>;
  avoid: Array<{ food: string; reason: string }>;
  summary: string;
}

type Role = "system" | "ai" | "user";
interface Msg {
  id: string;
  role: Role;
  text: string;
}

let counter = 0;
const mkId = () => `m${++counter}`;

function recLabel(r: RecordListItem) {
  return r.fileName?.replace(/\.[^.]+$/, "").replace(/_/g, " ") ?? r.doctorName ?? r.recordType.replace("_", " ");
}

function fmtAdvice(r: RecordListItem, a: DietAdvice): string {
  const lines: string[] = [`🥗 Diet advice from your ${recLabel(r)}:`, ""];
  if (a.summary) lines.push(a.summary, "");
  if (a.eat.length) lines.push("Eat more of: " + a.eat.map((x) => x.food).join(", "));
  if (a.avoid.length) lines.push("Limit or avoid: " + a.avoid.map((x) => x.food).join(", "));
  return lines.join("\n").trim();
}

/* ── Message bubble ─────────────────────────────────────────────────────── */
function Bubble({ m }: { m: Msg }) {
  if (m.role === "system") {
    return (
      <div style={{ display: "flex", justifyContent: "center", margin: "6px 0" }}>
        <span
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            color: "#7C7B6E",
            background: "#F2EDE0",
            border: "1px solid #ECE6D6",
            borderRadius: 999,
            padding: "5px 14px",
          }}
        >
          {m.text}
        </span>
      </div>
    );
  }
  const isUser = m.role === "user";
  return (
    <div style={{ display: "flex", justifyContent: isUser ? "flex-end" : "flex-start", gap: 10 }}>
      {!isUser && (
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: "50%",
            background: "#E3EDE6",
            border: "1px solid #CDE2D2",
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            marginTop: 2,
          }}
        >
          <img src={profileImg} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      )}
      <div
        className={isUser ? undefined : "md-body"}
        style={{
          maxWidth: "76%",
          padding: "11px 15px",
          borderRadius: 14,
          fontSize: 13.5,
          lineHeight: 1.6,
          whiteSpace: isUser ? "pre-wrap" : "normal",
          background: isUser ? "#1B5E4B" : "#F4FAF7",
          color: isUser ? "#FCFAF5" : "#33332B",
          border: isUser ? "none" : "1px solid #CDE2D2",
          borderBottomRightRadius: isUser ? 4 : 14,
          borderBottomLeftRadius: isUser ? 14 : 4,
        }}
        {...(isUser ? {} : { dangerouslySetInnerHTML: { __html: mdToSafeHtml(m.text) } })}
      >
        {isUser ? m.text : undefined}
      </div>
    </div>
  );
}

/* ── Page ───────────────────────────────────────────────────────────────── */
export default function DietAdvisor() {
  const { profile, privateKey } = useAuth();

  const [records, setRecords] = useState<RecordListItem[]>([]);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingCtx, setLoadingCtx] = useState(false);
  const [contextLoaded, setContextLoaded] = useState(false);
  const contextRef = useRef("");
  const scrollRef = useRef<HTMLDivElement>(null);

  // Load record list + opening system message
  useEffect(() => {
    if (!profile) return;
    api.records
      .list(profile.id)
      .then((rs) => {
        setRecords(rs);
        const n = rs.filter((r) => r.hasAnalysis).length;
        setMessages([
          {
            id: mkId(),
            role: "system",
            text:
              n > 0
                ? `Using context from ${n} analysed report${n !== 1 ? "s" : ""}`
                : "No analysed reports yet — answers will be general",
          },
        ]);
      })
      .catch(() => {});
  }, [profile]);

  // Auto-load context once the key is available (silently restored after login)
  useEffect(() => {
    if (privateKey && records.length > 0 && !contextLoaded && !loadingCtx) {
      loadContext();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [privateKey, records]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loadingCtx, sending]);

  async function loadContext() {
    if (!privateKey) return;
    setLoadingCtx(true);
    try {
      const parts: string[] = [];
      const adviceMsgs: Msg[] = [];
      for (const r of records) {
        if (!r.hasAnalysis && !r.hasDietAdvice) continue;
        let dek: CryptoKey;
        try {
          dek = await unwrapDEK(b64ToBuf(r.wrappedDek), privateKey);
        } catch {
          continue;
        }

        if (r.hasAnalysis) {
          try {
            const enc = await api.records.getSummary(r.id);
            const iv = new Uint8Array(b64ToBuf(enc.iv));
            const pat = await decryptText(b64ToBuf(enc.encryptedPatientSummary), iv, dek);
            parts.push(`Report — ${recLabel(r)}:\n${pat}`);
          } catch {
            /* skip */
          }
        }
        if (r.hasDietAdvice) {
          try {
            const enc = await api.records.getDietAdvice(r.id);
            const iv = new Uint8Array(b64ToBuf(enc.iv));
            const txt = await decryptText(b64ToBuf(enc.encryptedRecommendation), iv, dek);
            const advice = JSON.parse(txt) as DietAdvice;
            parts.push(`Saved diet advice for ${recLabel(r)}: ${advice.summary}`);
            adviceMsgs.push({ id: mkId(), role: "ai", text: fmtAdvice(r, advice) });
          } catch {
            /* skip */
          }
        }
      }
      contextRef.current = parts.join("\n\n");

      const intro: Msg = {
        id: mkId(),
        role: "ai",
        text: `Hi${profile ? " " + profile.name.split(" ")[0] : ""}! I've reviewed your reports. Here's the diet guidance on file, and you can ask me anything about your nutrition below.`,
      };
      setMessages((prev) => [...prev, intro, ...adviceMsgs]);
      setContextLoaded(true);
    } finally {
      setLoadingCtx(false);
    }
  }

  async function handleSend() {
    const q = input.trim();
    if (!q || sending) return;
    setInput("");
    setMessages((prev) => [...prev, { id: mkId(), role: "user", text: q }]);
    if (!contextLoaded) await loadContext();
    setSending(true);
    const history = messages
      .filter((m) => m.role === "user" || m.role === "ai")
      .slice(-6)
      .map((m) => ({ role: m.role === "ai" ? ("assistant" as const) : ("user" as const), content: m.text }));
    try {
      const res = await api.records.dietChat({ question: q, context: contextRef.current, history });
      setMessages((prev) => [...prev, { id: mkId(), role: "ai", text: res.reply }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: mkId(), role: "ai", text: "Sorry, I couldn't get a response just now. Please try again." },
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div style={{ position: "relative", display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      <style>{MD_STYLE}</style>
      {/* Large decorative mascot in the background, to the side of the chat */}
      <img
        src={mascotBg}
        alt=""
        aria-hidden="true"
        style={{
          position: "absolute",
          right: "max(8px, 4vw)",
          bottom: 0,
          width: "min(46vh, 420px)",
          maxWidth: "40%",
          // opacity: 0.12,
          objectFit: "contain",
          pointerEvents: "none",
          userSelect: "none",
          zIndex: 0,
        }}
      />
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 5,
          background: "rgba(233,227,214,0.82)",
          backdropFilter: "blur(8px)",
          borderBottom: "1px solid #E7E0D0",
          padding: "18px 32px",
          display: "flex",
          alignItems: "center",
          gap: 20,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 25, fontWeight: 600, color: "#1E1F1A", fontFamily: "'Newsreader', serif" }}>
            AI Advisor
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#7C7B6E" }}>
            Chat with AI using context from all your reports
          </p>
        </div>
      </header>

      {/* Messages */}
      <div
        ref={scrollRef}
        style={{ position: "relative", zIndex: 1, flex: 1, minHeight: 0, overflowY: "auto", padding: "24px 32px" }}
      >
        <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 }}>
          {messages.map((m) => (
            <Bubble key={m.id} m={m} />
          ))}

          {loadingCtx && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: "#A8A595",
                fontSize: 12.5,
                justifyContent: "center",
                padding: "8px 0",
              }}
            >
              <span className="spinner" /> Reading your reports…
            </div>
          )}

          {sending && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: "#A8A595",
                fontSize: 12.5,
                paddingLeft: 40,
              }}
            >
              <span className="spinner" /> Thinking…
            </div>
          )}
        </div>
      </div>

      {/* Composer — pinned, transparent bar with a floating pill */}
      <div
        style={{ position: "relative", zIndex: 1, flexShrink: 0, background: "transparent", padding: "10px 32px 16px" }}
      >
        <div
          style={{
            maxWidth: 720,
            margin: "0 auto",
            display: "flex",
            gap: 8,
            alignItems: "flex-end",
            background: "#FCFAF5",
            border: "1px solid #E7E0D0",
            borderRadius: 16,
            padding: "6px 6px 6px 16px",
            boxShadow: "0 6px 20px -8px rgba(40,34,18,0.22)",
          }}
        >
          <textarea
            rows={1}
            placeholder="Ask about your diet… e.g. “What should I eat for my cholesterol?”"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            style={{
              flex: 1,
              resize: "none",
              border: "none",
              outline: "none",
              background: "transparent",
              fontFamily: "inherit",
              fontSize: 13.5,
              color: "#33332B",
              lineHeight: 1.5,
              minHeight: 24,
              maxHeight: 120,
              padding: "8px 0",
            }}
          />
          <button
            onClick={handleSend}
            disabled={sending || !input.trim()}
            className="btn-primary"
            style={{ flexShrink: 0, width: 38, height: 38, padding: 0, justifyContent: "center", borderRadius: 11 }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 18 18"
              fill="none"
              stroke="#FCFAF5"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15.5 9L3 3.5 5 9l-2 5.5z" />
              <path d="M5 9h10.5" />
            </svg>
          </button>
        </div>
        <p
          style={{
            maxWidth: 720,
            margin: "8px auto 0",
            textAlign: "center",
            fontFamily: "'IBM Plex Mono', monospace",
            fontSize: 10,
            color: "#A8A595",
          }}
        >
          AI-generated guidance only. Consult a registered dietitian before making dietary changes.
        </p>
      </div>
    </div>
  );
}
