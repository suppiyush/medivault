import { useState, useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";
import { api, ApiError } from "../api/client";
import type { EmergencyCard } from "../api/client";
import { b64ToBuf, unwrapDEK, decryptText } from "../crypto/crypto";
import { jsPDF } from "jspdf";

const ACCENT = "#C0392B";
const ACCENT_BG = "#FFF1F0";
const ACCENT_BORDER = "#F6C9C4";

function ageFromDob(dob?: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

function fmtDate(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtDateTime(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function Section({ title, items, color }: { title: string; items: string[]; color: string }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: color }} />
        <span
          style={{
            fontFamily: "'IBM Plex Mono', monospace",
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: "0.1em",
            color: "#7C7B6E",
            textTransform: "uppercase",
          }}
        >
          {title}
        </span>
      </div>
      {items.length === 0 ? (
        <p style={{ fontSize: 13, color: "#A8A595", margin: "0 0 0 14px" }}>None recorded.</p>
      ) : (
        <ul
          style={{
            margin: 0,
            padding: "0 0 0 14px",
            listStyle: "none",
            display: "flex",
            flexDirection: "column",
            gap: 7,
          }}
        >
          {items.map((x, i) => (
            <li key={i} style={{ display: "flex", gap: 9, fontSize: 13.5, color: "#33332B", lineHeight: 1.45 }}>
              <span style={{ color, flexShrink: 0, fontWeight: 800 }}>•</span>
              <span>{x}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Emergency() {
  const { profile, privateKey } = useAuth();

  const [card, setCard] = useState<EmergencyCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile) return;
    setLoading(true);
    api.emergency
      .get(profile.id)
      .then((c) => {
        setCard(c);
        setNotFound(false);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 404) setNotFound(true);
        else setError(err instanceof Error ? err.message : "Failed to load");
      })
      .finally(() => setLoading(false));
  }, [profile]);

  async function handleRegenerate() {
    if (!profile || !privateKey) return;
    setGenerating(true);
    setError("");
    try {
      // Decrypt each report's patient summary client-side to build the context
      // (each record has its own DEK, so this must happen here, not server-side).
      const records = await api.records.list(profile.id);
      const parts: string[] = [];
      for (const r of records) {
        if (!r.hasAnalysis) continue;
        try {
          const dek = await unwrapDEK(b64ToBuf(r.wrappedDek), privateKey);
          const enc = await api.records.getSummary(r.id);
          const iv = new Uint8Array(b64ToBuf(enc.iv));
          const pat = await decryptText(b64ToBuf(enc.encryptedPatientSummary), iv, dek);
          parts.push(`${r.fileName ?? r.recordType}:\n${pat}`);
        } catch {
          /* skip unreadable */
        }
      }
      const updated = await api.emergency.generate(profile.id, parts.join("\n\n"));
      setCard(updated);
      setNotFound(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Generation failed — is Ollama running?");
    } finally {
      setGenerating(false);
    }
  }

  const age = ageFromDob(card?.dob ?? profile?.dob);

  function downloadPdf() {
    if (!card) return;
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const M = 48;
    const maxW = pageW - M * 2;
    let y = 0;

    // Red header band
    doc.setFillColor(192, 57, 43);
    doc.rect(0, 0, pageW, 76, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text("EMERGENCY MEDICAL CARD", M, 40);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Updated ${fmtDateTime(card.updatedAt)}`, M, 58);
    y = 104;

    // Adds wrapped text, paginating when it runs past the bottom margin.
    const write = (text: string, opts: { size?: number; bold?: boolean; color?: [number, number, number]; gap?: number; indent?: number } = {}) => {
      const { size = 10, bold = false, color = [40, 40, 35], gap = 14, indent = 0 } = opts;
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(size);
      doc.setTextColor(color[0], color[1], color[2]);
      const lines = doc.splitTextToSize(text, maxW - indent) as string[];
      for (const ln of lines) {
        if (y > pageH - 56) { doc.addPage(); y = M; }
        doc.text(ln, M + indent, y);
        y += gap;
      }
    };

    const section = (title: string, items: string[]) => {
      y += 8;
      write(title, { size: 11, bold: true, color: [27, 94, 75], gap: 16 });
      if (!items.length) { write("None recorded.", { color: [150, 150, 140], indent: 12 }); return; }
      for (const it of items) write(`•  ${it}`, { indent: 12 });
    };

    // Demographics
    write(`Patient:  ${card.patientName}`, { size: 12, bold: true, color: [30, 31, 26], gap: 18 });
    const meta = [
      `Blood group: ${card.bloodGroup || "—"}`,
      age != null ? `Age: ${age}` : null,
      card.dob ? `DOB: ${new Date(card.dob).toLocaleDateString()}` : null,
    ].filter(Boolean).join("      ");
    write(meta, { size: 10, color: [120, 120, 110], gap: 16 });

    section("Conditions", card.conditions);
    section("Medications", card.medications);
    section("Allergies", card.allergies);

    y += 8;
    write("Clinical Summary", { size: 11, bold: true, color: [27, 94, 75], gap: 16 });
    write(card.summary || "No summary available.", { gap: 14 });

    // Footer disclaimer
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 140);
    const disc = doc.splitTextToSize(
      "Stored unencrypted for emergency access. AI-generated summary — not a substitute for professional medical assessment.",
      maxW,
    ) as string[];
    doc.text(disc, M, pageH - 36);

    const safeName = card.patientName.trim().replace(/\s+/g, "-").toLowerCase() || "patient";
    doc.save(`emergency-card-${safeName}.pdf`);
  }

  return (
    <div>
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
            Emergency Card
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#7C7B6E" }}>
            Critical medical info for first responders
          </p>
        </div>

        {card && (
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
            <button onClick={downloadPdf} className="btn-secondary">
              <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 3v8M5.5 7.5L9 11l3.5-3.5" /><path d="M3.5 13.5h11" /></svg>
              Download PDF
            </button>
            <button onClick={handleRegenerate} disabled={generating} className="btn-primary">
              {generating ? (
                <>
                  <span className="spinner" style={{ borderColor: "#FCFAF5", borderTopColor: "transparent" }} />
                  Generating…
                </>
              ) : (
                "Regenerate"
              )}
            </button>
          </div>
        )}
      </header>

      <main style={{ padding: "26px 32px 40px" }}>
        {error && (
          <div className="alert alert-error" style={{ marginBottom: 16 }}>
            <svg
              width="16"
              height="16"
              viewBox="0 0 18 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            >
              <circle cx="9" cy="9" r="7" />
              <path d="M9 6v3M9 12h.01" />
            </svg>
            {error}
          </div>
        )}

        {loading && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "60px 0",
              color: "#A8A595",
            }}
          >
            <span className="spinner" style={{ marginRight: 10 }} />
            <span style={{ fontSize: 13 }}>Loading emergency card…</span>
          </div>
        )}

        {!loading && notFound && !card && (
          <div
            style={{
              background: "#FCFAF5",
              border: "1px solid #E7E0D0",
              borderRadius: 16,
              boxShadow: "0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)",
              padding: "52px 24px",
              textAlign: "center",
              maxWidth: 560,
              margin: "0 auto",
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                background: ACCENT_BG,
                border: `1px solid ${ACCENT_BORDER}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 18px",
              }}
            >
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke={ACCENT}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 4v16M4 12h16" />
              </svg>
            </div>
            <h3
              style={{
                margin: "0 0 8px",
                fontSize: 16,
                fontWeight: 700,
                color: "#4A4A3F",
                fontFamily: "'Newsreader', serif",
              }}
            >
              No emergency card yet
            </h3>
            <p
              style={{
                margin: "0 0 22px",
                fontSize: 13,
                color: "#7C7B6E",
                lineHeight: 1.6,
                maxWidth: 400,
                marginLeft: "auto",
                marginRight: "auto",
              }}
            >
              Generate a concise clinical summary from all your reports so a doctor can see your key medical history
              instantly in an emergency.
            </p>
            <button onClick={handleRegenerate} disabled={generating} className="btn-primary">
              {generating ? (
                <>
                  <span className="spinner" style={{ borderColor: "#FCFAF5", borderTopColor: "transparent" }} />
                  Generating…
                </>
              ) : (
                "Generate emergency card"
              )}
            </button>
          </div>
        )}

        {!loading && card && (
          <div
            style={{
              maxWidth: 760,
              margin: "0 auto",
              background: "#FCFAF5",
              border: `1px solid ${ACCENT_BORDER}`,
              borderRadius: 18,
              boxShadow: "0 1px 2px rgba(40,34,18,0.04),0 10px 28px -12px rgba(192,57,43,0.25)",
              overflow: "hidden",
            }}
          >
            {/* Red banner */}
            <div
              style={{
                background: `linear-gradient(135deg, ${ACCENT}, #E05D4A)`,
                color: "#FCFAF5",
                padding: "16px 24px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#FCFAF5"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 4v16M4 12h16" />
                </svg>
                <span style={{ fontSize: 16, fontWeight: 800, letterSpacing: "0.02em" }}>EMERGENCY MEDICAL CARD</span>
              </div>
              <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5, opacity: 0.9 }}>
                Updated {fmtDateTime(card.updatedAt)}
              </span>
            </div>

            <div style={{ padding: "22px 24px" }}>
              {/* Demographics */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                  gap: 14,
                  paddingBottom: 20,
                  borderBottom: "1px solid #F0EBDD",
                }}
              >
                <Demo label="Patient" value={card.patientName} strong />
                <Demo label="Date of Birth" value={fmtDate(card.dob)} />
                <Demo label="Age" value={age != null ? `${age} yrs` : "—"} />
                <Demo label="Blood Group" value={card.bloodGroup || "—"} accent />
              </div>

              {/* Conditions / Medications / Allergies */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: 22,
                  padding: "20px 0",
                }}
              >
                <Section title="Active Conditions" items={card.conditions} color={ACCENT} />
                <Section title="Current Medications" items={card.medications} color="#1A5276" />
                <Section title="Allergies" items={card.allergies} color="#A86B2A" />
              </div>

              {/* Clinical summary */}
              <div style={{ paddingTop: 18, borderTop: "1px solid #F0EBDD" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#1B5E4B" }} />
                  <span
                    style={{
                      fontFamily: "'IBM Plex Mono', monospace",
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: "0.1em",
                      color: "#7C7B6E",
                      textTransform: "uppercase",
                    }}
                  >
                    Clinical Summary
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 14, color: "#33332B", lineHeight: 1.7, whiteSpace: "pre-wrap" }}>
                  {card.summary}
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function Demo({ label, value, strong, accent }: { label: string; value: string; strong?: boolean; accent?: boolean }) {
  return (
    <div>
      <div
        style={{
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: 9.5,
          fontWeight: 600,
          letterSpacing: "0.1em",
          color: "#A8A595",
          textTransform: "uppercase",
          marginBottom: 4,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: strong ? 16 : 14.5,
          fontWeight: strong || accent ? 800 : 600,
          color: accent ? ACCENT : "#1E1F1A",
        }}
      >
        {value}
      </div>
    </div>
  );
}
