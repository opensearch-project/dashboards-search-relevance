/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { EuiPanel, EuiSpacer, EuiText, EuiTitle } from '@elastic/eui';
import { QueryEvaluation } from '../../../types/index';
import { LEADING_METRIC, getBaseMetricName } from './metrics_summary';
import { VegaChart, useCompactChart } from './vega_chart';

// Metrics plotted, in legend order, starting with NDCG as the Metrics Summary does. All are
// bounded to [0, 1]; DCG is not, so it's left out.
const DISTRIBUTION_METRICS = ['ndcg', 'coverage', 'precision', 'recall', 'map', 'mrr'];

type ChartQuery = Pick<QueryEvaluation, 'queryText' | 'metrics'>;

interface MetricValueRow {
  metric: string;
  value: number;
  query: string;
}

/**
 * Flattens per-query metrics into one row per (metric, query) value, keeping only the
 * distribution metrics with numeric values.
 */
export const buildMetricValueRows = (queries: ChartQuery[]): MetricValueRow[] =>
  queries.flatMap(({ queryText, metrics }) =>
    Object.entries(metrics ?? {})
      .filter(
        ([name, value]) =>
          DISTRIBUTION_METRICS.includes(getBaseMetricName(name)) &&
          typeof value === 'number' &&
          Number.isFinite(value)
      )
      .map(([name, value]) => ({ metric: name, value: value as number, query: queryText }))
  );

/** Metric names present in the rows, ordered as in DISTRIBUTION_METRICS. */
export const orderedMetricNames = (rows: MetricValueRow[]): string[] =>
  Array.from(new Set(rows.map((row) => row.metric))).sort(
    (a, b) =>
      DISTRIBUTION_METRICS.indexOf(getBaseMetricName(a)) -
      DISTRIBUTION_METRICS.indexOf(getBaseMetricName(b))
  );

const SHOWN_METRICS_PARAM = 'shownMetrics';

// Points sampled along each curve, evenly spaced over [0, 1].
const DENSITY_STEPS = 100;
const GRID = Array.from({ length: DENSITY_STEPS }, (_, i) => i / (DENSITY_STEPS - 1));

// Linear-interpolated quantile of sorted values (the R-7 method d3 and Vega use).
const quantile = (sorted: number[], p: number) => {
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo);
};

/**
 * Kernel bandwidth by Scott's rule, computed as Vega's density transform does
 * (vega-statistics' estimateBandwidth). The curves were first drawn by Vega; matching its
 * bandwidth keeps their shape the same now that they're computed here.
 */
export const estimateBandwidth = (values: number[]): number => {
  const n = values.length;
  const mean = values.reduce((sum, v) => sum + v, 0) / n;
  const deviation =
    n > 1 ? Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (n - 1)) : NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const iqr = (quantile(sorted, 0.75) - quantile(sorted, 0.25)) / 1.34;
  const spread = Math.min(deviation, iqr) || deviation || Math.abs(quantile(sorted, 0.25)) || 1;
  return 1.06 * spread * n ** -0.2;
};

/** A Gaussian kernel density estimate of the values (up to a constant factor). */
const kernelDensity = (values: number[]) => {
  const bandwidth = estimateBandwidth(values);
  return (x: number) =>
    values.reduce((sum, v) => sum + Math.exp(-0.5 * ((x - v) / bandwidth) ** 2), 0);
};

interface CurvePoint {
  metric: string;
  value: number;
  relativeDensity: number;
}

// Tied queries listed in one dot's tooltip, a row each, before the rest are counted as "more".
export const MAX_TOOLTIP_QUERIES = 5;

interface QueryDot extends CurvePoint {
  count: number;
  tip: Record<string, string>;
}

/**
 * The tooltip for one dot, as the rows vega-tooltip shows. Its "title" key is an unclipped
 * heading: the query, or for a tied score how many queries share it, which are then listed one
 * per row (each row is clipped to one line, so they can't share one).
 *
 * Built here as one object, not as a Vega-Lite tooltip array, which would show "undefined" for
 * every row a dot doesn't use.
 */
