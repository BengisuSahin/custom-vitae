import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth";
import Layout from "./components/Layout";
import AccountPage from "./pages/AccountPage";
import AnalysisPage from "./pages/AnalysisPage";
import AuthPage from "./pages/AuthPage";
import DashboardPage from "./pages/DashboardPage";
import EditorPage from "./pages/EditorPage";
import JobPostsPage from "./pages/JobPostsPage";
import MasterCvPage from "./pages/MasterCvPage";
import NewApplicationPage from "./pages/NewApplicationPage";
import VersionsPage from "./pages/VersionsPage";

export default function App() {
  const { user } = useAuth();
  const location = useLocation();

  if (user === undefined) {
    return <div className="splash" role="status"><span className="spinner" aria-hidden="true" />Loading…</div>;
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="*" element={<Navigate to="/login" replace state={{ from: location.pathname + location.search }} />} />
      </Routes>
    );
  }

  return (
    <Layout>
      <Routes key={user.id}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/master" element={<MasterCvPage />} />
        <Route path="/job-posts" element={<JobPostsPage />} />
        <Route path="/new" element={<NewApplicationPage />} />
        <Route path="/applications/:id/analysis" element={<AnalysisPage />} />
        <Route path="/applications/:id/versions" element={<VersionsPage />} />
        <Route path="/versions/:versionId/edit" element={<EditorPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route path="/signup" element={<Navigate to="/" replace />} />
        <Route path="*" element={<p className="muted">Page not found.</p>} />
      </Routes>
    </Layout>
  );
}
