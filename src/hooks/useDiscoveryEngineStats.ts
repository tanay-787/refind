import { useMemo } from 'react';
import { useJobJournalStore } from './useJobJournalStore';

export interface DiscoveryEngineStats {
  completedCount: number;
  pendingCount: number;
  failedCount: number;
  totalJobs: number;
  readyPercentage: number;
  chartData: {
    label: string;
    value: number;
    max: number;
    color: string;
  }[];
}

/**
 * Pure derived selector over the single useJobJournalStore adapter.
 * Zero SQLite polling, zero duplicate live queries.
 */
export function useDiscoveryEngineStats(_options?: { enabled?: boolean }): DiscoveryEngineStats {
  const counts = useJobJournalStore((state) => state.counts);

  const completedCount = counts.completed;
  const pendingCount = counts.pending;
  const failedCount = counts.failed;
  const totalJobs = Math.max(completedCount + pendingCount + failedCount, 1);
  const readyPercentage = Math.round((completedCount / totalJobs) * 100);

  const chartData = useMemo(
    () => [
      { label: 'Search Ready', value: completedCount, max: totalJobs, color: '#10B981' },
      { label: 'Pending', value: pendingCount, max: totalJobs, color: '#F59E0B' },
      { label: 'Failed', value: failedCount, max: totalJobs, color: '#EF4444' },
    ],
    [completedCount, pendingCount, failedCount, totalJobs],
  );

  return {
    completedCount,
    pendingCount,
    failedCount,
    totalJobs,
    readyPercentage,
    chartData,
  };
}
