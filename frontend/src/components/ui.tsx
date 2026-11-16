import type { HTMLAttributes, ReactNode } from "react";
import type { Status } from "../types";
import { STATUSES } from "../types";

export const statusLabel = (s: Status) => s.charAt(0) + s.slice(1).toLowerCase();

export function StatusChip({ status }: { status: Status }) {
  return <span className={`chip status-${status.toLowerCase()}`}>{statusLabel(status)}</span>;
}

/** Status shown as a chip that can be changed in place. */
export function StatusSelect({ status, onChange, label }: { status: Status; onChange: (s: Status) => void; label: string }) {
  return (
    <select aria-label={label} className={`chip chip-select status-${status.toLowerCase()}`} value={status}
      onChange={(e) => onChange(e.target.value as Status)}>
      {STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
    </select>
  );
}

export function MatchBar({ value }: { value: number | null | undefined }) {
  if (value == null) return <span className="muted">–</span>;
  return (
    <span className="match">
      <span className="match-track" aria-hidden="true">
        <span className={`match-fill ${value >= 80 ? "strong" : ""}`} style={{ width: `${value}%` }} />
      </span>
      <span className="match-num">{value}%</span>
    </span>
  );
}

export function Steps({ current }: { current: 1 | 2 | 3 }) {
  const steps = ["Job post", "Analysis", "Tailor CV"];
  return (
    <ol className="steps" aria-label="Steps">
      {steps.map((s, i) => {
        const n = i + 1;
        const state = n < current ? "done" : n === current ? "current" : "todo";
        return (
          <li key={s} className={`step step-${state}`} aria-current={state === "current" ? "step" : undefined}>
            {state === "done" ? <><CheckIcon />{s}</> : `${n} · ${s}`}
          </li>
        );
      })}
    </ol>
  );
}

export function Card({ children, className = "", ...rest }: { children: ReactNode; className?: string } & HTMLAttributes<HTMLElement>) {
  return <section className={`card ${className}`} {...rest}>{children}</section>;
}

export function Alert({ children, tone = "error" }: { children: ReactNode; tone?: "error" | "info" | "success" }) {
  return <div className={`alert alert-${tone}`} role={tone === "error" ? "alert" : "status"}>{children}</div>;
}

export function Working({ children }: { children: ReactNode }) {
  return <div className="working" role="status"><span className="spinner" aria-hidden="true" />{children}</div>;
}

/* ---------- icons (inline stroke SVG) ---------- */

export const PlusIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
);
export const CheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export const SearchIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.8" fill="none" /><path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
);
export const ArrowIcon = () => (
  <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export const LockIcon = () => (
  <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="5.5" width="7" height="5" rx="1" stroke="currentColor" strokeWidth="1.3" fill="none" /><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" stroke="currentColor" strokeWidth="1.3" fill="none" /></svg>
);
export const ShieldIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2 15 4.5v4c0 3.6-2.6 6.4-6 7.5-3.4-1.1-6-3.9-6-7.5v-4z" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinejoin="round" /></svg>
);
