import { useState, useEffect } from "react";
import { NavLink, useNavigate, useMatch, useResolvedPath } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../api/client";
import OnboardingTour from "./OnboardingTour";

/* ── SVG icon helpers ──────────────────────────────────────────────────── */
const IconGrid = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="2.5" y="2.5" width="5.5" height="5.5" rx="1.2" />
    <rect x="10" y="2.5" width="5.5" height="5.5" rx="1.2" />
    <rect x="2.5" y="10" width="5.5" height="5.5" rx="1.2" />
    <rect x="10" y="10" width="5.5" height="5.5" rx="1.2" />
  </svg>
);
const IconFile = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M4 2.5h6l4 4v9H4z" />
    <path d="M10 2.5v4h4M6.5 10h5M6.5 12.5h5" />
  </svg>
);
const IconDiet = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="9" cy="10" r="5.5" />
    <path d="M9 4.5C8 2.5 10 1.5 11 2.5" />
  </svg>
);
const IconCal = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="2.5" y="3.5" width="13" height="12" rx="1.5" />
    <path d="M2.5 7h13M6 2v3M12 2v3" />
  </svg>
);
const IconFamily = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="6" cy="6.5" r="2.5" />
    <circle cx="12.5" cy="7.5" r="2" />
    <path d="M2 15c0-2.5 1.8-4 4-4s4 1.5 4 4M10.5 14.5c0-1.8 1-3 2.5-3s2.5 1 2.5 2.5" />
  </svg>
);
const IconInfo = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="9" cy="9" r="7" />
    <path d="M9 8v4.5M9 5.6h.01" />
  </svg>
);
const IconEmergency = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M9 1.8l6.2 2.6v4c0 3.7-2.6 6.4-6.2 7.8-3.6-1.4-6.2-4.1-6.2-7.8v-4z" />
    <path d="M9 6v4M7 8h4" />
  </svg>
);
const IconMenu = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
  >
    <line x1="3" y1="6" x2="21" y2="6" />
    <line x1="3" y1="12" x2="21" y2="12" />
    <line x1="3" y1="18" x2="21" y2="18" />
  </svg>
);
/* ── Nav definition ────────────────────────────────────────────────────── */
const NAV = [
  { to: "/dashboard", icon: IconGrid, label: "Health Overview" },
  { to: "/reports", icon: IconFile, label: "Reports" },
  { to: "/diet", icon: IconDiet, label: "AI Advisor" },
  { to: "/appointments", icon: IconCal, label: "Appointments" },
  { to: "/family", icon: IconFamily, label: "Family" },
  { to: "/emergency", icon: IconEmergency, label: "Emergency Card" },
  { to: "/about", icon: IconInfo, label: "About" },
];

/* ── Helpers ────────────────────────────────────────────────────────────── */
function toInitials(name: string) {
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

const ROLE_LABEL: Record<string, string> = {
  OWNER: "Owner",
  FULL: "Full access",
  READ_ONLY: "Read only",
};

interface SidebarMember {
  id: string;
  profileId: string;
  name: string;
  sub: string;
  isMe: boolean;
}

/* Animated label that collapses to zero width when the sidebar is compact. */
function Label({
  expanded,
  children,
  style,
}: {
  expanded: boolean;
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <span
      style={{
        overflow: "hidden",
        whiteSpace: "nowrap",
        opacity: expanded ? 1 : 0,
        maxWidth: expanded ? 200 : 0,
        transform: expanded ? "translateX(0)" : "translateX(-8px)",
        transition: "opacity 200ms ease-out, max-width 200ms ease-out, transform 200ms ease-out",
        ...style,
      }}
    >
      {children}
    </span>
  );
}

/* A nav tab that knows its active state, so the hover highlight can restore the
 * correct background on mouse-leave (same hover style as the user card). */
function NavItem({
  to,
  Icon,
  label,
  expanded,
  rowJustify,
  onClose,
}: {
  to: string;
  Icon: () => JSX.Element;
  label: string;
  expanded: boolean;
  rowJustify: string;
  onClose?: () => void;
}) {
  const resolved = useResolvedPath(to);
  const active = !!useMatch({ path: resolved.pathname, end: true });
  const baseBg = active ? "#E3EDE6" : "transparent";
  return (
    <NavLink
      to={to}
      onClick={onClose}
      title={label}
      onMouseEnter={(e) => (e.currentTarget.style.background = "#F2EDE0")}
      onMouseLeave={(e) => (e.currentTarget.style.background = baseBg)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: expanded ? 11 : 0,
        justifyContent: rowJustify,
        padding: expanded ? "9px 12px" : "9px 0",
        margin: expanded ? 0 : "0 14px",
        borderRadius: 10,
        textDecoration: "none",
        cursor: "pointer",
        color: active ? "#164A3B" : "#6B6A5E",
        background: baseBg,
        fontSize: 13.5,
        fontWeight: active ? 700 : 600,
        transition: "background 0.15s",
      }}
    >
      <span style={{ flexShrink: 0, display: "flex" }}>
        <Icon />
      </span>
      <Label expanded={expanded}>{label}</Label>
    </NavLink>
  );
}

