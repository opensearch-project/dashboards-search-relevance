/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import {
  MAX_TOOLTIP_QUERIES,
  MetricsDistributionChart,
  buildDensityData,
  buildDotTooltip,
  buildMetricValueRows,
  buildMetricsDistributionSpec,
  estimateBandwidth,
  initiallyShownMetrics,
  orderedMetricNames,
} from '../metrics/metrics_distribution_chart';

const mockRenderer = jest.fn((_props: { expression: string }) => <div>vega chart</div>);

jest.mock('../../../../../../src/plugins/opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: () => ({
    services: { expressions: { ReactExpressionRenderer: (props: any) => mockRenderer(props) } },
  }),
}));

const queries = [
  {
    queryText: 'led tv',
    metrics: {
      'Coverage@8': 1,
      'Precision@8': 0.38,
      'Recall@8': 0.16,
      'MAP@8': 0.13,
      MRR: 1,
      'DCG@8': 18.49,
      'NDCG@8': 0.67,
    },
  },
  {
    queryText: 'usb cable',
    metrics: {
      'NDCG@8': 0.5,
      'Precision@8': 'not computed',
      MRR: 0.5,
    },
  },
] as any;

describe('buildMetricValueRows', () => {
  it('keeps numeric values for the distribution metrics and drops DCG and strings', () => {
    const rows = buildMetricValueRows(queries);

    expect(rows).toContainEqual({ metric: 'NDCG@8', value: 0.67, query: 'led tv' });
    expect(rows).toContainEqual({ metric: 'MRR', value: 0.5, query: 'usb cable' });
    expect(rows.find((row) => row.metric === 'DCG@8')).toBeUndefined();
    expect(rows.filter((row) => row.metric === 'Precision@8')).toEqual([
      { metric: 'Precision@8', value: 0.38, query: 'led tv' },
    ]);
    expect(rows).toHaveLength(8);
  });
});

describe('orderedMetricNames', () => {
  it('orders metrics as NDCG, Coverage, Precision, Recall, MAP, MRR', () => {
    expect(orderedMetricNames(buildMetricValueRows(queries))).toEqual([
      'NDCG@8',
      'Coverage@8',
      'Precision@8',
      'Recall@8',
      'MAP@8',
      'MRR',
    ]);
  });
});

describe('initiallyShownMetrics', () => {
  it('starts with just NDCG shown', () => {
    expect(initiallyShownMetrics(['NDCG@8', 'Coverage@8', 'MRR'])).toEqual(['NDCG@8']);
  });

  it('starts with every metric shown when there is no NDCG', () => {
    expect(initiallyShownMetrics(['Coverage@8', 'MRR'])).toEqual(['Coverage@8', 'MRR']);
  });
});

describe('estimateBandwidth', () => {
  it("matches Vega's Scott's-rule estimate", () => {
    // Expected values from vega-statistics' randomKDE(values).bandwidth().
    expect(estimateBandwidth([0, 0.25, 0.5, 0.75, 1])).toBeCloseTo(0.2866666, 6);
    expect(estimateBandwidth([0.1, 0.4, 0.4, 0.9, 1, 1, 1])).toBeCloseTo(0.2701188, 6);
  });

  it('falls back to 1 when the values have no spread', () => {
    // Vega uses |first quartile| when sd and IQR are 0, and 1 when that's 0 too.
    expect(estimateBandwidth([0, 0, 0])).toBeCloseTo(1.06 * 3 ** -0.2, 6);
    expect(estimateBandwidth([1])).toBeCloseTo(1.06, 6);
  });
});

const tiedRows = [
  { metric: 'NDCG@8', value: 0.2, query: 'a' },
  { metric: 'NDCG@8', value: 0.8, query: 'b' },
  { metric: 'NDCG@8', value: 0.8, query: 'c' },
  { metric: 'MRR', value: 1, query: 'a' },
];

describe('buildDensityData', () => {
  it('samples each curve 100 times over 0 to 1, scaled so its peak is 1', () => {
    const { curves } = buildDensityData(tiedRows);
    const ndcg = curves.filter((point) => point.metric === 'NDCG@8');

    expect(ndcg).toHaveLength(100);
    expect(ndcg[0].value).toBe(0);
    expect(ndcg[99].value).toBe(1);
    expect(Math.max(...ndcg.map((point) => point.relativeDensity))).toBe(1);
  });

  it('puts one dot per distinct score on its curve, sized by how many queries share it', () => {
    const { curves, dots } = buildDensityData(tiedRows);
    const ndcgDots = dots.filter((dot) => dot.metric === 'NDCG@8');

    expect(ndcgDots.map((dot) => [dot.value, dot.count])).toEqual([
      [0.2, 1],
      [0.8, 2],
    ]);
    // 0.8 has two of the three queries, so it sits higher on the curve than 0.2.
    expect(ndcgDots[1].relativeDensity).toBeGreaterThan(ndcgDots[0].relativeDensity);
    // A dot sits on its curve: close to the nearest sampled point.
    const nearest = curves.find(
      (point) => point.metric === 'NDCG@8' && Math.abs(point.value - 0.2) < 0.006
    );
    expect(ndcgDots[0].relativeDensity).toBeCloseTo(nearest?.relativeDensity as number, 1);
  });
});

