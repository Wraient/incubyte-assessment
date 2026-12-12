import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";
import { AuthPage } from "../src/features/auth/AuthPage";
import { AuthProvider } from "../src/lib/auth-store";
import { cache } from "../src/lib/queries";

beforeEach(() => {
  cache.clear();
  window.localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response("[]", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Password visibility", () => {
  it("toggles the password between hidden and visible", () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthPage mode="login" />
        </AuthProvider>
      </MemoryRouter>,
    );
    const input = screen.getByLabelText(/^password$/i);
    expect(input).toHaveAttribute("type", "password");

    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(input).toHaveAttribute("type", "text");

    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(input).toHaveAttribute("type", "password");
  });
});

describe("Logout confirmation", () => {
  function renderSignedIn() {
    window.localStorage.setItem("incubyte-token", "test-token");
    window.localStorage.setItem(
      "incubyte-user",
      JSON.stringify({ id: "user-1", email: "fan@example.com", role: "user" }),
    );
    return render(
      <QueryClientProvider client={cache}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </QueryClientProvider>,
    );
  }

  it("asks before logging out and keeps the session on cancel", () => {
    renderSignedIn();
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(
      screen.getByRole("heading", { name: "Log out?" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stay logged in" }));

    expect(
      screen.queryByRole("heading", { name: "Log out?" }),
    ).not.toBeInTheDocument();
    expect(window.localStorage.getItem("incubyte-token")).toBe("test-token");
  });

  it("logs out only after the user confirms", async () => {
    renderSignedIn();
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    const dialog = screen
      .getByRole("heading", { name: "Log out?" })
      .closest("dialog")!;
    fireEvent.click(dialog.querySelector("button.solid")!);

    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Log in" })).toBeInTheDocument(),
    );
    expect(window.localStorage.getItem("incubyte-token")).toBeNull();
  });
});
