import { useQuery } from '@tanstack/react-query';
import { fetchHealthStatus } from '../lib/healthApi';

export const HEALTH_QUERY_KEY = ['system', 'health'] as const;

/**
 * Polls the SunsetOps backend health endpoint for API and database readiness.
 */
export function useHealthQuery() {
  return useQuery({
    queryKey: HEALTH_QUERY_KEY,
    queryFn: fetchHealthStatus,
    refetchInterval: 30_000,
    retry: 1,
  });
}
