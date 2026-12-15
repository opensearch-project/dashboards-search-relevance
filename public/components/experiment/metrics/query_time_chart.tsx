/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import {
  EuiCallOut,
  EuiPanel,
  EuiSpacer,
  EuiText,
  EuiTitle,
  useIsWithinBreakpoints,
} from '@elastic/eui';
import { useOpenSearchDashboards } from '../../../../../../src/plugins/opensearch_dashboards_react/public';
import { AppPluginStartDependencies } from '../../../types';
import { formatTook } from '../../../utils/took';

export interface QueryTimeInput {
  queryText: string;
  took?: number;
  status?: string;
  /** When the query's evaluation result was written; orders queries by when they ran. */
  timestamp?: string;
}

export interface QueryTimePoint {
  run: number;
  queryText: string;
  took: number;
  status: string;
}

export interface QueryTimeStats {
  median: number;
  p95: number;
  average: number;
}

/**
 * One point per query that has a took, numbered in the order the queries ran (by timestamp).
 * Queries without a timestamp follow in their original order.
 */
export const buildQueryTimePoints = (queries: QueryTimeInput[]): QueryTimePoint[] => {
  const runTime = (query: QueryTimeInput) => {
    const time = query.timestamp ? Date.parse(query.timestamp) : NaN;
    return Number.isNaN(time) ? Infinity : time;
  };
  return queries
    .map((query, index) => ({ query, index, time: runTime(query) }))
    .filter(
      ({ query }) =>
        typeof query.took === 'number' && Number.isFinite(query.took) && query.took >= 0
    )
    .sort((a, b) => (a.time === b.time ? a.index - b.index : a.time < b.time ? -1 : 1))
    .map(({ query }, index) => ({
      run: index + 1,
      queryText: query.queryText,
      took: query.took as number,
      status: query.status ?? 'success',
    }));
};

/** Nearest-rank percentile, so the value is always a time some query actually took. */
const percentile = (sorted: number[], p: number): number =>
  sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];

export const computeQueryTimeStats = (points: QueryTimePoint[]): QueryTimeStats | undefined => {
  if (points.length === 0) {
    return undefined;
  }
  const sorted = points.map((point) => point.took).sort((a, b) => a - b);
  return {
    median: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    average: sorted.reduce((sum, took) => sum + took, 0) / sorted.length,
  };
};

export interface QueryTimeSpecOptions {
  // Narrow (phone-width) layout: shorter axis titles and line labels, and smaller points, so a
  // few hundred queries don't merge into one blob across a phone-width plot.
  compact?: boolean;
}

export const buildQueryTimeSpec = (
  points: QueryTimePoint[],
  stats: QueryTimeStats,
  { compact = false }: QueryTimeSpecOptions = {}
) => {
  // symlog behaves like a log scale but still shows the many 0 ms queries.
  const y = {
    field: 'took',
    type: 'quantitative',
    title: compact ? 'ms' : 'Time taken (ms)',
    scale: { type: 'symlog' },
  };
  const referenceLines = [
    { label: `Median ${formatTook(stats.median)}`, took: stats.median, dash: [] },
    {
      label: `${compact ? 'p95' : '95th percentile'} ${formatTook(stats.p95)}`,
      took: stats.p95,
      dash: [6, 4],
    },
  ];

  return {
    $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
    description: 'Time OpenSearch took for each query, in the order the queries ran.',
    autosize: { type: 'fit', contains: 'padding' },
    layer: [
      {
        data: { values: points },
        mark: {
          type: 'line',
          interpolate: 'linear',
          point: { size: compact ? 10 : 30 },
          strokeWidth: 1,
        },
        encoding: {
          x: {
            field: 'run',
            type: 'quantitative',
            title: compact ? 'Run order' : 'Query, in the order it ran',
            scale: { domain: [1, Math.max(points.length, 2)] },
            axis: { tickMinStep: 1, format: 'd', ...(compact && { tickCount: 4 }) },
          },
          y,
          tooltip: [
            { field: 'run', type: 'quantitative', title: 'Run order' },
            { field: 'queryText', type: 'nominal', title: 'Query' },
            { field: 'took', type: 'quantitative', title: 'Time taken (ms)' },
            { field: 'status', type: 'nominal', title: 'Status' },
          ],
        },
      },
      {
        data: { values: referenceLines },
        mark: { type: 'rule', color: '#69707D', strokeWidth: 1.5 },
        encoding: {
          y,
          // The lines are labeled by a key above the plot rather than by text on the plot:
          // most queries take about the median, so the data line runs right through any
          // label placed beside the median line.
          strokeDash: {
            field: 'label',
            type: 'nominal',
            sort: referenceLines.map((line) => line.label),
            scale: {
              domain: referenceLines.map((line) => line.label),
              range: referenceLines.map((line) => line.dash),
            },
            legend: {
              orient: 'top',
              direction: 'horizontal',
              title: null,
              symbolType: 'stroke',
              symbolStrokeColor: '#69707D',
              symbolStrokeWidth: 1.5,
              symbolSize: 300,
              labelFontWeight: 'bold',
              labelColor: '#69707D',
              // Vega truncates legend labels at 160px by default, cutting off "95th percentile".
              labelLimit: 0,
            },
          },
        },
      },
    ],
    config: { kibana: { renderer: 'svg' } },
  };
};

const renderError = (message?: string | null) => (
  <EuiCallOut title="Unable to render the query time chart" color="danger" iconType="alert">
    <p>{message || 'The chart could not be rendered.'}</p>
  </EuiCallOut>
);

interface QueryTimeChartProps {
  queries: QueryTimeInput[];
}

export const QueryTimeChart: React.FC<QueryTimeChartProps> = ({ queries }) => {
  const {
    services: {
      expressions: { ReactExpressionRenderer },
    },
  } = useOpenSearchDashboards<Pick<AppPluginStartDependencies, 'expressions'>>();

  const points = useMemo(() => buildQueryTimePoints(queries), [queries]);
  const stats = useMemo(() => computeQueryTimeStats(points), [points]);
  const compact = useIsWithinBreakpoints(['xs', 's']);
  // The vega expression's spec argument is a string containing the JSON specification.
  const expression = useMemo(
    () =>
      stats
        ? `vega spec=${JSON.stringify(
            JSON.stringify(buildQueryTimeSpec(points, stats, { compact }))
          )}`
        : '',
    [points, stats, compact]
  );

  return (
    <EuiPanel data-test-subj="queryTimeChart">
      <EuiTitle size="s">
        <h2>Query Time</h2>
      </EuiTitle>
      <EuiSpacer size="s" />
      {!stats ? (
        <EuiText size="s" color="subdued">
          No query times recorded for this experiment.
        </EuiText>
      ) : (
        <>
          <EuiText size="s" color="subdued">
            How long OpenSearch took to run each of {points.length}{' '}
            {points.length === 1 ? 'query' : 'queries'}, in the order they ran. Median{' '}
            {formatTook(stats.median)}, 95th percentile {formatTook(stats.p95)}, average{' '}
            {formatTook(stats.average)}. The first queries are often slower while caches warm up,
            which pulls the average above the median.
          </EuiText>
          <EuiSpacer size="s" />
          <div role="region" aria-label="Time taken per query in run order" style={{ height: 280 }}>
            <ReactExpressionRenderer expression={expression} renderError={renderError} />
          </div>
        </>
      )}
    </EuiPanel>
  );
};
