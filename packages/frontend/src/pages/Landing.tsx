import { useNavigate } from "react-router-dom";
import logoSrc from "../assets/logo.png";
import mascotLanding from "../assets/mascot-landing-page.png";

const FEATURES = [
  {
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 18 18"
        fill="none"
        stroke="#FCFAF5"
        strokeWidth="1.7"
        strokeLinecap="round"
      >
        <rect x="4" y="8" width="10" height="8" rx="1.5" />
        <path d="M6 8V5.5a3 3 0 016 0V8" />
      </svg>
    ),
    title: "Zero-Knowledge Encryption",
    desc: "Files are encrypted with AES-256-GCM in your browser before upload. We store only ciphertext — impossible to read even under compulsion.",
  },
  {
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 18 18"
        fill="none"
        stroke="#FCFAF5"
        strokeWidth="1.7"
        strokeLinecap="round"
      >
        <circle cx="6" cy="6.5" r="2.5" />
        <circle cx="12.5" cy="7.5" r="2" />
        <path d="M2 15c0-2.5 1.8-4 4-4s4 1.5 4 4M10.5 14.5c0-1.8 1-3 2.5-3s2.5 1 2.5 2.5" />
      </svg>
    ),
    title: "Family Health Sharing",
    desc: "Share records by re-wrapping encryption keys — the file itself is never re-encrypted. Revoke access instantly by deleting a key row.",
  },
  {
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 18 18"
        fill="none"
        stroke="#FCFAF5"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 2.5l1.6 3.9 3.9 1.6-3.9 1.6L9 13.5 7.4 9.6 3.5 8l3.9-1.6z" />
      </svg>
    ),
    title: "Local AI Analysis",
    desc: "Powered by your own fine-tuned model running on Ollama. Doctor + patient summaries generated privately — nothing leaves your server.",
  },
  {
    icon: (
      <svg
        width="20"
        height="20"
        viewBox="0 0 18 18"
        fill="none"
        stroke="#FCFAF5"
        strokeWidth="1.7"
        strokeLinecap="round"
      >
        <circle cx="9" cy="10" r="5.5" />
        <path d="M9 4.5C8 2.5 10 1.5 11 2.5" />
      </svg>
    ),
    title: "Personalized Diet Advice",
    desc: "WHO-guideline cross-referenced recommendations with a focus on Indian foods, recalculated every time you upload a new report.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Sign up & generate keys",
    desc: "RSA-2048 keypair generated in your browser. Password never sent to our server in a recoverable form.",
  },
  {
    n: "02",
    title: "Upload your records",
    desc: "Drag & drop PDFs or images. AES-256-GCM encryption runs locally before bytes hit the network.",
  },
  {
    n: "03",
    title: "Analyze & share",
    desc: "Trigger AI analysis on demand. Share with family in one click — all with cryptographic access control.",
  },
];

