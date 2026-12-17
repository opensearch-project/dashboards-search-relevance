/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import {
  timeAxisTicks,
  QueryTimeChart,
  buildQueryTimePoints,
  buildQueryTimeSpec,
  computeQueryTimeStats,
} from '../metrics/query_time_chart';

const mockRenderer = jest.fn((_props: { expression: string }) => <div>vega chart</div>);

jest.mock('../../../../../../src/plugins/opensearch_dashboards_react/public', () => ({
  useOpenSearchDashboards: () => ({
    services: { expressions: { ReactExpressionRenderer: (props: any) => mockRenderer(props) } },
  }),
}));

// Listed in query set order; they ran c, a, b.
const queries = [
  { queryText: 'a', took: 2, status: 'success', timestamp: '2026-12-02T10:00:02.000Z' },
  { queryText: 'b', took: 0, status: 'zero_results', timestamp: '2026-12-02T10:00:03.000Z' },
  { queryText: 'c', took: 40, status: 'success', timestamp: '2026-12-02T10:00:01.000Z' },
  { queryText: 'd', status: 'failed' },
];

describe('buildQueryTimePoints', () => {
  it('numbers queries in run order and skips ones without a time', () => {
    expect(buildQueryTimePoints(queries)).toEqual([
      { run: 1, queryText: 'c', took: 40, status: 'success' },
      { run: 2, queryText: 'a', took: 2, status: 'success' },
      { run: 3, queryText: 'b', took: 0, status: 'zero_results' },
    ]);
  });

  it('puts queries without a timestamp last, in their original order', () => {
    const points = buildQueryTimePoints([
      { queryText: 'x', took: 5 },
      { queryText: 'a', took: 2, timestamp: '2026-12-02T10:00:02.000Z' },
      { queryText: 'y', took: 6 },
    ]);
    expect(points.map((point) => point.queryText)).toEqual(['a', 'x', 'y']);
  });

  it('keeps a mid-run ZSR in run order when it only has a variant timestamp', () => {
    const points = buildQueryTimePoints([
      {
        queryText: 'warm',
        took: 40,
        status: 'success',
        timestamp: '2026-12-02T10:00:01.000Z',
      },
      {
        queryText: 'empty',
        took: 3,
        status: 'zero_results',
        timestamp: '2026-12-02T10:00:02.000Z',
      },
      {
        queryText: 'later',
        took: 2,
        status: 'success',
        timestamp: '2026-12-02T10:00:03.000Z',
      },
    ]);
    expect(points.map((point) => point.queryText)).toEqual(['warm', 'empty', 'later']);
  });
});

describe('computeQueryTimeStats', () => {
  it('reports median, 95th percentile and average', () => {
    const points = buildQueryTimePoints(
      Array.from({ length: 20 }, (_, i) => ({ queryText: `q${i}`, took: i + 1 }))
    );
    expect(computeQueryTimeStats(points)).toEqual({ median: 10, p95: 19, average: 10.5 });
  });

  it('returns undefined when there are no times', () => {
    expect(computeQueryTimeStats([])).toBeUndefined();
  });
});