export const buildDotTooltip = (metric: string, value: number, queries: string[]) => {
  const score = value.toFixed(2);
  if (queries.length === 1) return { title: queries[0], Metric: metric, Score: score };

  const tip: Record<string, string> = {
    title: `${queries.length} queries scored ${score}`,
    Metric: metric,
  };
  queries.slice(0, MAX_TOOLTIP_QUERIES).forEach((query, i) => (tip[`${i + 1}.`] = query));
  if (queries.length > MAX_TOOLTIP_QUERIES) {
    tip['…'] = `and ${queries.length - MAX_TOOLTIP_QUERIES} more`;
  }
  return tip;
};

/**
 * Each metric's density curve, scaled so its peak is 1, and a dot on that curve for each query
 * score. Queries with exactly the same score share one dot, sized by how many there are;
 * otherwise only the top one of a pile of identical dots could be hovered.
 *
 * Computed here rather than with Vega's density transform because Vega-Lite can't look up a
 * curve's height at an arbitrary score, which is where each dot belongs.
 */
export const buildDensityData = (rows: MetricValueRow[]) => {
  const metricNames = orderedMetricNames(rows);
  const curves: CurvePoint[] = [];
  const dots: QueryDot[] = [];
  for (const metric of metricNames) {
    const metricRows = rows.filter((row) => row.metric === metric);
    const density = kernelDensity(metricRows.map((row) => row.value));
    const gridDensities = GRID.map(density);
    const peak = Math.max(...gridDensities);
    const relative = GRID.map((_, i) => (peak > 0 ? gridDensities[i] / peak : 0));
    // A dot's height is read off the sampled curve, interpolating between its two nearest
    // points: it then sits exactly on the line Vega draws, and costs O(1) instead of another
    // pass over every value.
    const heightAt = (value: number) => {
      const position = Math.min(Math.max(value, 0), 1) * (DENSITY_STEPS - 1);
      const lo = Math.floor(position);
      const hi = Math.min(lo + 1, DENSITY_STEPS - 1);
      return relative[lo] + (relative[hi] - relative[lo]) * (position - lo);
    };

    GRID.forEach((value, i) => curves.push({ metric, value, relativeDensity: relative[i] }));

    const queriesByScore = new Map<number, string[]>();
    metricRows.forEach(({ value, query }) => {
      const tied = queriesByScore.get(value);
      if (tied) tied.push(query);
      else queriesByScore.set(value, [query]);
    });
    queriesByScore.forEach((queries, value) =>
      dots.push({
        metric,
        value,
        relativeDensity: heightAt(value),
        count: queries.length,
        tip: buildDotTooltip(metric, value, queries),
      })
    );
  }
  return { metricNames, curves, dots };
};

/** The metrics shown before any legend clicks: just NDCG when there is one, otherwise all. */
export const initiallyShownMetrics = (metricNames: string[]): string[] => {
  const leading = metricNames.filter((name) => getBaseMetricName(name) === LEADING_METRIC);
  return leading.length > 0 ? leading : metricNames;
};

/**
 * The chart's Vega-Lite spec. In the compact (phone-width) layout the legend moves below the
 * plot and the y-axis title is dropped, so the curves get the full width of the panel.
 */
