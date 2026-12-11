import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { AlertTriangle, Loader2 } from "lucide-react";
import { ApiError, errorMessage } from "@/api/client";
import { Button } from "./Button";
import { EmptyState } from "./Panel";

interface Props<T> {
  query: UseQueryResult<T>;
  empty?: { icon: ReactNode; title: string; body?: string; action?: ReactNode };
  isEmpty?: (data: T) => boolean;
  children: (data: T) => ReactNode;
}

function QueryError({ error, retry }: { error: unknown; retry: () => void }) {
  // A 404 on a whole list means the server doesn't have this endpoint yet (older server).
  if (error instanceof ApiError && error.status === 404) {
    return (
      <EmptyState
        icon={<AlertTriangle size={28} className="text-warn" />}
        title="Not available on this server yet"
        body="The pipeline server doesn't provide this yet. It will appear once the server is updated."
      />
    );
  }
  return (
    <EmptyState
      icon={<AlertTriangle size={28} className="text-err" />}
      title="Couldn't load this"
      body={errorMessage(error)}
      action={<Button onClick={retry}>Try again</Button>}
    />
  );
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
  if (query.isError) return <QueryError error={query.error} retry={() => void query.refetch()} />;
  if (empty && isEmpty?.(query.data)) return <EmptyState {...empty} />;
  return <>{children(query.data)}</>;
}