describe('buildQueryTimeSpec', () => {
  it('plots time by run order on a symlog scale with median and p95 lines', () => {
    const points = buildQueryTimePoints(queries);
    const spec = buildQueryTimeSpec(points, computeQueryTimeStats(points)!);

    expect(spec.layer[0].encoding.x.field).toBe('run');
    expect(spec.layer[0].encoding.y.scale).toEqual({ type: 'symlog', domain: [0, 50] });
    expect(spec.layer[0].encoding.y.axis).toEqual({ values: [0, 1, 2, 5, 10, 20, 50] });
    expect(spec.layer[1].data.values.map((line: { label: string }) => line.label)).toEqual([
      'Median 2 ms',
      '95th percentile 40 ms',
    ]);
  });

  it('draws a filled area with white-edged dots, like the distribution chart', () => {
    const points = buildQueryTimePoints(queries);
    const spec = buildQueryTimeSpec(points, computeQueryTimeStats(points)!);

    expect(spec.layer[0].mark).toMatchObject({
      type: 'area',
      fillOpacity: 0.15,
      line: { strokeWidth: 2, strokeJoin: 'round' },
      point: { type: 'circle', size: 40, stroke: 'white' },
    });
  });

  it('shows the query as the tooltip heading', () => {
    const points = buildQueryTimePoints(queries);
    const spec = buildQueryTimeSpec(points, computeQueryTimeStats(points)!);

    expect(spec.layer[0].encoding.tooltip).toEqual({ field: 'tip', type: 'nominal' });
    expect(spec.layer[0].data.values[0].tip).toEqual({
      title: 'c',
      'Run order': '1',
      'Time taken': '40 ms',
      Status: 'success',
    });
  });

  it('labels the median and p95 lines with a key beside the plot, solid and dashed', () => {
    const points = buildQueryTimePoints(queries);
    const spec = buildQueryTimeSpec(points, computeQueryTimeStats(points)!);
    const { strokeDash } = spec.layer[1].encoding;

    expect(spec.layer[1].mark.type).toBe('rule');
    expect(strokeDash.scale).toEqual({
      domain: ['Median 2 ms', '95th percentile 40 ms'],
      range: [[], [6, 4]],
    });
    expect(strokeDash.legend).toMatchObject({ orient: 'right', title: 'Reference' });
  });

  it('shortens titles and labels, shrinks points and moves the key below in compact mode', () => {
    const points = buildQueryTimePoints(queries);
    const spec = buildQueryTimeSpec(points, computeQueryTimeStats(points)!, { compact: true });

    expect(spec.layer[0].encoding.x.title).toBe('Run order');
    expect(spec.layer[0].encoding.y.title).toBe('ms');
    expect(spec.layer[0].mark.point).toMatchObject({ size: 20 });
    expect(spec.layer[0].mark.line).toMatchObject({ strokeWidth: 1.5 });
    expect(spec.layer[1].encoding.strokeDash.legend).toMatchObject({
      orient: 'bottom',
      title: null,
    });
    expect(spec.layer[1].data.values.map((line: { label: string }) => line.label)).toEqual([
      'Median 2 ms',
      'p95 40 ms',
    ]);
  });
});

describe('timeAxisTicks', () => {
  it('steps 1, 2, 5 per decade up to the first tick at or above the slowest query', () => {
    expect(timeAxisTicks(23)).toEqual([0, 1, 2, 5, 10, 20, 50]);
    expect(timeAxisTicks(50)).toEqual([0, 1, 2, 5, 10, 20, 50]);
    expect(timeAxisTicks(120)).toEqual([0, 1, 2, 5, 10, 20, 50, 100, 200]);
  });

  it('still reaches 1 ms when every query took 0 ms', () => {
    expect(timeAxisTicks(0)).toEqual([0, 1]);
  });
});

// The spec embedded in the last vega expression passed to the renderer.
const lastRenderedSpec = () => {
  const { expression } = mockRenderer.mock.calls[mockRenderer.mock.calls.length - 1][0];
  return JSON.parse(JSON.parse(expression.replace(/^vega spec=/, '')));
};

describe('QueryTimeChart', () => {
  const desktopWidth = window.innerWidth;

  afterEach(() => {
    mockRenderer.mockClear();
    window.innerWidth = desktopWidth;
  });

  it('uses the compact layout at phone width', () => {
    window.innerWidth = 400;
    render(<QueryTimeChart queries={queries} />);

    expect(lastRenderedSpec().layer[0].encoding.x.title).toBe('Run order');
  });

  it('uses the full layout at desktop width', () => {
    window.innerWidth = 1280;
    render(<QueryTimeChart queries={queries} />);

    expect(lastRenderedSpec().layer[0].encoding.x.title).toBe('Query, in the order it ran');
  });

  it('renders the chart with the summary numbers', () => {
    render(<QueryTimeChart queries={queries} />);

    expect(screen.getByText('Query Time')).toBeInTheDocument();
    expect(screen.getByText(/each of 3 queries/)).toBeInTheDocument();
    expect(
      screen.getByText(/Median 2 ms, 95th percentile 40 ms, average 14 ms/)
    ).toBeInTheDocument();
    expect(mockRenderer.mock.calls[0][0].expression).toMatch(/^vega spec=/);
  });

  it('shows an empty state when no query has a time', () => {
    render(<QueryTimeChart queries={[{ queryText: 'x' }]} />);

    expect(screen.getByText('No query times recorded for this experiment.')).toBeInTheDocument();
    expect(mockRenderer).not.toHaveBeenCalled();
  });
});
