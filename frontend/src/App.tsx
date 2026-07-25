import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { LandingPage } from "./pages/Landing";

// The landing page is eager: it is the entry point and its LCP is what most visitors measure.
// Verify pulls in the QR and PDF machinery and Portal pulls in the key tooling, so both are split
// out rather than taxing a visitor who only reads the home page.
const VerifyPage = lazy(() => import("./pages/Verify").then((m) => ({ default: m.VerifyPage })));
const PortalPage = lazy(() => import("./pages/Portal").then((m) => ({ default: m.PortalPage })));

function RouteFallback() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-20">
      <div className="panel h-72 animate-pulse" aria-label="Loading" />
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={<LandingPage />} />

        <Route
          path="/verify"
          element={
            <Suspense fallback={<RouteFallback />}>
              <VerifyPage />
            </Suspense>
          }
        />
        {/* QR codes and shared links land here directly and verify on arrival. */}
        <Route
          path="/verify/:certId"
          element={
            <Suspense fallback={<RouteFallback />}>
              <VerifyPage />
            </Suspense>
          }
        />
        <Route
          path="/portal"
          element={
            <Suspense fallback={<RouteFallback />}>
              <PortalPage />
            </Suspense>
          }
        />

        {/* Routes from the previous build. Kept so existing QR codes, bookmarks and any demo
            script still resolve after the three verification surfaces were merged into one. */}
        <Route path="/mobile" element={<Navigate to="/verify" replace />} />
        <Route path="/scan" element={<Navigate to="/verify" replace />} />
        <Route path="/verifier" element={<Navigate to="/verify" replace />} />
        <Route path="/onboarding" element={<Navigate to="/portal" replace />} />
        <Route path="/institution" element={<Navigate to="/portal" replace />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
