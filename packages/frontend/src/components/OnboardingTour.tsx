import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import mascot from "../assets/mascot.png";

interface TourSlide {
  title: string;
  subtitle: string;
  features: string[];
}

const SLIDES: TourSlide[] = [
  {
    title: "Welcome to MediVault",
    subtitle: "Your private health command center",
    features: [
      "Keep every medical report in one secure place",
      "Encrypted on your device before it's ever uploaded",
      "Your whole history, organised and searchable",
      "Owned entirely by you — no one else can read it",
    ],
  },
  {
    title: "AI Report Analysis",
    subtitle: "Understand what your reports actually mean",
    features: [
      "Plain-language summaries written for patients",
      "Detailed clinical summaries for your doctor",
      "Key lab values and abnormal findings highlighted",
      "Runs locally — your reports stay private",
    ],
  },
  {
    title: "AI Assistant",
    subtitle: "Nutrition guidance from your own reports",
    features: [
      "Chat with an AI that has read your reports",
      "Indian-food focused, WHO-aligned suggestions",
      "Advice based on your latest lab results",
      "Ask follow-up questions, anytime",
    ],
  },
  {
    title: "Family Sharing",
    subtitle: "Care for the people you love",
    features: [
      "Add family with Full or Read-only access",
      "Open a member's health dashboard in a click",
      "Share records securely, revoke anytime",
      "See everyone in a simple family tree",
    ],
  },
  {
    title: "Emergency Card",
    subtitle: "Ready for the moments that matter",
    features: [
      "A concise clinical summary, always on hand",
      "Blood group, conditions, medications, allergies",
      "Built for first responders in an emergency",
      "Generated from your reports automatically",
    ],
  },
];

const CSS = `
@keyframes ot-enter { from { opacity: 0; transform: translateX(22px); } to { opacity: 1; transform: translateX(0); } }
@keyframes ot-rise  { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
@keyframes ot-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-12px); } }
.ot-enter { animation: ot-enter 420ms ease-out both; }
.ot-rise  { animation: ot-rise 400ms ease-out both; }
.ot-float { animation: ot-float 5s ease-in-out infinite; }
.ot-grid  { display: grid; grid-template-columns: 1.05fr 0.95fr; height: 100%; }
.ot-next  { transition: transform 150ms ease, box-shadow 150ms ease; }
.ot-next:hover { transform: translateY(-2px); box-shadow: 0 12px 28px -8px rgba(27,94,75,0.5); }
.ot-skip  { transition: color 150ms ease; }
.ot-skip:hover { color: #4A4A3F; text-decoration: underline; }
@media (max-width: 860px) {
  .ot-grid { grid-template-columns: 1fr; }
  .ot-illus { display: none !important; }
  .ot-left { padding: 28px 24px !important; }
}
@media (prefers-reduced-motion: reduce) {
  .ot-enter, .ot-rise, .ot-float { animation: none !important; }
}
`;

