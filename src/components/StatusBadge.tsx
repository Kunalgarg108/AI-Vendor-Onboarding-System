import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MinusCircle,
  XCircle,
} from 'lucide-react';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

export function StatusBadge({ status, size = 'sm' }: StatusBadgeProps) {
  const norm = status.toUpperCase();
  const base =
    size === 'sm'
      ? 'inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0'
      : 'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border whitespace-nowrap shrink-0';

  if (norm === 'APPROVED' || norm === 'PASS' || norm === 'COMPLETED' || norm === 'SUCCESS' || norm === 'STRONG_MATCH') {
    return (
      <span className={`${base} bg-emerald-50 text-emerald-700 border-emerald-200`}>
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (norm === 'REJECTED' || norm === 'FAIL' || norm === 'FAILED' || norm === 'POTENTIAL_MISMATCH') {
    return (
      <span className={`${base} bg-red-50 text-red-700 border-red-200`}>
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (norm === 'RUNNING') {
    return (
      <span className={`${base} bg-blue-50 text-blue-700 border-blue-200`}>
        <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
        <span>RUNNING</span>
      </span>
    );
  }

  if (norm === 'SKIPPED' || norm === 'NOT_CHECKED') {
    return (
      <span className={`${base} bg-slate-100 text-slate-600 border-slate-200`}>
        <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (norm === 'WARNING' || norm === 'NEEDS_REVIEW' || norm === 'PARTIAL') {
    return (
      <span className={`${base} bg-amber-50 text-amber-800 border-amber-200`}>
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  // Default: PENDING
  return (
    <span className={`${base} bg-amber-50 text-amber-800 border-amber-200`}>
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status.replace(/_/g, ' ')}</span>
    </span>
  );
}
