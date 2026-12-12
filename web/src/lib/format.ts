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
  const base = import.meta.env.BASE_URL;
  if (/jazz|music|concert/.test(subject)) return `${base}music.webp`;
  if (/market|food/.test(subject)) return `${base}photo0.webp`;
  if (/film|movie|cinema/.test(subject)) return `${base}photo2.webp`;
  if (/workshop|ai\b/.test(subject)) return `${base}photo1.webp`;
  return `${base}photo3.webp`;
}
export function when(iso: string) {
  const date = new Date(iso);
  return (
    date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) +
    " · " +
    date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  );
}
