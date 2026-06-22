import logoSrc from "../assets/logo.png";
import mascot from "../assets/mascot-landing-page.png";

/* Two-pane auth layout: form on the left, branding on the right.
 * Full viewport height with no page scroll — only the form pane scrolls
 * internally if a tall form ever overflows. Collapses to form-only on mobile. */

const SPLIT_CSS = `
@media (max-width: 860px) {
  .auth-brand { display: none !important; }
  .auth-form-pane { flex-basis: 100% !important; }
}`;

const BULLETS = [
  "AI-powered insights from your medical reports",
  "Encrypted on your device — only you can read it",
  "Share securely with family, revoke any time",
];

function BrandPanel({ sub }: { sub: string }) {
  return (
    <div
      className="auth-brand"
      style={{
        flex: "1 1 50%", position: "relative", overflow: "hidden", color: "#FCFAF5",
        background: "linear-gradient(150deg, #1B5E4B 0%, #124034 100%)",
        display: "flex", flexDirection: "column", justifyContent: "center", padding: "48px 56px",
      }}
    >
      {/* decorative glows */}
      <div style={{ position: "absolute", top: -90, right: -70, width: 320, height: 320, borderRadius: "50%", background: "rgba(255,255,255,0.06)" }} />
      <div style={{ position: "absolute", bottom: -130, left: -90, width: 380, height: 380, borderRadius: "50%", background: "rgba(255,255,255,0.05)" }} />

      <div style={{ position: "relative", zIndex: 1, maxWidth: 430 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 36 }}>
          <img src={logoSrc} alt="" style={{ width: 64, height: 64, borderRadius: 16, objectFit: "contain", background: "#FCFAF5", padding: 4 }} />
          <span style={{ fontSize: 40, fontWeight: 600, fontFamily: "'Newsreader', serif" }}>MediVault</span>
        </div>
        <p style={{ margin: "0 0 30px", fontSize: 18, lineHeight: 1.6, color: "rgba(252,250,245,0.82)" }}>{sub}</p>
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          {BULLETS.map((b, i) => (
            <li key={i} style={{ display: "flex", alignItems: "flex-start", gap: 14, fontSize: 16, color: "rgba(252,250,245,0.92)" }}>
              <span style={{ width: 24, height: 24, borderRadius: "50%", background: "rgba(255,255,255,0.15)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1 }}>
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="#FCFAF5" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="2 7 5.5 10.5 12 3.5" /></svg>
              </span>
              {b}
            </li>
          ))}
        </ul>
      </div>

      <img src={mascot} alt="" aria-hidden="true" style={{ position: "absolute", right: -12, bottom: -12, width: "min(85%, 500px)", opacity: 1, pointerEvents: "none", userSelect: "none" }} />
    </div>
  );
}

export default function AuthShell({
  brandSub, children,
}: {
  brandSub: string; children: React.ReactNode;
}) {
  return (
    <div style={{ height: "100vh", display: "flex", overflow: "hidden", background: "#E9E3D6" }}>
      <style>{SPLIT_CSS}</style>
      <div
        className="auth-form-pane"
        style={{ flex: "1 1 50%", display: "flex", flexDirection: "column", overflowY: "auto", background: "#FCFAF5", borderRight: "1px solid #E7E0D0" }}
      >
        <div style={{ margin: "auto", width: "100%", maxWidth: 420, padding: "36px 40px" }}>{children}</div>
      </div>
      <BrandPanel sub={brandSub} />
    </div>
  );
}
