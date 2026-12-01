import ar from "./ar.json";

export function t(text: string): string {
  return ar[text as keyof typeof ar] ?? text;
}