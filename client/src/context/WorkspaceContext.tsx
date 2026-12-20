import { useState, type ReactNode } from 'react';
import { useProjectsQuery } from '../hooks/useSunsetOpsQueries';
import { WorkspaceContext } from './workspaceContextInstance';

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [selectedProject, setSelectedProject] = useState<string>('');
  const [selectedEnvironment, setSelectedEnvironment] = useState<string>('production');
  const { data: projects = [] } = useProjectsQuery();

  const activeProjectRecord = projects.find((p) => p.projectId === selectedProject);
  const availableEnvironments = activeProjectRecord?.environments?.length
    ? activeProjectRecord.environments
    : ['production', 'staging', 'development'];

  return (
    <WorkspaceContext.Provider
      value={{
        selectedProject,
        setSelectedProject,
        selectedEnvironment,
        setSelectedEnvironment,
        projects,
        availableEnvironments,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}
