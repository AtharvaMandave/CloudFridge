import axios from 'axios';
import { apiClient } from './apiClient';

export type DatabaseStatus = 'disconnected' | 'connected' | 'connecting' | 'disconnecting' | 'unknown';

export interface HealthResponse {
  status: 'ok' | 'degraded';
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
 * Accepts both 200 (ok) and 503 (degraded) JSON payloads as valid health reports.
 */
export async function fetchHealthStatus(): Promise<HealthResponse> {
  try {
    const response = await apiClient.get<HealthResponse>('/health');
    return response.data;
  } catch (error) {
    if (axios.isAxiosError<HealthResponse>(error) && error.response?.status === 503 && error.response.data) {
      return error.response.data;
    }
    throw error;
  }
}
