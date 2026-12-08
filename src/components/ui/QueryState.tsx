import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { AlertTriangle, Loader2 } from "lucide-react";
import { errorMessage } from "@/api/client";
import { Button } from "./Button";
import { EmptyState } from "./Panel";

interface Props<T> {
  query: UseQueryResult<T>;
  empty?: { icon: ReactNode; title: string; body?: string; action?: ReactNode };
  isEmpty?: (data: T) => boolean;
  children: (data: T) => ReactNode;
}

/** Loading, error and empty states for a query, so screens only render the happy path. */
export function QueryState<T>({ query, empty, isEmpty, children }: Props<T>) {
  if (query.isPending) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted">
        <Loader2 size={14} className="animate-spin" /> Loading…
      </div>
    );
  }
  if (query.isError) {
    return (
      <EmptyState
        icon={<AlertTriangle size={28} className="text-err" />}
        title="Couldn't load this"
        body={errorMessage(query.error)}
        action={<Button onClick={() => void query.refetch()}>Try again</Button>}
      />
    );
  }
  if (empty && isEmpty?.(query.data)) return <EmptyState {...empty} />;
  return <>{children(query.data)}</>;
}
