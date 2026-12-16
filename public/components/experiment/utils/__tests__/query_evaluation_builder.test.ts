/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  buildQueryEvaluationRows,
  countQueryOutcomes,
  getQueryExecutionOrder,
  getQueryTextsFromQuerySet,
  mapQueryStatusesFromVariants,
  mapTimestampsFromVariants,
  mapTookFromVariants,
} from '../query_evaluation_builder';

describe('query_evaluation_builder', () => {
  it('extracts query texts from array and object query sets', () => {
    expect(
      getQueryTextsFromQuerySet([
        { queryText: 'laptop', category: 'tech' },
        { queryText: 'phone', category: 'tech' },
      ])
    ).toEqual(['laptop', 'phone']);

    expect(getQueryTextsFromQuerySet({ a: 'laptop', b: 'phone' })).toEqual(['laptop', 'phone']);
  });

  it('maps variant statuses to queries when counts align', () => {
    const statuses = mapQueryStatusesFromVariants(
      ['query-a', 'query-b'],
      [
        { timestamp: '2026-01-01T00:00:00Z', status: 'ERROR', results: { error: 'boom' } },
        {
          timestamp: '2026-01-01T00:00:01Z',
          status: 'COMPLETED',
          results: { details: 'no search hits found' },
        },
      ]
    );

    expect(statuses.get('query-a')).toBe('failed');
    expect(statuses.get('query-b')).toBe('zero_results');
  });

  it('builds rows for successful, failed, and missing queries', () => {
    const rows = buildQueryEvaluationRows({
      queryTexts: ['success-query', 'failed-query', 'missing-query'],
      evaluationByQueryText: new Map([
        [
          'success-query',
          {
            queryText: 'success-query',
            metrics: { ndcg: 0.5 },
            documentIds: ['doc-1'],
          },
        ],
      ]),
      experimentResults: [{ queryText: 'failed-query' }],
      variantStatusByQueryText: new Map(),
    });

    expect(rows).toHaveLength(3);
    expect(rows[0].status).toBe('success');
    expect(rows[1].status).toBe('failed');
    expect(rows[2].status).toBe('not_run');
  });

  it('uses variant status for zero-results queries', () => {
    const rows = buildQueryEvaluationRows({
      queryTexts: ['zsr-query'],
      evaluationByQueryText: new Map(),
      experimentResults: [{ queryText: 'zsr-query' }],
      variantStatusByQueryText: new Map([['zsr-query', 'zero_results']]),
    });

    expect(rows[0].status).toBe('zero_results');
    expect(rows[0].statusMessage).toContain('zero search results');
  });

  it('maps took from zero-hit variant results', () => {
    const tookByQuery = mapTookFromVariants(
      ['zsr-query', 'failed-query'],
      [
        {
          timestamp: '2026-01-01T00:00:00Z',
          status: 'COMPLETED',
          results: { details: 'no search hits found', took: 9 },
        },
        {
          timestamp: '2026-01-01T00:00:01Z',
          status: 'ERROR',
          results: { error: 'boom' },
        },
      ]
    );

    expect(tookByQuery.get('zsr-query')).toBe(9);
    expect(tookByQuery.has('failed-query')).toBe(false);
  });

  it('attaches variant took to zero-results rows', () => {
    const rows = buildQueryEvaluationRows({
      queryTexts: ['zsr-query'],
      evaluationByQueryText: new Map(),
      experimentResults: [{ queryText: 'zsr-query' }],
      variantStatusByQueryText: new Map([['zsr-query', 'zero_results']]),
      tookByQueryText: new Map([['zsr-query', 11]]),
    });

    expect(rows[0].status).toBe('zero_results');
    expect(rows[0].took).toBe(11);
  });

  it('maps variant timestamps in execution order', () => {
    const timestamps = mapTimestampsFromVariants(
      ['first', 'zsr', 'third'],
      [
        { timestamp: '2026-01-01T00:00:02Z' },
        { timestamp: '2026-01-01T00:00:00Z' },
        { timestamp: '2026-01-01T00:00:01Z' },
      ]
    );

    expect(timestamps.get('first')).toBe('2026-01-01T00:00:00Z');
    expect(timestamps.get('zsr')).toBe('2026-01-01T00:00:01Z');
    expect(timestamps.get('third')).toBe('2026-01-01T00:00:02Z');
  });

  it('attaches variant timestamp to zero-results rows that have no evaluation doc', () => {
    const rows = buildQueryEvaluationRows({
      queryTexts: ['zsr-query'],
      evaluationByQueryText: new Map(),
      experimentResults: [{ queryText: 'zsr-query' }],
      variantStatusByQueryText: new Map([['zsr-query', 'zero_results']]),
      tookByQueryText: new Map([['zsr-query', 11]]),
      timestampByQueryText: new Map([['zsr-query', '2026-01-01T00:00:01Z']]),
    });

    expect(rows[0].status).toBe('zero_results');
    expect(rows[0].took).toBe(11);
    expect(rows[0].timestamp).toBe('2026-01-01T00:00:01Z');
  });

  it('prefers evaluation took and timestamp over variant values for successful rows', () => {
    const rows = buildQueryEvaluationRows({
      queryTexts: ['success-query'],
      evaluationByQueryText: new Map([
        [
          'success-query',
          {
            queryText: 'success-query',
            metrics: { ndcg: 0.5 },
            documentIds: ['doc-1'],
            took: 14,
            timestamp: '2026-01-01T00:00:05Z',
          },
        ],
      ]),
      experimentResults: [],
      variantStatusByQueryText: new Map(),
      tookByQueryText: new Map([['success-query', 99]]),
      timestampByQueryText: new Map([['success-query', '2026-01-01T00:00:01Z']]),
    });

    expect(rows[0].took).toBe(14);
    expect(rows[0].timestamp).toBe('2026-01-01T00:00:05Z');
  });

  it('counts outcomes for notifications', () => {
    const counts = countQueryOutcomes([
      { queryText: 'a', metrics: {}, documentIds: [], status: 'success' },
      { queryText: 'b', metrics: {}, documentIds: [], status: 'failed' },
      { queryText: 'c', metrics: {}, documentIds: [], status: 'zero_results' },
      { queryText: 'd', metrics: {}, documentIds: [], status: 'not_run' },
    ]);

    expect(counts).toEqual({ success: 1, failed: 1, zeroResults: 1, notRun: 1 });
  });

  it('preserves query execution order from experiment results', () => {
    expect(
      getQueryExecutionOrder([
        { queryText: 'second' },
        { queryText: 'first' },
        { queryText: 'second' },
      ])
    ).toEqual(['second', 'first']);
  });
});
