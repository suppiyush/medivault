const CARD = {
  background: "#FCFAF5",
  border: "1px solid #E7E0D0",
  borderRadius: 16,
  boxShadow: "0 1px 2px rgba(40,34,18,0.04),0 8px 22px -10px rgba(40,34,18,0.14)",
} as const;

function Card({ title, accent, children }: { title: string; accent?: string; children: React.ReactNode }) {
  return (
    <div style={{ ...CARD, padding: "20px 24px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 12 }}>
        <span style={{ width: 6, height: 6, borderRadius: "50%", background: accent ?? "#1B5E4B" }} />
        <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, color: "#1E1F1A" }}>{title}</h2>
      </div>
      <div style={{ fontSize: 13.5, color: "#4A4A3F", lineHeight: 1.7 }}>{children}</div>
    </div>
  );
}

function Bullet({ children }: { children: React.ReactNode }) {
  return (
    <li style={{ display: "flex", gap: 9, marginBottom: 8 }}>
      <span style={{ color: "#1B5E4B", fontWeight: 800, flexShrink: 0 }}>•</span>
      <span>{children}</span>
    </li>
  );
}

export default function About() {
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
            About MediVault
          </h1>
          <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#7C7B6E" }}>
            What we do, our policies, and your rights
          </p>
        </div>
      </header>

      <main
        style={{
          padding: "26px 32px 40px",
          maxWidth: 800,
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <Card title="About Us">
          MediVault is a personal health records management platform that helps you organise, store, and understand your
          medical reports. Our AI-powered analysis provides insights and dietary recommendations based on your health
          data — putting a clear picture of your health in one place, owned entirely by you.
        </Card>

        {/* Disclaimer — emphasised */}
        <div style={{ background: "#FFF1F0", border: "1px solid #F6C9C4", borderRadius: 16, padding: "20px 24px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 10 }}>
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              stroke="#C0392B"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 2l7 14H2L9 2z" />
              <path d="M9 7v4M9 13.5h.01" />
            </svg>
            <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, color: "#C0392B", letterSpacing: "0.02em" }}>
              NOT MEDICAL ADVICE
            </h2>
          </div>
          <p style={{ margin: 0, fontSize: 13.5, color: "#7A2E26", lineHeight: 1.7 }}>
            All AI-generated analysis, summaries, and dietary suggestions are for informational purposes only and do{" "}
            <strong>NOT</strong> constitute medical advice, diagnosis, or treatment. Always consult a qualified
            healthcare professional before making any health-related decisions.
          </p>
        </div>

        <Card title="Regulatory Compliance">
          <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
            <Bullet>
              <strong>WHO Guidelines:</strong> Our dietary suggestions reference WHO nutritional guidelines.
            </Bullet>
            <Bullet>
              <strong>Telemedicine Practice Guidelines (NMC 2020):</strong> MediVault is NOT a telemedicine platform. We
              do not provide doctor consultations.
            </Bullet>
            <Bullet>
              <strong>DPDP Act 2023:</strong> Your health data is treated as sensitive personal data under the Digital
              Personal Data Protection Act, 2023.
            </Bullet>
            <Bullet>
              <strong>Consumer Protection Act 2019:</strong> We provide transparency about our services and limitations
              as required.
            </Bullet>
          </ul>
        </Card>

        <Card title="Data & Privacy">
          <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
            <Bullet>Your medical records are stored securely.</Bullet>
            <Bullet>We do not sell or share your data with third parties.</Bullet>
            <Bullet>
              AI analysis runs locally on your device using Ollama — your reports are not sent to external servers.
            </Bullet>
            <Bullet>You can delete your data at any time.</Bullet>
          </ul>
        </Card>

        <Card title="Limitation of Liability" accent="#A86B2A">
          MediVault and its creators are not liable for any health outcomes resulting from actions taken based on
          information provided by this platform. Dietary and health suggestions are AI-generated approximations and may
          not account for individual medical conditions, allergies, or drug interactions. Please consult your doctor
          before acting on any suggestion.
        </Card>

        <Card title="Contact">
          For queries:{" "}
          <a href="mailto:support@medivault.in" style={{ color: "#1B5E4B", fontWeight: 700, textDecoration: "none" }}>
            support@medivault.in
          </a>
        </Card>



      </main>
    </div>
  );
}
