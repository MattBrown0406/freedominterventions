import { Component, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

const RELOAD_FLAG = "fi_chunk_reload_at";

// A page file that fails to download: a flaky mobile connection, or a tab left open while
// the site was republished (the old page files no longer exist).
const isChunkLoadError = (error: unknown) =>
  /dynamically imported module|importing a module script failed|loading chunk|error loading dynamically/i
    .test(error instanceof Error ? error.message : String(error));

interface Props {
  resetKey: string;
  children: ReactNode;
}

/**
 * Without this, any error while showing a page leaves a family looking at a blank white
 * screen. They get a way forward instead: reload, or call.
 */
class Boundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("Page failed to display:", error);
    if (!isChunkLoadError(error)) return;
    // A fresh load picks up the current page files. Once per minute at most, so a
    // connection that stays down cannot cause a reload loop.
    try {
      const last = Number(window.sessionStorage.getItem(RELOAD_FLAG) || 0);
      if (Date.now() - last < 60_000) return;
      window.sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
      window.location.reload();
    } catch {
      // Storage blocked: leave the message on screen rather than risk a loop.
    }
  }

  componentDidUpdate(previous: Props) {
    // Moving to another page clears the message.
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto my-[15vh] max-w-lg p-6 text-center leading-relaxed">
        <p className="text-lg font-semibold">This page didn't finish loading.</p>
        <p>
          <a href="" className="underline">Reload the page</a> or call Matt directly at{" "}
          <a href="tel:+14582988000" className="underline">(458) 298-8000</a>.
        </p>
      </div>
    );
  }
}

const AppErrorBoundary = ({ children }: { children: ReactNode }) => {
  const { pathname } = useLocation();
  return <Boundary resetKey={pathname}>{children}</Boundary>;
};

export default AppErrorBoundary;