describe('buildDotTooltip', () => {
  it('heads a single query with the query itself', () => {
    expect(buildDotTooltip('NDCG@8', 0.25, ['led tv'])).toEqual({
      title: 'led tv',
      Metric: 'NDCG@8',
      Score: '0.25',
    });
  });

  it('lists tied queries a row each, then counts the rest', () => {
    const tied = Array.from({ length: MAX_TOOLTIP_QUERIES + 2 }, (_, i) => `query ${i + 1}`);
    const tip = buildDotTooltip('MRR', 1, tied);

    expect(tip.title).toBe('7 queries scored 1.00');
    expect(tip['1.']).toBe('query 1');
    expect(tip[`${MAX_TOOLTIP_QUERIES}.`]).toBe(`query ${MAX_TOOLTIP_QUERIES}`);
    expect(tip[`${MAX_TOOLTIP_QUERIES + 1}.`]).toBeUndefined();
    expect(tip['…']).toBe('and 2 more');
  });
});

describe('buildMetricsDistributionSpec', () => {
  const spec = buildMetricsDistributionSpec(buildDensityData(buildMetricValueRows(queries)));
  const [curveLayer, dotLayer] = spec.layer;

  it('draws an overlaid, lightly filled curve per metric', () => {
    expect(curveLayer.mark.type).toBe('area');
    // Areas overlay like ggplot2's geom_density; stacking would squash the plot.
    expect(curveLayer.encoding.y.stack).toBeNull();
    expect(curveLayer.encoding.y).toMatchObject({
      field: 'relativeDensity',
      scale: { domain: [0, 1] },
    });
    expect(curveLayer.encoding.color.field).toBe('metric');
  });

  it('lets the legend toggle each metric, starting with just NDCG shown', () => {
    expect(curveLayer.params[0]).toMatchObject({
      name: 'shownMetrics',
      select: { type: 'point', fields: ['metric'], toggle: 'true' },
      bind: 'legend',
    });
    expect(curveLayer.params[0].value).toEqual([{ metric: 'NDCG@8' }]);
    expect(curveLayer.encoding.opacity.condition).toEqual({
      param: 'shownMetrics',
      empty: false,
      value: 1,
    });
  });

  it('shows the query dots only while exactly one metric is shown', () => {
    expect(dotLayer.mark.type).toBe('circle');
    expect(dotLayer.transform).toEqual([
      { filter: { param: 'shownMetrics', empty: false } },
      { filter: "length(data('shownMetrics_store')) === 1" },
    ]);
    expect(dotLayer.encoding.tooltip).toEqual({ field: 'tip', type: 'nominal' });
    // A fixed size domain, so an empty dot layer doesn't make Vega warn about an infinite extent.
    expect(dotLayer.encoding.size.scale.domain).toEqual([1, 2]);
  });

  it('keeps the legend on the right with axis titles by default', () => {
    expect(curveLayer.encoding.color).not.toHaveProperty('legend');
    expect(curveLayer.encoding.y.title).toBe('Relative density');
  });

  it('moves the legend below the plot and drops the y-axis title in compact mode', () => {
    const compact = buildMetricsDistributionSpec(buildDensityData(buildMetricValueRows(queries)), {
      compact: true,
    }).layer[0];

    expect(compact.encoding.color.legend).toEqual({
      orient: 'bottom',
      direction: 'horizontal',
      columns: 2,
      title: null,
    });
    expect(compact.encoding.y.title).toBeNull();
    expect(compact.encoding.x.title).toBe('Score');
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
    render(<MetricsDistributionChart queries={queries} />);

    expect(lastRenderedSpec().layer[0].encoding.color.legend.orient).toBe('bottom');
    expect(screen.getByText(/Tap a metric in the legend/)).toBeInTheDocument();
  });

  it('uses the full layout at desktop width', () => {
    window.innerWidth = 1280;
    render(<MetricsDistributionChart queries={queries} />);

    expect(lastRenderedSpec().layer[0].encoding.color).not.toHaveProperty('legend');
    expect(screen.getByText(/Click a metric in the legend/)).toBeInTheDocument();
  });

  it('renders the chart in its own card with the query count', () => {
    render(<MetricsDistributionChart queries={queries} />);

    expect(screen.getByText('Metrics Distribution')).toBeInTheDocument();
    expect(screen.getByText(/across 2 queries/)).toBeInTheDocument();
    expect(mockRenderer).toHaveBeenCalled();
    expect(mockRenderer.mock.calls[0][0].expression).toMatch(/^vega spec=/);
  });

  it('shows an empty state instead of a chart when there are no numeric values', () => {
    render(<MetricsDistributionChart queries={[]} />);

    expect(screen.getByText('No numeric metric values to chart yet.')).toBeInTheDocument();
    expect(mockRenderer).not.toHaveBeenCalled();
  });
});