/* ── Sidebar content ────────────────────────────────────────────────────── */
function SidebarContent({
  expanded,
  onClose,
  onTogglePin,
  pinned,
}: {
  expanded: boolean;
  onClose?: () => void;
  onTogglePin?: () => void;
  pinned?: boolean;
}) {
  const { profile, user, logout } = useAuth();
  const navigate = useNavigate();
  const [members, setMembers] = useState<SidebarMember[]>([]);

  // People whose records I can access (directional grants).
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    api.family
      .access()
      .then(({ iCanAccess }) => {
        if (cancelled) return;
        setMembers(
          iCanAccess.map((g) => ({
            id: g.id, // grant id
            profileId: g.profile.id,
            name: g.profile.name,
            sub: ROLE_LABEL[g.role] ?? g.role,
            isMe: false,
          })),
        );
      })
      .catch(() => setMembers([]));
    return () => {
      cancelled = true;
    };
  }, [profile]);

  function handleLogout() {
    logout();
    navigate("/login");
    onClose?.();
  }

  function goFamily() {
    navigate("/family");
    onClose?.();
  }

  function goMember(m: SidebarMember) {
    navigate(m.isMe ? "/profile" : `/family/${m.id}`);
    onClose?.();
  }

  function goProfile() {
    navigate("/profile");
    onClose?.();
  }

  const initials = toInitials(profile?.name ?? user?.email ?? "U");
  const hasFamily = members.length > 0;
  const rowJustify = expanded ? "flex-start" : "center";

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflowX: "hidden" }}>
      <div
        style={{
          padding: expanded ? "16px 16px 12px" : "16px 0 12px",
          display: "flex",
          alignItems: "center",
          gap: expanded ? 10 : 0,
          justifyContent: "center",
        }}
      >
        {onTogglePin && (
          <button
            onClick={onTogglePin}
            title={pinned ? "Unpin sidebar" : "Pin sidebar open"}
            style={{
              width: 36,
              height: 36,
              borderRadius: 9,
              flexShrink: 0,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "1px solid " + (pinned ? "#CDE2D2" : "#E7E0D0"),
              background: pinned ? "#E3EDE6" : "#FCFAF5",
              color: pinned ? "#164A3B" : "#6B6A5E",
            }}
          >
            <IconMenu />
          </button>
        )}
        {expanded && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 11,
              overflow: "hidden",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.05, whiteSpace: "nowrap" }}>
              <span style={{ fontSize: 22, fontWeight: 600, color: "#1E1F1A", fontFamily: "'Newsreader', serif" }}>
                MediVault
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Family (only when expanded) */}
      {expanded && (
        <div style={{ padding: "6px 14px 14px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 8px 8px" }}>
            <span
              style={{
                fontFamily: "'IBM Plex Mono', monospace",
                fontSize: 9.5,
                fontWeight: 600,
                letterSpacing: "0.16em",
                color: "#A8A595",
              }}
            >
              FAMILY
            </span>
            {hasFamily && (
              <button
                onClick={goFamily}
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: "#1B5E4B",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                Manage
              </button>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {hasFamily ? (
              members.map((m) => (
                <button
                  key={m.id}
                  onClick={() => goMember(m)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 8px",
                    borderRadius: 10,
                    background: m.isMe ? "#E3EDE6" : "transparent",
                    border: "none",
                    cursor: "pointer",
                    width: "100%",
                    textAlign: "left",
                  }}
                >
                  <div
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: "50%",
                      background: m.isMe ? "#1B5E4B" : "#e3e9f1",
                      color: m.isMe ? "#FCFAF5" : "#6B6A5E",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 11,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {toInitials(m.name)}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.15, minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: m.isMe ? 700 : 600,
                        color: m.isMe ? "#1E1F1A" : "#4A4A3F",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {m.name}
                    </span>
                    <span style={{ fontSize: 11, color: m.isMe ? "#7C7B6E" : "#A8A595" }}>{m.sub}</span>
                  </div>
                  {m.isMe && (
                    <div
                      style={{
                        marginLeft: "auto",
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        background: "#1B5E4B",
                        flexShrink: 0,
                      }}
                    />
                  )}
                </button>
              ))
            ) : (
              <>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 8px",
                    borderRadius: 10,
                    background: "#E3EDE6",
                  }}
                >
                  <div
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: "50%",
                      background: "#1B5E4B",
                      color: "#FCFAF5",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 11,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {initials}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.15, minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: "#1E1F1A",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {profile?.name ?? "You"}
                    </span>
                    <span style={{ fontSize: 11, color: "#7C7B6E" }}>You</span>
                  </div>
                </div>
                <button
                  onClick={goFamily}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "8px 10px",
                    borderRadius: 10,
                    background: "transparent",
                    border: "1px dashed #D8D0BE",
                    cursor: "pointer",
                    width: "100%",
                    textAlign: "left",
                    fontFamily: "inherit",
                    marginTop: 2,
                  }}
                >
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: "50%",
                      background: "#F2EDE0",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 18 18"
                      fill="none"
                      stroke="#1B5E4B"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    >
                      <path d="M9 4v10M4 9h10" />
                    </svg>
                  </span>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: "#1B5E4B" }}>Add family</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {expanded && <div style={{ height: 1, background: "#E9E3D6", margin: "2px 18px 14px" }} />}

      {/* Navigation */}
      <nav
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 2,
          padding: expanded ? "8px 14px 0" : "8px 0 0",
          flex: 1,
          overflowY: "auto",
          overflowX: "hidden",
        }}
      >
        {NAV.map(({ to, icon: Icon, label }) => (
          <NavItem
            key={to}
            to={to}
            Icon={Icon}
            label={label}
            expanded={expanded}
            rowJustify={rowJustify}
            onClose={onClose}
          />
        ))}
      </nav>

      {/* Logout + user */}
      <div style={{ padding: 14 }}>
        <button
          onClick={handleLogout}
          title="Sign out"
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            gap: expanded ? 9 : 0,
            justifyContent: rowJustify,
            padding: "9px 12px",
            borderRadius: 10,
            border: "none",
            background: "transparent",
            cursor: "pointer",
            fontSize: 13,
            fontWeight: 600,
            color: "#A8A595",
            fontFamily: "inherit",
            transition: "background 0.15s",
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = "#F5E5E3")}
          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
        >
          <span style={{ flexShrink: 0, display: "flex" }}>
            <svg
              width="16"
              height="16"
              viewBox="0 0 18 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6.5 9h9M12 5.5L15.5 9 12 12.5M10 4V3a1 1 0 00-1-1H3a1 1 0 00-1 1v12a1 1 0 001 1h6a1 1 0 001-1v-1" />
            </svg>
          </span>
          <Label expanded={expanded}>Sign out</Label>
        </button>
        <div
          onClick={goProfile}
          title="Open your profile"
          style={{
            display: "flex",
            alignItems: "center",
            gap: expanded ? 9 : 0,
            justifyContent: rowJustify,
            padding: "8px 12px",
            marginTop: 4,
            borderRadius: 10,
            cursor: "pointer",
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = "#F2EDE0")}
          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
        >
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: "50%",
              background: "#1E1F1A",
              color: "#FCFAF5",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 11,
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            {initials}
          </div>
          <div
            style={{
              minWidth: 0,
              overflow: "hidden",
              opacity: expanded ? 1 : 0,
              maxWidth: expanded ? 200 : 0,
              transform: expanded ? "translateX(0)" : "translateX(-8px)",
              transition: "opacity 200ms ease-out, max-width 200ms ease-out, transform 200ms ease-out",
            }}
          >
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                color: "#4A4A3F",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {profile?.name ?? "User"}
            </div>
            <div
              style={{
                fontSize: 10.5,
                color: "#A8A595",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                fontFamily: "'IBM Plex Mono', monospace",
              }}
            >
              {user?.email}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Layout ─────────────────────────────────────────────────────────────── */