export default function Landing() {
  const navigate = useNavigate();

  return (
    <div style={{ minHeight: "100vh", background: "#E9E3D6", color: "#33332B" }}>
      <style>{`@keyframes mv-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-14px); } }`}</style>
      {/* ── Nav ───────────────────────────────────────────────────────── */}
      <nav
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "20px 48px",
          borderBottom: "1px solid #E7E0D0",
          background: "rgba(233,227,214,0.85)",
          backdropFilter: "blur(8px)",
          position: "sticky",
          top: 0,
          zIndex: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
          <img
            src={logoSrc}
            alt="MediVault logo"
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              objectFit: "contain",
            }}
          />
          <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.1 }}>
            <span style={{ fontSize: 18, fontWeight: 600, color: "#1E1F1A", fontFamily: "'Newsreader', serif" }}>
              MediVault
            </span>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button onClick={() => navigate("/login")} className="btn-ghost" style={{ fontSize: 13.5 }}>
            Sign in
          </button>
          <button onClick={() => navigate("/register")} className="btn-primary">
            Get started →
          </button>
        </div>
      </nav>

      {/* ── Hero ──────────────────────────────────────────────────────── */}
      <section
        style={{
          maxWidth: 1140,
          margin: "0 auto",
          padding: "72px 40px 64px",
          display: "flex",
          alignItems: "center",
          gap: 48,
          flexWrap: "wrap",
        }}
      >
        {/* Text */}
        <div style={{ flex: "1 1 440px", minWidth: 300 }}>
          <h1
            style={{
              fontSize: "clamp(38px, 5.5vw, 60px)",
              fontWeight: 700,
              lineHeight: 1.08,
              color: "#1E1F1A",
              margin: "0 0 22px",
              fontFamily: "'Newsreader', serif",
            }}
          >
            Your health records,
            <br />
            <span style={{ color: "#1B5E4B" }}>finally secure.</span>
          </h1>
          <p style={{ fontSize: 18, color: "#7C7B6E", maxWidth: 520, margin: "0 0 36px", lineHeight: 1.65 }}>
            Store your complete medical history in one place, share it with family, and get AI-powered insights —
            without us ever being able to read a single document.
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <button
              onClick={() => navigate("/register")}
              className="btn-primary"
              style={{ padding: "13px 28px", fontSize: 15, boxShadow: "0 4px 20px rgba(27,94,75,0.35)" }}
            >
              Start for free →
            </button>
            <button
              onClick={() => navigate("/login")}
              className="btn-secondary"
              style={{ padding: "13px 24px", fontSize: 15 }}
            >
              Sign in to your vault
            </button>
          </div>
        </div>

        {/* Mascot */}
        <div
          style={{ flex: "1 1 360px", display: "flex", justifyContent: "center", position: "relative", minWidth: 280 }}
        >
          <div
            style={{
              position: "absolute",
              width: "72%",
              aspectRatio: "1",
              borderRadius: "50%",
              background: "radial-gradient(circle, rgba(46,139,102,0.18), transparent 70%)",
              filter: "blur(8px)",
            }}
          />
          <img
            src={mascotLanding}
            alt="MediVault mascot"
            style={{
              position: "relative",
              zIndex: 1,
              width: "100%",
              maxWidth: 430,
              objectFit: "contain",
              filter: "drop-shadow(0 20px 34px rgba(40,34,18,0.18))",
            }}
          />
        </div>
      </section>

      {/* ── Features ──────────────────────────────────────────────────── */}
      <section style={{ maxWidth: 1100, margin: "0 auto", padding: "48px 40px 64px" }}>
        <div style={{ textAlign: "center", marginBottom: 44 }}>
          <p
            style={{
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: 10,
              fontWeight: 600,
              letterSpacing: "0.18em",
              color: "#A8A595",
              textTransform: "uppercase",
              marginBottom: 12,
            }}
          >
            WHAT MAKES IT DIFFERENT
          </p>
          <h2
            style={{
              margin: 0,
              fontSize: "clamp(24px, 3.5vw, 34px)",
              fontWeight: 700,
              color: "#1E1F1A",
              fontFamily: "'Newsreader', serif",
            }}
          >
            Built for privacy. Designed for real life.
          </h2>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 16 }}>
          {FEATURES.map((f) => (
            <div
              key={f.title}
              style={{
                background: "#FCFAF5",
                border: "1px solid #E7E0D0",
                borderRadius: 16,
                boxShadow: "0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)",
                padding: "22px 22px 20px",
              }}
            >
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 11,
                  background: "#1B5E4B",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 14,
                  boxShadow: "0 2px 6px rgba(27,94,75,0.25)",
                }}
              >
                {f.icon}
              </div>
              <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 700, color: "#1E1F1A" }}>{f.title}</h3>
              <p style={{ margin: 0, fontSize: 13, color: "#7C7B6E", lineHeight: 1.6 }}>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── How it works ──────────────────────────────────────────────── */}
      <section style={{ maxWidth: 1100, margin: "0 auto", padding: "48px 40px 64px" }}>
        <div style={{ textAlign: "center", marginBottom: 44 }}>
          <p
            style={{
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: 10,
              fontWeight: 600,
              letterSpacing: "0.18em",
              color: "#A8A595",
              textTransform: "uppercase",
              marginBottom: 12,
            }}
          >
            HOW IT WORKS
          </p>
          <h2
            style={{
              margin: 0,
              fontSize: "clamp(24px, 3.5vw, 34px)",
              fontWeight: 700,
              color: "#1E1F1A",
              fontFamily: "'Newsreader', serif",
            }}
          >
            Three steps to a secure vault.
          </h2>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 32 }}>
          {STEPS.map((s) => (
            <div key={s.n}>
              <div style={{ fontSize: 56, fontWeight: 800, color: "#1B5E4B", lineHeight: 1, marginBottom: 10 }}>
                {s.n}
              </div>
              <h3 style={{ margin: "0 0 8px", fontSize: 15, fontWeight: 700, color: "#1E1F1A" }}>{s.title}</h3>
              <p style={{ margin: 0, fontSize: 13.5, color: "#7C7B6E", lineHeight: 1.65 }}>{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── CTA ───────────────────────────────────────────────────────── */}
      <section style={{ maxWidth: 1100, margin: "0 auto", padding: "0 40px 72px" }}>
        <div
          style={{
            background: "#FCFAF5",
            border: "1px solid #E7E0D0",
            borderRadius: 20,
            padding: "56px 40px",
            textAlign: "center",
            boxShadow: "0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)",
          }}
        >
          <h2
            style={{
              margin: "0 0 14px",
              fontSize: "clamp(22px, 3vw, 32px)",
              fontWeight: 700,
              color: "#1E1F1A",
              fontFamily: "'Newsreader', serif",
            }}
          >
            Take control of your <span style={{ color: "#1B5E4B" }}>health data.</span>
          </h2>
          <p
            style={{
              margin: "0 0 28px",
              fontSize: 15,
              color: "#7C7B6E",
              maxWidth: 480,
              marginLeft: "auto",
              marginRight: "auto",
            }}
          >
            Join MediVault — where your records belong to you, cryptographically.
          </p>
          <button
            onClick={() => navigate("/register")}
            className="btn-primary"
            style={{ padding: "13px 32px", fontSize: 15, boxShadow: "0 4px 20px rgba(27,94,75,0.35)" }}
          >
            Create your vault →
          </button>
        </div>
      </section>

      {/* ── Footer ────────────────────────────────────────────────────── */}
      <footer style={{ borderTop: "1px solid #E7E0D0", padding: "24px 40px", textAlign: "center" }}>
        <span
          style={{
            fontFamily: "'IBM Plex Mono', monospace",
            fontSize: 10.5,
            color: "#BCB9A8",
            letterSpacing: "0.08em",
          }}
        >
          © 2025 MEDIVAULT — ZERO-KNOWLEDGE HEALTH INTELLIGENCE PLATFORM
        </span>
      </footer>
    </div>
  );
}
