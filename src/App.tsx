import { AppProvider, useApp } from "./core/app";
import { Header, Kbd } from "./components/Header";
import { Palette } from "./components/Palette";
import { Toaster } from "./components/Toaster";
import { Logo } from "./components/Logo";
import { Home } from "./pages/Home";
import { ToolPage } from "./pages/ToolPage";
import { isMac } from "./lib/browser";

function Routes() {
  const { route, nonce } = useApp();
  return route ? <ToolPage key={route + ":" + nonce} id={route} /> : <Home />;
}

export function App() {
  return (
    <AppProvider>
      <div className="flex min-h-screen flex-col">
        <Header />
        <main className="flex-1"><Routes /></main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-[13.5px] text-muted sm:px-6 lg:px-8">
            <span className="flex items-center gap-2.5"><Logo size={22} /><b className="font-semibold text-ink">TabkitTool</b>Every tool runs in this browser. Nothing you paste is uploaded.</span>
            <span className="hidden items-center gap-1.5 sm:flex">Press <Kbd>/</Kbd> or <Kbd>{isMac ? "⌘" : "Ctrl"} K</Kbd> to search</span>
          </div>
        </footer>
      </div>
      <Palette />
      <Toaster />
    </AppProvider>
  );
}