export default function Layout({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [showTour, setShowTour] = useState(() => localStorage.getItem("tourCompleted") !== "true");
  const isExpanded = isHovered || isPinned; // single source of truth

  return (
    <div style={{ display: "flex", alignItems: "stretch", height: "100vh", background: "#E9E3D6" }}>
      {showTour && <OnboardingTour onClose={() => setShowTour(false)} />}
      {/* Desktop sidebar — collapsed by default, expands on hover or when pinned */}
      <aside
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className="hidden lg:flex lg:flex-col"
        style={{
          flexShrink: 0,
          width: isExpanded ? 240 : 72,
          background: "#FCFAF5",
          borderRight: "1px solid #E7E0D0",
          display: "flex",
          flexDirection: "column",
          position: "sticky",
          top: 0,
          height: "100vh",
          overflowX: "hidden",
          overflowY: "auto",
          zIndex: 10,
          transition: "width 200ms ease-out",
        }}
      >
        <SidebarContent expanded={isExpanded} pinned={isPinned} onTogglePin={() => setIsPinned((p) => !p)} />
      </aside>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(40,34,18,0.45)",
            backdropFilter: "blur(3px)",
            zIndex: 20,
          }}
          className="lg:hidden"
        />
      )}

      {/* Mobile sidebar drawer (always expanded) */}
      <aside
        className="lg:hidden"
        style={{
          position: "fixed",
          inset: "0 auto 0 0",
          zIndex: 30,
          width: 272,
          background: "#FCFAF5",
          borderRight: "1px solid #E7E0D0",
          transform: mobileOpen ? "translateX(0)" : "translateX(-100%)",
          transition: "transform 0.22s ease-out",
          overflowY: "auto",
        }}
      >
        <SidebarContent expanded onClose={() => setMobileOpen(false)} />
      </aside>

      {/* Main content */}
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>
        <main style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "0" }}>{children}</main>
      </div>
    </div>
  );
}
