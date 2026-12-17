import { AppProvider, useApp } from "./core/app";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { TabBar } from "./components/TabBar";
import { Palette } from "./components/Palette";
import { Toaster } from "./components/Toaster";
import { Home } from "./pages/Home";
import { ToolPage } from "./pages/ToolPage";
import { HistoryPage } from "./pages/HistoryPage";
import { useEffect } from "react";
import { initHistory } from "./lib/history";

function Routes() {
  const { route, nonce } = useApp();
  if (route === "history") return <HistoryPage />;
  return route ? <ToolPage key={route + ":" + nonce} id={route} /> : <Home />;
}

export function App() {
  useEffect(() => { void initHistory(); }, []);
  return (
    <AppProvider>
      <div className="flex min-h-screen flex-col">
        <Header />
        <main className="flex-1"><Routes /></main>
        <Footer />
      </div>
      <TabBar />
      <Palette />
      <Toaster />
    </AppProvider>
  );
}
