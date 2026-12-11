import { useEffect, useState } from "react";

type ApiState = "checking" | "online" | "offline";

export default function App() {
  const [apiState, setApiState] = useState<ApiState>("checking");

  useEffect(() => {
    fetch("/api/health")
      .then((res) => setApiState(res.ok ? "online" : "offline"))
      .catch(() => setApiState("offline"));
  }, []);

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center px-4 text-center">
      <h1 className="text-4xl font-bold tracking-tight">Incubyte Tickets</h1>
      <p className="mt-3 text-neutral-500">
        Event ticket booking — walking skeleton
      </p>
      <p className="mt-8 text-sm text-neutral-500">
        API status:{" "}
        <span className="font-medium text-neutral-900">{apiState}</span>
      </p>
    </main>
  );
}
