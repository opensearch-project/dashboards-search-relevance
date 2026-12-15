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
import { MetricsCollection } from '../../../types/index';
import { getBaseMetricName } from './metrics_summary';

// Metrics plotted, in legend order. All are bounded to [0, 1]; DCG is not, so it's left out.
export const DISTRIBUTION_METRICS = ['coverage', 'precision', 'recall', 'map', 'mrr', 'ndcg'];

export interface MetricValueRow {
  metric: string;
  value: number;
}

/**
 * Flattens per-query metrics into one row per (metric, query) value, keeping only the
 * distribution metrics with numeric values.
 */
export const buildMetricValueRows = (metrics: MetricsCollection): MetricValueRow[] =>
  metrics.flatMap((queryMetrics) =>
    Object.entries(queryMetrics)
      .filter(
        ([name, value]) =>
          DISTRIBUTION_METRICS.includes(getBaseMetricName(name)) &&
          typeof value === 'number' &&
          Number.isFinite(value)
      )
      .map(([name, value]) => ({ metric: name, value: value as number }))
  );

/** Metric names present in the rows, ordered as in DISTRIBUTION_METRICS. */
export const orderedMetricNames = (rows: MetricValueRow[]): string[] =>
  Array.from(new Set(rows.map((row) => row.metric))).sort(
    (a, b) =>
      DISTRIBUTION_METRICS.indexOf(getBaseMetricName(a)) -
      DISTRIBUTION_METRICS.indexOf(getBaseMetricName(b))
  );

export const SHOWN_METRICS_PARAM = 'shownMetrics';

export interface MetricsDistributionSpecOptions {
  // Narrow (phone-width) layout: the legend moves below the plot and the y-axis title is
  // dropped, so the curves get the full width of the panel.
  compact?: boolean;
}

export const buildMetricsDistributionSpec = (
  rows: MetricValueRow[],
  { compact = false }: MetricsDistributionSpecOptions = {}
) => {
  const metricNames = orderedMetricNames(rows);
  return {
    $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
    description: 'Distribution of per-query scores for each metric.',
    autosize: { type: 'fit', contains: 'padding' },
    data: { values: rows },
    // Clicking a metric in the legend toggles it on or off. Every metric starts selected (shown),
    // and with empty: false below, turning them all off hides every line.
    params: [
      {
        name: SHOWN_METRICS_PARAM,
        select: { type: 'point', fields: ['metric'], toggle: 'true' },
        bind: 'legend',
        value: metricNames.map((metric) => ({ metric })),
      },
    ],
    transform: [
      {
        density: 'value',
        groupby: ['metric'],
        extent: [0, 1],
        steps: 100,
        as: ['value', 'density'],
      },
      // Scale each metric's curve so its peak is 1. Otherwise a tightly clustered metric
      // (e.g. Coverage, mostly 1.0) spikes and flattens the curves of more spread-out metrics.
      {
        joinaggregate: [{ op: 'max', field: 'density', as: 'maxDensity' }],
        groupby: ['metric'],
      },
      {
        calculate: 'datum.maxDensity > 0 ? datum.density / datum.maxDensity : 0',
        as: 'relativeDensity',
      },
    ],
    // A lightly filled area under each curve, with a solid line along its top edge.
    mark: { type: 'area', interpolate: 'monotone', line: { strokeWidth: 2 } },
    encoding: {
      x: {
        field: 'value',
        type: 'quantitative',
        title: 'Score',
        scale: { domain: [0, 1] },
        ...(compact && { axis: { tickCount: 5 } }),
      },
      y: {
        field: 'relativeDensity',
        type: 'quantitative',
        // On a phone the description above the chart explains the y axis, so its title
        // isn't worth the width it takes from the plot.
        title: compact ? null : 'Relative density',
        scale: { domain: [0, 1] },
        ...(compact && { axis: { tickCount: 3 } }),
        // Overlay the curves (like ggplot2's geom_density) rather than stacking the areas.
        stack: null,
      },
      color: {
        field: 'metric',
        type: 'nominal',
        title: 'Metric',
        sort: metricNames,
        // A legend on the right takes about a third of a phone-width panel; below the plot,
        // in rows of two, it costs only height. (Three columns overflow the ~275px panel that
        // a 390px phone leaves after the side navigation.)
        ...(compact && {
          legend: { orient: 'bottom', direction: 'horizontal', columns: 2, title: null },
        }),
      },
      // opacity fades both the line and the fill of a metric that's toggled off;
      // fillOpacity keeps the fill light so overlapping curves stay readable.
      opacity: {
        condition: { param: SHOWN_METRICS_PARAM, empty: false, value: 1 },
        value: 0.08,
      },
      fillOpacity: {
        condition: { param: SHOWN_METRICS_PARAM, empty: false, value: 0.15 },
        value: 0,
      },
      tooltip: [
        { field: 'metric', type: 'nominal', title: 'Metric' },
        { field: 'value', type: 'quantitative', title: 'Score', format: '.2f' },
        {
          field: 'relativeDensity',
          type: 'quantitative',
          title: 'Relative density',
          format: '.2f',
        },
      ],
    },
    config: { kibana: { renderer: 'svg' } },
  };
};

const renderError = (message?: string | null) => (
  <EuiCallOut
    title="Unable to render the metrics distribution chart"
    color="danger"
    iconType="alert"
  >
    <p>{message || 'The chart could not be rendered.'}</p>
  </EuiCallOut>
);

interface MetricsDistributionChartProps {
  metrics: MetricsCollection;
}

export const MetricsDistributionChart: React.FC<MetricsDistributionChartProps> = ({ metrics }) => {
  const {
    services: {
      expressions: { ReactExpressionRenderer },
    },
  } = useOpenSearchDashboards<Pick<AppPluginStartDependencies, 'expressions'>>();

  const compact = useIsWithinBreakpoints(['xs', 's']);
  const rows = useMemo(() => buildMetricValueRows(metrics), [metrics]);
  // The vega expression's spec argument is a string containing the JSON specification.
  const expression = useMemo(
    () =>
      `vega spec=${JSON.stringify(
        JSON.stringify(buildMetricsDistributionSpec(rows, { compact }))
      )}`,
    [rows, compact]
  );

  return (
    <EuiPanel data-test-subj="metricsDistributionChart">
      <EuiTitle size="s">
        <h2>Metrics Distribution</h2>
      </EuiTitle>
      <EuiSpacer size="s" />
      {rows.length === 0 ? (
        <EuiText size="s" color="subdued">
          No numeric metric values to chart yet.
        </EuiText>
      ) : (
        <>
          <EuiText size="s" color="subdued">
            How per-query scores are spread across {metrics.length}{' '}
            {metrics.length === 1 ? 'query' : 'queries'}. Each curve is scaled so its peak is 1,
            which marks where most queries land for that metric. {compact ? 'Tap' : 'Click'} a
            metric in the legend to turn it on or off.
          </EuiText>
          <EuiSpacer size="s" />
          <div
            role="region"
            aria-label="Distribution of per-query metric scores"
            style={{ height: 320 }}
          >
            <ReactExpressionRenderer expression={expression} renderError={renderError} />
          </div>
        </>
      )}
    </EuiPanel>
  );
};
