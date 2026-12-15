/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import {
  MetricsDistributionChart,
  buildMetricValueRows,
  buildMetricsDistributionSpec,
  orderedMetricNames,
} from '../metrics/metrics_distribution_chart';

const mockRenderer = jest.fn((_props: { expression: string }) => <div>vega chart</div>);

jest.mock('../../../../../../src/plugins/opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: () => ({
    services: { expressions: { ReactExpressionRenderer: (props: any) => mockRenderer(props) } },
  }),
}));

const metrics = [
  {
    'Coverage@8': 1,
    'Precision@8': 0.38,
    'Recall@8': 0.16,
    'MAP@8': 0.13,
    MRR: 1,
    'DCG@8': 18.49,
    'NDCG@8': 0.67,
  },
  {
    'NDCG@8': 0.5,
    'Precision@8': 'not computed',
    MRR: 0.5,
  },
];

describe('buildMetricValueRows', () => {
  it('keeps numeric values for the distribution metrics and drops DCG and strings', () => {
    const rows = buildMetricValueRows(metrics);

    expect(rows).toContainEqual({ metric: 'NDCG@8', value: 0.67 });
    expect(rows).toContainEqual({ metric: 'MRR', value: 0.5 });
    expect(rows.find((row) => row.metric === 'DCG@8')).toBeUndefined();
    expect(rows.filter((row) => row.metric === 'Precision@8')).toEqual([
      { metric: 'Precision@8', value: 0.38 },
    ]);
    expect(rows).toHaveLength(8);
  });
});

describe('orderedMetricNames', () => {
  it('orders metrics as Coverage, Precision, Recall, MAP, MRR, NDCG', () => {
    expect(orderedMetricNames(buildMetricValueRows(metrics))).toEqual([
      'Coverage@8',
      'Precision@8',
      'Recall@8',
      'MAP@8',
      'MRR',
      'NDCG@8',
    ]);
  });
});

describe('buildMetricsDistributionSpec', () => {
  it('computes a density per metric over the 0 to 1 range', () => {
    const spec = buildMetricsDistributionSpec(buildMetricValueRows(metrics));

    expect(spec.transform[0]).toMatchObject({
      density: 'value',
      groupby: ['metric'],
      extent: [0, 1],
    });
    expect(spec.mark).toMatchObject({ type: 'area', line: { strokeWidth: 2 } });
    expect(spec.encoding.fillOpacity.condition.value).toBe(0.15);
    // Areas overlay like ggplot2's geom_density; stacking would squash the plot.
    expect(spec.encoding.y.stack).toBeNull();
    expect(spec.encoding.color.field).toBe('metric');
  });

  it('scales each metric curve so its peak is 1', () => {
    const spec = buildMetricsDistributionSpec(buildMetricValueRows(metrics));

    expect(spec.transform[1]).toMatchObject({
      joinaggregate: [{ op: 'max', field: 'density', as: 'maxDensity' }],
      groupby: ['metric'],
    });
    expect(spec.encoding.y).toMatchObject({ field: 'relativeDensity', scale: { domain: [0, 1] } });
  });

  it('lets the legend toggle each metric, starting with all of them shown', () => {
    const spec = buildMetricsDistributionSpec(buildMetricValueRows(metrics));

    expect(spec.params[0]).toMatchObject({
      name: 'shownMetrics',
      select: { type: 'point', fields: ['metric'], toggle: 'true' },
      bind: 'legend',
    });
    expect(spec.params[0].value).toEqual(
      ['Coverage@8', 'Precision@8', 'Recall@8', 'MAP@8', 'MRR', 'NDCG@8'].map((metric) => ({
        metric,
      }))
    );
    expect(spec.encoding.opacity.condition).toEqual({
      param: 'shownMetrics',
      empty: false,
      value: 1,
    });
  });

  it('keeps the legend on the right with axis titles by default', () => {
    const spec = buildMetricsDistributionSpec(buildMetricValueRows(metrics));

    expect(spec.encoding.color).not.toHaveProperty('legend');
    expect(spec.encoding.y.title).toBe('Relative density');
  });

  it('moves the legend below the plot and drops the y-axis title in compact mode', () => {
    const spec = buildMetricsDistributionSpec(buildMetricValueRows(metrics), { compact: true });

    expect(spec.encoding.color.legend).toEqual({
      orient: 'bottom',
      direction: 'horizontal',
      columns: 2,
      title: null,
    });
    expect(spec.encoding.y.title).toBeNull();
    expect(spec.encoding.x.title).toBe('Score');
  });
});

// The spec embedded in the last vega expression passed to the renderer.
const lastRenderedSpec = () => {
  const { expression } = mockRenderer.mock.calls[mockRenderer.mock.calls.length - 1][0];
  return JSON.parse(JSON.parse(expression.replace(/^vega spec=/, '')));
};

describe('MetricsDistributionChart', () => {
  const desktopWidth = window.innerWidth;

  afterEach(() => {
    mockRenderer.mockClear();
    window.innerWidth = desktopWidth;
  });

  it('uses the compact layout at phone width', () => {
    window.innerWidth = 400;
    render(<MetricsDistributionChart metrics={metrics} />);

    expect(lastRenderedSpec().encoding.color.legend.orient).toBe('bottom');
    expect(screen.getByText(/Tap a metric in the legend/)).toBeInTheDocument();
  });

  it('uses the full layout at desktop width', () => {
    window.innerWidth = 1280;
    render(<MetricsDistributionChart metrics={metrics} />);

    expect(lastRenderedSpec().encoding.color).not.toHaveProperty('legend');
    expect(screen.getByText(/Click a metric in the legend/)).toBeInTheDocument();
  });

  it('renders the chart in its own card with the query count', () => {
    render(<MetricsDistributionChart metrics={metrics} />);

    expect(screen.getByText('Metrics Distribution')).toBeInTheDocument();
    expect(screen.getByText(/across 2 queries/)).toBeInTheDocument();
    expect(mockRenderer).toHaveBeenCalled();
    expect(mockRenderer.mock.calls[0][0].expression).toMatch(/^vega spec=/);
  });

  it('shows an empty state instead of a chart when there are no numeric values', () => {
    render(<MetricsDistributionChart metrics={[]} />);

    expect(screen.getByText('No numeric metric values to chart yet.')).toBeInTheDocument();
    expect(mockRenderer).not.toHaveBeenCalled();
  });
});
