import { AppProvider, useApp } from "./core/app";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { TabBar } from "./components/TabBar";
import { Palette } from "./components/Palette";
import { Toaster } from "./components/Toaster";
import { Home } from "./pages/Home";
import { ToolPage } from "./pages/ToolPage";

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
        <Footer />
      </div>
      <TabBar />
      <Palette />
      <Toaster />
    </AppProvider>
  );
}
