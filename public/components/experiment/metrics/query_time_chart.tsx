/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { EuiPanel, EuiSpacer, EuiText, EuiTitle } from '@elastic/eui';
import { QueryEvaluation } from '../../../types/index';
import { averageTook, formatTook } from '../../../utils/took';
import { VegaChart, useCompactChart } from './vega_chart';

type QueryTimeInput = Pick<QueryEvaluation, 'queryText' | 'took' | 'timestamp'> & {
  status?: string;
};

interface QueryTimePoint {
  run: number;
  queryText: string;
  took: number;
  status: string;
}

interface QueryTimeStats {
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
  // took is already validated when the evaluation is parsed (parseTook): a time, or undefined.
  // sort is stable, so queries that ran at the same time keep their original order.
  return queries
    .filter((query) => query.took !== undefined)
    .map((query) => ({ query, time: runTime(query) }))
    .sort((a, b) => (a.time === b.time ? 0 : a.time < b.time ? -1 : 1))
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
    average: averageTook(sorted) ?? 0,
  };
};

/**
 * The chart's Vega-Lite spec. The compact (phone-width) layout has shorter axis titles and line
 * labels, and smaller points, so a few hundred queries don't merge into one blob.
 */
export const buildQueryTimeSpec = (
  points: QueryTimePoint[],
  stats: QueryTimeStats,
  { compact = false }: { compact?: boolean } = {}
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
  const lineLabels = referenceLines.map((line) => line.label);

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
            scale: {
              domain: lineLabels,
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

interface QueryTimeChartProps {
  queries: QueryTimeInput[];
}

export const QueryTimeChart: React.FC<QueryTimeChartProps> = ({ queries }) => {
  const compact = useCompactChart();
  const points = useMemo(() => buildQueryTimePoints(queries), [queries]);
  const stats = useMemo(() => computeQueryTimeStats(points), [points]);
  const spec = useMemo(
    () => stats && buildQueryTimeSpec(points, stats, { compact }),
    [points, stats, compact]
  );

  return (
    <EuiPanel data-test-subj="queryTimeChart">
      <EuiTitle size="s">
        <h2>Query Time</h2>
      </EuiTitle>
      <EuiSpacer size="s" />
      {!stats || !spec ? (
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
          <VegaChart
            spec={spec}
            height={280}
            ariaLabel="Time taken per query in run order"
            errorTitle="Unable to render the query time chart"
          />
        </>
      )}
    </EuiPanel>
  );
};
