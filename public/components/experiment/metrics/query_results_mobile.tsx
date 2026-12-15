/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { ReactNode } from 'react';
import {
  EuiButton,
  EuiLink,
  EuiModal,
  EuiModalBody,
  EuiModalFooter,
  EuiPanel,
  EuiResizableContainer,
} from '@elastic/eui';
import { QueryEvaluation } from '../../../types/index';
import { cardTitleMobileOptions, useIsPhone } from '../../common/mobile_table';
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

const metricFormat = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** A metric to two decimals, or a dash for non-numbers and queries that weren't evaluated. */
export const formatMetricValue = (value: unknown, row: ResultRow): string =>
  (row.status === undefined || row.status === 'success') && typeof value === 'number'
    ? metricFormat.format(value)
    : '—';

/** The query text as the card's title: full width, wrapping, and opening the document scores. */
export const queryMobileOptions = (onQueryClick: (queryText: string) => void) => ({
  ...cardTitleMobileOptions,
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

/**
 * The results table with a query's details (document scores, or a visual comparison) beside it in
 * a resizable split. Phones have no room for the split, so there the table takes the full width
 * and the details open in a modal, which EUI shows full-screen.
 */
export const ResultsWithDetails = ({
  table,
  details,
  onCloseDetails,
}: {
  table: ReactNode;
  details: ReactNode;
  onCloseDetails: () => void;
}) => {
  const isPhone = useIsPhone();
  return (
    <EuiPanel hasBorder paddingSize="l" className="srwQueryResultsPane">
      {isPhone ? (
        <>
          {table}
          {details && (
            <EuiModal
              onClose={onCloseDetails}
              className="srwQueryDetailsModal"
              data-test-subj="queryDetailsModalMobile"
            >
              <EuiModalBody>{details}</EuiModalBody>
              <EuiModalFooter>
                <EuiButton fill onClick={onCloseDetails}>
                  Close
                </EuiButton>
              </EuiModalFooter>
            </EuiModal>
          )}
        </>
      ) : (
        <EuiResizableContainer>
          {(EuiResizablePanel, EuiResizableButton) => (
            <>
              <EuiResizablePanel initialSize={50} minSize="15%">
                {table}
              </EuiResizablePanel>

              <EuiResizableButton />

              <EuiResizablePanel initialSize={50} minSize="30%">
                {details}
              </EuiResizablePanel>
            </>
          )}
        </EuiResizableContainer>
      )}
    </EuiPanel>
  );
};
