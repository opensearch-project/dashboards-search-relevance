/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { EuiLink } from '@elastic/eui';
import { QueryEvaluation } from '../../../types/index';
import './query_results_mobile.scss';

/**
 * Phone-width layout for the per-query results table.
 *
 * Below EUI's "m" breakpoint, tables render each row as a card with one full-width line per
 * column. With seven metric columns that's about 500px of scrolling per query, so on phones the
 * metric columns are hidden and replaced by a single grid of "name value" pairs, and the query
 * text becomes the card's wrapping title.
 *
 * Used by both the evaluation and the pairwise comparison views. Pairwise rows have no status.
 */

type ResultRow = QueryEvaluation & { status?: string };

export const formatMetricValue = (value: unknown, row: ResultRow): string =>
  (row.status === undefined || row.status === 'success') && typeof value === 'number'
    ? new Intl.NumberFormat(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value)
    : '—';

/** The query text as the card's title: full width, wrapping, and opening the document scores. */
export const queryMobileOptions = (onQueryClick: (queryText: string) => void) => ({
  header: false,
  fullWidth: true,
  enlarge: true,
  render: (row: ResultRow) => (
    <EuiLink
      className="srwQueryResultsMobile__query"
      onClick={() => onQueryClick(row.queryText)}
      data-test-subj="queryTextMobile"
    >
      {row.queryText}
    </EuiLink>
  ),
});

/** Hides a column in the phone layout. */
export const hiddenOnMobile = { show: false };

/** A phone-only column showing every metric in one compact grid. */
export const buildMobileMetricsColumn = (metricNames: string[]) => ({
  field: 'metrics',
  name: 'Metrics',
  mobileOptions: {
    only: true,
    header: false,
    fullWidth: true,
  },
  render: (_metrics: ResultRow['metrics'], row: ResultRow) => (
    <dl className="srwQueryResultsMobile__metrics" data-test-subj="queryMetricsMobile">
      {metricNames.map((metricName) => (
        <div key={metricName} className="srwQueryResultsMobile__metric">
          <dt>{metricName}</dt>
          <dd>{formatMetricValue(row.metrics?.[metricName], row)}</dd>
        </div>
      ))}
    </dl>
  ),
});
