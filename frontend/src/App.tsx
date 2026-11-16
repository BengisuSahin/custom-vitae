import { Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import AnalysisPage from "./pages/AnalysisPage";
import DashboardPage from "./pages/DashboardPage";
import EditorPage from "./pages/EditorPage";
import JobPostsPage from "./pages/JobPostsPage";
import MasterCvPage from "./pages/MasterCvPage";
import NewApplicationPage from "./pages/NewApplicationPage";
import VersionsPage from "./pages/VersionsPage";

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/master" element={<MasterCvPage />} />
        <Route path="/job-posts" element={<JobPostsPage />} />
        <Route path="/new" element={<NewApplicationPage />} />
        <Route path="/applications/:id/analysis" element={<AnalysisPage />} />
        <Route path="/applications/:id/versions" element={<VersionsPage />} />
        <Route path="/versions/:versionId/edit" element={<EditorPage />} />
        <Route path="*" element={<p className="muted">Page not found.</p>} />
      </Routes>
    </Layout>
  );
}
