import { Component, type ErrorInfo, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "./Button";
import { EmptyState } from "./Panel";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * One screen throwing must not blank the whole window: show the error and a Reload button
 * instead. AppShell keys this by route, so moving to another screen clears it.
 */
export class ScreenErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Screen crashed:", error, info.componentStack);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <EmptyState
        icon={<TriangleAlert size={28} />}
        title="This screen hit an error"
        body={error.message}
        action={<Button onClick={() => window.location.reload()}>Reload</Button>}
      />
    );
  }
}
