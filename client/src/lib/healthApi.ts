import axios from 'axios';
import { apiClient } from './apiClient';

export type DatabaseStatus =
  'disconnected' | 'connected' | 'connecting' | 'disconnecting' | 'unknown';

export interface HealthResponse {
  status: 'ok' | 'degraded' | 'error';
  db?: DatabaseStatus;
  error?: string;
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
  database: {
    status: DatabaseStatus;
    readyState: number;
    name: string | null;
  };
}

/**
 * Fetches backend API and MongoDB health status from `GET /api/health`.
 * Accepts 200 (ok) as well as structured 500/503 health reports when the DB is disconnected.
 */
export async function fetchHealthStatus(): Promise<HealthResponse> {
  try {
    const response = await apiClient.get<HealthResponse>('/health');
    return response.data;
  } catch (error) {
    if (
      axios.isAxiosError<HealthResponse>(error) &&
      (error.response?.status === 500 || error.response?.status === 503) &&
      error.response.data?.database
    ) {
      return error.response.data;
    }
    throw error;
  }
}
