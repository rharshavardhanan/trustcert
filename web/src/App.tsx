import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { InstitutionPage } from "./pages/InstitutionPage";
import { LandingPage } from "./pages/LandingPage";
import { MobileWebappPage } from "./pages/MobileWebappPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { VerifyPage } from "./pages/VerifyPage";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/portal" element={<InstitutionPage />} />
        <Route path="/verify" element={<VerifyPage />} />
        <Route path="/mobile" element={<MobileWebappPage />} />
        <Route path="/verifier" element={<Navigate to="/verify" replace />} />
        <Route path="/institution" element={<Navigate to="/portal" replace />} />
        <Route path="/scan" element={<Navigate to="/mobile" replace />} />
      </Route>
    </Routes>
  );
}
