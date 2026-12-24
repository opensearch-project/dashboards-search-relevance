/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { CoreStart } from '../../../../../../src/core/public';
import { extractUserMessageFromError, ServiceEndpoints } from '../../../../common';
import { useOpenSearchDashboards } from '../../../../../../src/plugins/opensearch_dashboards_react/public';

export interface JudgmentItem {
  id: string;
  name: string;
  type: string;
  status: string;
  timestamp: string;
  // Number of queries that had at least one document fail to be rated. Used to decide
  // whether the retry action should be shown for this judgment (only when > 0).
  failedQueries: number;
}

export const useJudgmentList = (http: CoreStart['http'], dataSourceId?: string | null) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [judgments, setJudgments] = useState<JudgmentItem[]>([]);
  const [tableData, setTableData] = useState<JudgmentItem[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const { services } = useOpenSearchDashboards();

  const queryParams = dataSourceId ? { query: { dataSourceId } } : {};

  // Clear cached data when dataSourceId changes so findJudgments re-fetches
  useEffect(() => {
    setJudgments([]);
    setTableData([]);
    previousJudgments.current = [];
    setError(null);
    setRefreshKey((prev) => prev + 1);
  }, [dataSourceId]);

  // Polling state
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const previousJudgments = useRef<JudgmentItem[]>([]);
  const [isBackgroundRefreshing, setIsBackgroundRefreshing] = useState(false);
  const pollingStartTime = useRef<number>(0);
  const errorCount = useRef<number>(0);
  const MAX_POLLING_DURATION = 10 * 60 * 1000;
  const MAX_ERRORS = 3;

  // Treat both PROCESSING (initial generation) and RETRYING (retry in progress) as in-progress
  // states, so the list keeps auto-refreshing until the judgment settles.
  const hasProcessing = judgments.some(
    (judgment) => judgment.status === 'PROCESSING' || judgment.status === 'RETRYING'
  );

  const mapJudgmentFields = (obj: any): JudgmentItem => {
    return {
      id: obj._source.id,
      name: obj._source.name,
      type: obj._source.type,
      status: obj._source.status,
      timestamp: obj._source.timestamp,
      // failedQueries is stored on the judgment metadata; default to 0 when absent.
      failedQueries: Number(obj._source.metadata?.failedQueries ?? 0),
    };
  };

  // Filter a full list for display only — never use the result to overwrite the cache.
  // Caching a search-filtered subset would drop rows (and can stop PROCESSING polling)
  // when the user clears the search box.
  const filterJudgments = (items: JudgmentItem[], search?: string): JudgmentItem[] => {
    const term = search?.trim().toLowerCase();
    if (!term) {
      return items;
    }
    return items.filter(
      (item) => item.name.toLowerCase().includes(term) || item.id.toLowerCase().includes(term)
    );
  };

  const startPolling = useCallback(() => {
    if (intervalRef.current) return;
    pollingStartTime.current = Date.now();

    intervalRef.current = setInterval(async () => {
      if (
        Date.now() - pollingStartTime.current > MAX_POLLING_DURATION ||
        errorCount.current >= MAX_ERRORS
      ) {
        clearInterval(intervalRef.current!);
        intervalRef.current = null;
        setIsBackgroundRefreshing(false);
        return;
      }

      if (isBackgroundRefreshing) return;

      setIsBackgroundRefreshing(true);
      try {
        const response = await http.get(ServiceEndpoints.Judgments, queryParams);
        const updatedList = response ? response.hits.hits.map(mapJudgmentFields) : [];
        errorCount.current = 0;

        if (previousJudgments.current.length > 0) {
          const completions = updatedList.filter((curr) => {
            const prev = previousJudgments.current.find((p) => p.id === curr.id);
            const wasInProgress = prev?.status === 'PROCESSING' || prev?.status === 'RETRYING';
            return wasInProgress && curr.status === 'COMPLETED';
          });

          completions.forEach((judgment) => {
            services.notifications?.toasts.addSuccess({
              title: 'Judgment Completed',
              text: `Judgment ${judgment.name} has completed successfully.`,
            });
          });
        }

        if (JSON.stringify(previousJudgments.current) !== JSON.stringify(updatedList)) {
          previousJudgments.current = updatedList;
          setJudgments(updatedList);
          setTableData(updatedList);
          setRefreshKey((prev) => prev + 1);
        }

        if (
          !updatedList.some(
            (judgment) => judgment.status === 'PROCESSING' || judgment.status === 'RETRYING'
          )
        ) {
          clearInterval(intervalRef.current!);
          intervalRef.current = null;
        }
      } catch (err) {
        console.error('Background refresh failed:', err);
        errorCount.current++;
      } finally {
        setIsBackgroundRefreshing(false);
      }
    }, 15000);
  }, [http, services.notifications, dataSourceId]);

  useEffect(() => {
    if (hasProcessing && !intervalRef.current) {
      startPolling();
    }
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [hasProcessing, startPolling]);

  const findJudgments = useCallback(
    async (search?: string) => {
      // Use tableData if available (from polling or previous fetch). Always filter from the
      // full cached list so search never permanently shrinks the cache.
      if (tableData.length > 0) {
        const filteredList = filterJudgments(tableData, search);
        return {
          total: filteredList.length,
          hits: filteredList,
        };
      }

      setIsLoading(true);
      setError(null);
      try {
        const response = await http.get(ServiceEndpoints.Judgments, queryParams);
        const list = response ? response.hits.hits.map(mapJudgmentFields) : [];
        // Always cache the full unfiltered list. Search only affects the returned hits so
        // clearing the search box (or remounting with an empty term) restores all rows.
        // Keeping the full list also preserves hasProcessing for background polling.
        setJudgments(list);
        setTableData(list);

        const filteredList = filterJudgments(list, search);
        return {
          total: filteredList.length,
          hits: filteredList,
        };
      } catch (err) {
        console.error('Failed to load judgment lists.', err);
        const errorMessage = extractUserMessageFromError(err);
        setError(errorMessage || 'Failed to load judgment lists due to an unknown error.');
        return {
          total: 0,
          hits: [],
        };
      } finally {
        setIsLoading(false);
      }
    },
    [http, tableData, dataSourceId]
  );

  const deleteJudgment = useCallback(
    async (id: string) => {
      setIsLoading(true);
      try {
        await http.delete(`${ServiceEndpoints.Judgments}/${id}`, queryParams);
        setError(null);
        setJudgments((prev) => prev.filter((j) => j.id !== id));
        setTableData((prev) => prev.filter((j) => j.id !== id));
        previousJudgments.current = previousJudgments.current.filter((j) => j.id !== id);
        setRefreshKey((prev) => prev + 1);
        return true;
      } catch (err) {
        console.error('Failed to delete judgment', err);
        setError(extractUserMessageFromError(err) || 'Failed to delete judgment');
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [http, dataSourceId]
  );

  const retryJudgment = useCallback(
    async (judgment: JudgmentItem) => {
      try {
        await http.post(`${ServiceEndpoints.JudgmentRetry}/${judgment.id}`, queryParams);
        services.notifications?.toasts.addSuccess({
          title: 'Retry started',
          text: `Re-scoring failed documents for judgment "${judgment.name}".`,
        });
        // Optimistically mark the row as RETRYING so the status updates immediately and
        // the polling loop (driven by hasProcessing) picks it up until it settles.
        const markRetrying = (list: JudgmentItem[]) =>
          list.map((j) => (j.id === judgment.id ? { ...j, status: 'RETRYING' } : j));
        setJudgments((prev) => markRetrying(prev));
        setTableData((prev) => markRetrying(prev));
        setRefreshKey((prev) => prev + 1);
        return true;
      } catch (err) {
        // Surface the backend reason (e.g. no failed documents, retry already in progress).
        const message = extractUserMessageFromError(err) || 'Failed to retry judgment';
        services.notifications?.toasts.addDanger({
          title: 'Retry failed',
          text: message,
        });
        return false;
      }
    },
    [http, services.notifications, dataSourceId]
  );

  return {
    isLoading,
    error,
    judgments,
    hasProcessing,
    isBackgroundRefreshing,
    refreshKey,
    findJudgments,
    deleteJudgment,
    retryJudgment,
  };
};
