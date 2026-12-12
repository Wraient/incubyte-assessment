export function formatMoney(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function artwork(name: string, category = "") {
  const subject = (name + " " + category).toLowerCase();
  if (/jazz|music|concert/.test(subject)) return "/music.webp";
  if (/market|food/.test(subject)) return "/photo0.webp";
  if (/film|movie|cinema/.test(subject)) return "/photo2.webp";
  if (/workshop|ai\b/.test(subject)) return "/photo1.webp";
  return "/photo3.webp";
}
export function when(iso: string) {
  const date = new Date(iso);
  return (
    date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) +
    " · " +
    date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  );
}
