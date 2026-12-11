import { Link, Navigate, Route, BrowserRouter, Routes } from "react-router-dom";
import { AuthPage } from "./features/auth/AuthPage";
import { AdminPage } from "./features/admin/AdminPage";
import { MyBookingsPage } from "./features/bookings/MyBookingsPage";
import { EventsPage } from "./features/events/EventsPage";
import { useAuth } from "./lib/auth-store";

function Header() {
  const auth = useAuth();
  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link className="font-bold tracking-tight" to="/">
          Incubyte Tickets
        </Link>
        <nav className="flex items-center gap-4 text-sm text-neutral-600">
          <Link className="hover:text-neutral-900" to="/">
            Events
          </Link>
          {auth.user ? (
            <Link className="hover:text-neutral-900" to="/my-bookings">
              My Bookings
            </Link>
          ) : null}
          {auth.user?.role === "admin" ? (
            <Link className="hover:text-neutral-900" to="/admin">
              Admin
            </Link>
          ) : null}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm">
          {auth.user ? (
            <>
              <span className="hidden text-neutral-500 sm:inline">{auth.user.email}</span>
              <button
                className="font-medium text-neutral-800 underline"
                onClick={auth.logout}
                type="button"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link className="font-medium underline" to="/login">
                Log in
              </Link>
              <Link className="font-medium underline" to="/register">
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Header />
      <main>
        <Routes>
          <Route element={<EventsPage />} path="/" />
          <Route element={<AuthPage mode="login" />} path="/login" />
          <Route element={<AuthPage mode="register" />} path="/register" />
          <Route element={<MyBookingsPage />} path="/my-bookings" />
          <Route element={<AdminPage />} path="/admin" />
          <Route element={<Navigate replace to="/" />} path="*" />
        </Routes>
      </main>
    </BrowserRouter>
  );
}
