import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { AssessmentHistoryPage } from './pages/AssessmentHistoryPage';
import { DependencyMapPage } from './pages/DependencyMapPage';
import { MigrationTasksPage } from './pages/MigrationTasksPage';
import { OverviewPage } from './pages/OverviewPage';
import { ProjectsAndServicesPage } from './pages/ProjectsAndServicesPage';
import { RetirementAssessmentPage } from './pages/RetirementAssessmentPage';
import { TrafficExplorerPage } from './pages/TrafficExplorerPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WorkspaceProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<AppLayout />}>
              <Route index element={<OverviewPage />} />
              <Route path="services" element={<ProjectsAndServicesPage />} />
              <Route path="dependency-map" element={<DependencyMapPage />} />
              <Route path="traffic" element={<TrafficExplorerPage />} />
              <Route path="assessments" element={<RetirementAssessmentPage />} />
              <Route path="history" element={<AssessmentHistoryPage />} />
              <Route path="tasks" element={<MigrationTasksPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </WorkspaceProvider>
    </QueryClientProvider>
  );
}

export default App;
