import type { ProgressDisplayStatus } from "@/lib/types";

export const STATUS_LABEL: Record<ProgressDisplayStatus, string> = {
  not_started: "未開始",
  in_progress: "受講中",
  completed: "修了",
  overdue: "期限切れ",
};

const STATUS_STYLE: Record<ProgressDisplayStatus, string> = {
  not_started: "bg-gray-100 text-gray-600",
  in_progress: "bg-blue-50 text-blue-700",
  completed: "bg-green-50 text-green-700",
  overdue: "bg-amber-50 text-amber-800",
};

export function StatusBadge({ status }: { status: ProgressDisplayStatus }) {
  return <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function ProgressBar({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-gray-100" role="presentation">
        <div className="h-full bg-blue-600" style={{ width: `${clamped}%` }} />
      </div>
      <span className="text-gray-600">{Math.round(percent * 100) / 100}%</span>
    </div>
  );
}

// "2026-12-11T01:23:45.000Z" / "2026-12-11" → "2026-12-11"。未設定は "-"
export function formatDate(value: string | null): string {
  return value ? value.slice(0, 10) : "-";
}
