import {
  Link,
  Navigate,
  Route,
  BrowserRouter,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { Heart, LogOut, Search, Ticket, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { lazy, Suspense } from "react";
import { EventsPage } from "./features/events/EventsPage";
const AuthPage = lazy(() =>
  import("./features/auth/AuthPage").then((m) => ({ default: m.AuthPage })),
);
const AdminPage = lazy(() =>
  import("./features/admin/AdminPage").then((m) => ({ default: m.AdminPage })),
);
const MyBookingsPage = lazy(() =>
  import("./features/bookings/MyBookingsPage").then((m) => ({
    default: m.MyBookingsPage,
  })),
);
import { useAuth } from "./lib/auth-store";
import { cache, mine } from "./lib/queries";

function Header() {
  const auth = useAuth(),
    navigate = useNavigate(),
    location = useLocation();
  const q = new URLSearchParams(location.search).get("q") ?? "";
  const [term, setTerm] = useState(q);
  const [confirmLogout, setConfirmLogout] = useState(false);
  useEffect(() => setTerm(q), [q]);
  const saved = location.pathname === "/saved";
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  return (
    <header>
      <div className="wrap bar">
        <Link className="brand" to="/">
          <svg width="38" height="38" viewBox="0 0 40 40" aria-hidden>
            <g transform="rotate(-17 20 20)">
              <path
                fill="#ff472e"
                d="M5 7h30q3 0 3 3v6a4 4 0 0 0 0 8v6q0 3-3 3H5q-3 0-3-3v-6a4 4 0 0 0 0-8v-6q0-3 3-3"
              />
              <path
                fill="white"
                d="m20 11 2.7 6 6.5.6-5 4.5 1.5 6.4-5.7-3.4-5.7 3.4 1.5-6.4-5-4.5 6.5-.6Z"
              />
            </g>
          </svg>
          Stubly
        </Link>
        <div className="search">
          <Search size={19} />
          <input
            type="search"
            aria-label="Search events"
            placeholder="Search events, venues, categories"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              navigate(
                e.target.value
                  ? "/?q=" + encodeURIComponent(e.target.value)
                  : "/",
                {
                  replace: !!q,
                },
              );
            }}
          />
          {q && (
            <button aria-label="Clear search" onClick={() => navigate("/")}>
              <X size={18} />
            </button>
          )}
        </div>
        <nav>
          <Link
            aria-label="Saved events"
            title="Saved events"
            to={saved ? "/" : "/saved"}
          >
            <Heart size={21} fill={saved ? "#ff472e" : "none"} />
          </Link>
          <Link
            to="/my-bookings"
            aria-label="My tickets"
            onPointerEnter={() =>
              auth.user && void cache.prefetchQuery(mine(auth.user.id))
            }
          >
            <Ticket size={21} />
            <span>My tickets</span>
          </Link>
          {auth.user?.role === "admin" && <Link to="/admin">Admin</Link>}
          {auth.user ? (
            <button
              title={auth.user.email}
              aria-label="Log out"
              onClick={() => setConfirmLogout(true)}
            >
              <LogOut size={20} />
            </button>
          ) : (
            <Link className="solid" to="/login">
              Log in
            </Link>
          )}
        </nav>
      </div>
      {confirmLogout && (
        <LogoutDialog
          onCancel={() => setConfirmLogout(false)}
          onConfirm={() => {
            setConfirmLogout(false);
            auth.logout();
            navigate("/");
          }}
        />
      )}
    </header>
  );
}
function LogoutDialog({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal?.();
    return () => dialog.close?.();
  }, []);
  return (
    <dialog
      ref={ref}
      className="confirmDialog"
      aria-labelledby="logoutTitle"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onCancel();
      }}
    >
      <h2 id="logoutTitle">Log out?</h2>
      <p>You will need to log in again to book or see your tickets.</p>
      <div className="confirmActions">
        <button className="outlineBtn" autoFocus onClick={onCancel}>
          Stay logged in
        </button>
        <button className="solid" onClick={onConfirm}>
          Log out
        </button>
      </div>
    </dialog>
  );
}
export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Header />
      <main>
        <Suspense fallback={<div className="wrap" aria-busy="true" />}>
          <Routes>
            {["/", "/saved", "/events/:eventId"].map((path) => (
              <Route key={path} path={path} element={<EventsPage />} />
            ))}
            <Route element={<AuthPage mode="login" />} path="/login" />
            <Route element={<AuthPage mode="register" />} path="/register" />
            <Route
              element={<MyBookingsPage key="list" />}
              path="/my-bookings"
            />
            <Route
              element={<MyBookingsPage key="detail" />}
              path="/my-bookings/:ticketId"
            />
            <Route element={<AdminPage />} path="/admin" />
            <Route element={<Navigate replace to="/" />} path="*" />
          </Routes>
        </Suspense>
      </main>
    </BrowserRouter>
  );
}
