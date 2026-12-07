import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * Providers for build-time server rendering (scripts/family-page-fallback.mjs).
 * Loaded through Vite like the pages themselves, so they share the same
 * react-query instance. Queries never run during a static render.
 */
export function SsrProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>{children}</TooltipProvider>
    </QueryClientProvider>
  );
}
