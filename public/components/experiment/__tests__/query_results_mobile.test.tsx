/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  buildMobileMetricsColumn,
  formatMetricValue,
  hiddenOnMobile,
  queryMobileOptions,
} from '../metrics/query_results_mobile';
import { QueryEvaluationRow } from '../utils/query_evaluation_builder';

const row = {
  queryText: 'table top bandsaw for metal',
  status: 'success',
  metrics: { 'Precision@8': 0.75, MRR: 1, 'NDCG@8': 'not computed' },
} as unknown as QueryEvaluationRow;

describe('formatMetricValue', () => {
  it('formats numbers to two decimals for evaluated queries', () => {
    expect(formatMetricValue(0.75, row)).toBe('0.75');
    expect(formatMetricValue(1, row)).toBe('1.00');
  });

  it('formats numbers for pairwise rows, which have no status', () => {
    const pairwiseRow = { queryText: 'tv', metrics: { jaccard: 0.333 }, documentIds: [] };
    expect(formatMetricValue(0.333, pairwiseRow)).toBe('0.33');
    expect(formatMetricValue(undefined, pairwiseRow)).toBe('—');
  });

  it('shows a dash for non-numbers and for queries that were not evaluated', () => {
    expect(formatMetricValue('not computed', row)).toBe('—');
    expect(formatMetricValue(0.75, { ...row, status: 'failed' } as QueryEvaluationRow)).toBe('—');
  });
});

describe('queryMobileOptions', () => {
  it('renders the query as a full-width title that opens its document scores', () => {
    const onQueryClick = jest.fn();
    const options = queryMobileOptions(onQueryClick);
    expect(options).toMatchObject({ header: false, fullWidth: true, enlarge: true });

    render(<>{options.render(row)}</>);
    fireEvent.click(screen.getByText('table top bandsaw for metal'));

    expect(onQueryClick).toHaveBeenCalledWith('table top bandsaw for metal');
  });
});

describe('buildMobileMetricsColumn', () => {
  it('is shown only in the phone layout, with every metric in one grid', () => {
    const column = buildMobileMetricsColumn(['Precision@8', 'MRR', 'NDCG@8']);
    expect(column.mobileOptions).toEqual({ only: true, header: false, fullWidth: true });

    render(<>{column.render(row.metrics, row)}</>);
    const grid = screen.getByTestId('queryMetricsMobile');

    expect(grid).toHaveTextContent('Precision@80.75');
    expect(grid).toHaveTextContent('MRR1.00');
    expect(grid).toHaveTextContent('NDCG@8—');
  });

  it('pairs with hiddenOnMobile, which hides the per-metric columns on phones', () => {
    expect(hiddenOnMobile).toEqual({ show: false });
  });
});
