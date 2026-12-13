import { Component, type ReactNode } from "react";

interface Props {
  /** What failed to display, e.g. "this assessment". */
  what: string;
  children: ReactNode;
}

/**
 * Keeps one record that cannot be displayed (for example a public form submission with
 * unexpected contents) from blanking the whole admin screen.
 */
class SectionErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(`Could not display ${this.props.what}:`, error);
  }

  render() {
    if (this.state.failed) {
      return (
        <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          Could not display {this.props.what}. The record is still saved; some of its answers are in an
          unexpected format.
        </p>
      );
    }
    return this.props.children;
  }
}

export default SectionErrorBoundary;
