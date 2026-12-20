import { createContext } from 'react';
import type { ProjectRecord } from '../types/api';

export interface WorkspaceContextValue {
  selectedProject: string;
  setSelectedProject: (project: string) => void;
  selectedEnvironment: string;
  setSelectedEnvironment: (env: string) => void;
  projects: ProjectRecord[];
  availableEnvironments: string[];
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