export const buildMetricsDistributionSpec = (
  { metricNames, curves, dots }: ReturnType<typeof buildDensityData>,
  { compact = false }: { compact?: boolean } = {}
) => {
  const x = {
    field: 'value',
    type: 'quantitative',
    title: 'Score',
    scale: { domain: [0, 1] },
    ...(compact && { axis: { tickCount: 5 } }),
  };
  const y = {
    field: 'relativeDensity',
    type: 'quantitative',
    // On a phone the description above the chart explains the y axis, so its title
    // isn't worth the width it takes from the plot.
    title: compact ? null : 'Relative density',
    scale: { domain: [0, 1] },
    ...(compact && { axis: { tickCount: 3 } }),
    // Overlay the curves (like ggplot2's geom_density) rather than stacking the areas.
    stack: null,
  };
  return {
    $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
    description: 'Distribution of per-query scores for each metric.',
    autosize: { type: 'fit', contains: 'padding' },
    layer: [
      {
        data: { values: curves },
        // Clicking a metric in the legend toggles it on or off. Only NDCG starts selected (shown),
        // which also shows its query dots; the rest start grayed out. Without an NDCG metric,
        // every metric starts shown. With empty: false below, turning them all off hides every
        // line.
        params: [
          {
            name: SHOWN_METRICS_PARAM,
            select: { type: 'point', fields: ['metric'], toggle: 'true' },
            bind: 'legend',
            value: initiallyShownMetrics(metricNames).map((metric) => ({ metric })),
          },
        ],
        // A lightly filled area under each curve, with a solid line along its top edge.
        mark: { type: 'area', interpolate: 'monotone', line: { strokeWidth: 2 } },
        encoding: {
          x,
          y,
          color: {
            field: 'metric',
            type: 'nominal',
            title: 'Metric',
            sort: metricNames,
            // A legend on the right takes about a third of a phone-width panel; below the plot,
            // in rows of two, it costs only height. (Three columns overflow the ~275px panel
            // that a 390px phone leaves after the side navigation.)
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
        },
      },
      {
        // With one metric shown, put each query on its curve, so you can hover a dot to see
        // which query scored there. With several metrics the dots would bury the curves.
        data: { values: dots },
        transform: [
          { filter: { param: SHOWN_METRICS_PARAM, empty: false } },
          // A point selection's chosen values live in Vega-Lite's "<param>_store" dataset.
          { filter: `length(data('${SHOWN_METRICS_PARAM}_store')) === 1` },
        ],
        mark: { type: 'circle', opacity: 0.85, stroke: 'white', strokeWidth: 1 },
        encoding: {
          x,
          y,
          color: { field: 'metric', type: 'nominal', sort: metricNames },
          size: {
            field: 'count',
            type: 'quantitative',
            // A fixed domain: while several metrics are shown, the filters above leave no dots,
            // and a scale fitted to no data makes Vega show an "Infinite extent" warning.
            scale: { domain: [1, Math.max(2, ...dots.map((dot) => dot.count))], range: [40, 400] },
            legend: null,
          },
          tooltip: { field: 'tip', type: 'nominal' },
        },
      },
    ],
    config: { kibana: { renderer: 'svg' } },
  };
};

interface MetricsDistributionChartProps {
  queries: ChartQuery[];
}

export const MetricsDistributionChart: React.FC<MetricsDistributionChartProps> = ({ queries }) => {
  const compact = useCompactChart();
  const rows = useMemo(() => buildMetricValueRows(queries), [queries]);
  // Kept apart from the spec so switching between the phone and desktop layouts doesn't
  // recompute every curve.
  const density = useMemo(() => buildDensityData(rows), [rows]);
  const spec = useMemo(
    () => buildMetricsDistributionSpec(density, { compact }),
    [density, compact]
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
            How per-query scores are spread across {queries.length}{' '}
            {queries.length === 1 ? 'query' : 'queries'}. Each curve is scaled so its peak is 1,
            which marks where most queries land for that metric. {compact ? 'Tap' : 'Click'} a
            metric in the legend to turn it on or off. With one metric shown, each query is a dot on
            its curve: {compact ? 'tap' : 'hover over'} a dot to see the query.
          </EuiText>
          <EuiSpacer size="s" />
          <VegaChart
            spec={spec}
            height={320}
            ariaLabel="Distribution of per-query metric scores"
            errorTitle="Unable to render the metrics distribution chart"
          />
        </>
      )}
    </EuiPanel>
  );
};
