import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AppProvider } from './context/AppContext';
import { AllVendorsPage } from './pages/AllVendorsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { NewOnboardingPage } from './pages/NewOnboardingPage';
import { OverviewPage } from './pages/OverviewPage';
import { SettingsPage } from './pages/SettingsPage';
import { VendorDetailPage } from './pages/VendorDetailPage';
import { VerificationCenterPage } from './pages/VerificationCenterPage';
import { VerificationReportPage } from './pages/VerificationReportPage';
import { WorkflowExecutionPage } from './pages/WorkflowExecutionPage';

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/vendors" element={<AllVendorsPage />} />
            <Route path="/vendors/:id" element={<VendorDetailPage />} />
            <Route path="/vendors/:id/report" element={<VerificationReportPage />} />
            <Route path="/onboarding" element={<NewOnboardingPage />} />
            <Route path="/reviews" element={<VerificationCenterPage />} />
            <Route path="/executions" element={<WorkflowExecutionPage />} />
            <Route path="/executions/:id" element={<WorkflowExecutionPage />} />
            <Route path="/audit-logs" element={<AuditLogsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </AppProvider>
    </BrowserRouter>
  );
}