export default function OnboardingTour({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [i, setI] = useState(0);
  const last = i === SLIDES.length - 1;

  const finish = useCallback(() => {
    localStorage.setItem("tourCompleted", "true");
    onClose();
    navigate("/dashboard");
  }, [onClose, navigate]);

  const next = useCallback(() => {
    setI((v) => {
      if (v >= SLIDES.length - 1) {
        finish();
        return v;
      }
      return v + 1;
    });
  }, [finish]);

  const prev = useCallback(() => setI((v) => Math.max(v - 1, 0)), []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight" || e.key === "Enter") next();
      else if (e.key === "ArrowLeft") prev();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, finish]);

  const s = SLIDES[i];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome tour"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        background: "rgba(40,34,18,0.45)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <style>{CSS}</style>
      <div
        style={{
          position: "relative",
          width: "90vw",
          height: "80vh",
          maxWidth: 1080,
          maxHeight: 700,
          minHeight: 460,
          background: "#FCFAF5",
          borderRadius: 28,
          overflow: "hidden",
          boxShadow: "0 40px 100px -30px rgba(40,34,18,0.55)",
          border: "1px solid #E7E0D0",
        }}
      >
        {/* Decorative background */}
        <div
          style={{
            position: "absolute",
            left: -90,
            top: -90,
            width: 380,
            height: 380,
            borderRadius: "50%",
            background: "radial-gradient(circle, rgba(27,94,75,0.16), transparent 70%)",
            filter: "blur(20px)",
            pointerEvents: "none",
          }}
        />
        <div
          style={{
            position: "absolute",
            right: -70,
            bottom: -90,
            width: 340,
            height: 340,
            borderRadius: "50%",
            background: "#E3EDE6",
            filter: "blur(70px)",
            opacity: 0.5,
            pointerEvents: "none",
          }}
        />

        {/* Skip */}
        <button
          onClick={finish}
          className="ot-skip"
          aria-label="Skip tour"
          style={{
            position: "absolute",
            top: 20,
            right: 24,
            zIndex: 5,
            background: "none",
            border: "none",
            cursor: "pointer",
            fontFamily: "inherit",
            fontSize: 13,
            fontWeight: 600,
            color: "#A8A595",
          }}
        >
          Skip tour
        </button>

        <div className="ot-grid">
          {/* Left — content */}
          <div
            className="ot-left"
            style={{
              position: "relative",
              zIndex: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              padding: "48px 52px",
            }}
          >
            <div key={i} className="ot-enter">
              <div
                style={{
                  fontFamily: "'IBM Plex Mono', monospace",
                  fontSize: 10.5,
                  fontWeight: 700,
                  letterSpacing: "0.16em",
                  color: "#A8A595",
                  marginBottom: 14,
                }}
              >
                STEP {i + 1} OF {SLIDES.length}
              </div>
              <h2
                style={{
                  margin: 0,
                  fontSize: "clamp(30px, 4vw, 48px)",
                  fontWeight: 800,
                  lineHeight: 1.08,
                  color: "#164A3B",
                  fontFamily: "'Newsreader', serif",
                }}
              >
                {s.title}
              </h2>
              <p style={{ margin: "12px 0 26px", fontSize: 16, fontWeight: 600, color: "#4A4A3F" }}>{s.subtitle}</p>
              <ul
                style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 13 }}
              >
                {s.features.map((f, idx) => (
                  <li
                    key={idx}
                    className="ot-rise"
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 11,
                      fontSize: 14.5,
                      color: "#33332B",
                      lineHeight: 1.5,
                      animationDelay: `${idx * 90}ms`,
                    }}
                  >
                    <span
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: "50%",
                        background: "#E3EDE6",
                        border: "1px solid #CDE2D2",
                        flexShrink: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        marginTop: 1,
                      }}
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 14 14"
                        fill="none"
                        stroke="#1B5E4B"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="2 7 5.5 10.5 12 3.5" />
                      </svg>
                    </span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Controls */}
            <div style={{ marginTop: 32 }}>
              <button
                onClick={next}
                className="ot-next btn-primary"
                style={{
                  padding: "12px 26px",
                  fontSize: 15,
                  fontWeight: 700,
                  borderRadius: 999,
                  background: "linear-gradient(135deg,#1B5E4B,#2E8B66)",
                  boxShadow: "0 6px 18px -6px rgba(27,94,75,0.45)",
                }}
              >
                {last ? "Get Started" : "Next"} →
              </button>
              <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 18 }}>
                {SLIDES.map((_, idx) => (
                  <button
                    key={idx}
                    onClick={() => setI(idx)}
                    aria-label={`Go to step ${idx + 1}`}
                    style={{
                      height: 8,
                      width: idx === i ? 26 : 8,
                      borderRadius: 999,
                      border: "none",
                      padding: 0,
                      cursor: "pointer",
                      background: idx === i ? "#1B5E4B" : "#D8D0BE",
                      transition: "all 300ms ease",
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Right — illustration */}
          <div
            className="ot-illus"
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                position: "absolute",
                width: "70%",
                aspectRatio: "1",
                borderRadius: "50%",
                background: "radial-gradient(circle, rgba(46,139,102,0.16), transparent 70%)",
              }}
            />
            <img
              key={i}
              src={mascot}
              alt=""
              className="ot-float"
              style={{
                position: "relative",
                zIndex: 1,
                width: "78%",
                maxWidth: 340,
                objectFit: "contain",
                filter: "drop-shadow(0 18px 30px rgba(40,34,18,0.18))",
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
