/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  buildQueryEvaluationRows,
  countQueryOutcomes,
  getQueryTextsFromQuerySet,
  matchVariantsToQueries,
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

  describe('matchVariantsToQueries', () => {
    const variant = (
      evaluationResultId: string,
      fields: { status?: string; details?: string; error?: string; took?: number } = {},
      timestamp = '2026-01-01T00:00:00Z'
    ) => ({
      timestamp,
      status: fields.status ?? 'COMPLETED',
      results: {
        evaluationResultId,
        ...(fields.details && { details: fields.details }),
        ...(fields.error && { error: fields.error }),
        ...(fields.took !== undefined && { took: fields.took }),
      },
    });

    it('matches variants to queries by evaluation ID, whatever the order', () => {
      // The experiment results list isn't in run order, and neither are the timestamps.
      const fields = matchVariantsToQueries(
        [
          { queryText: 'query-b', evaluationId: 'eval-b' },
          { queryText: 'query-a', evaluationId: 'eval-a' },
        ],
        [
          variant('eval-a', { took: 3 }, '2026-01-01T00:00:05Z'),
          variant('eval-b', { status: 'ERROR', error: 'boom', took: 8 }, '2026-01-01T00:00:01Z'),
        ]
      );

      expect(fields.status.get('query-b')).toBe('failed');
      expect(fields.status.has('query-a')).toBe(false);
      expect(fields.took.get('query-a')).toBe(3);
      expect(fields.took.get('query-b')).toBe(8);
      expect(fields.timestamp.get('query-a')).toBe('2026-01-01T00:00:05Z');
      expect(fields.timestamp.get('query-b')).toBe('2026-01-01T00:00:01Z');
    });

    it('marks every leftover query as zero results when every leftover variant found no hits', () => {
      // Before search-relevance#398 a zero-hit query had no evaluation result: no evaluationId
      // in the experiment results, and a variant pointing at an evaluation never written.
      const fields = matchVariantsToQueries(
        [
          { queryText: 'zsr-1', evaluationId: undefined },
          { queryText: 'found', evaluationId: 'eval-found' },
          { queryText: 'zsr-2' },
        ],
        [
          variant('never-written-2', { details: 'no search hits found', took: 4 }),
          variant('eval-found', { took: 2 }),
          variant('never-written-1', { details: 'no search hits found', took: 9 }),
        ]
      );

      expect(fields.status.get('zsr-1')).toBe('zero_results');
      expect(fields.status.get('zsr-2')).toBe('zero_results');
      expect(fields.status.has('found')).toBe(false);
      // With two leftovers there's no telling whose took is whose.
      expect(fields.took.has('zsr-1')).toBe(false);
      expect(fields.took.has('zsr-2')).toBe(false);
      expect(fields.took.get('found')).toBe(2);
    });

    it('attaches took and timestamp when a single query is left over', () => {
      const fields = matchVariantsToQueries(
        [{ queryText: 'found', evaluationId: 'eval-found' }, { queryText: 'zsr' }],
        [
          variant('eval-found'),
          variant(
            'never-written',
            { details: 'no search hits found', took: 9 },
            '2026-01-01T00:00:07Z'
          ),
        ]
      );

      expect(fields.status.get('zsr')).toBe('zero_results');
      expect(fields.took.get('zsr')).toBe(9);
      expect(fields.timestamp.get('zsr')).toBe('2026-01-01T00:00:07Z');
    });

    it('leaves leftover queries alone when their variants disagree', () => {
      const fields = matchVariantsToQueries(
        [{ queryText: 'left-1' }, { queryText: 'left-2' }],
        [
          variant('never-written-1', { details: 'no search hits found' }),
          variant('never-written-2', { status: 'ERROR', error: 'boom' }),
        ]
      );

      expect(fields.status.size).toBe(0);
    });

    it('leaves leftover queries alone when the leftover counts differ', () => {
      const fields = matchVariantsToQueries(
        [{ queryText: 'left-1' }, { queryText: 'left-2' }],
        [variant('never-written-1', { details: 'no search hits found' })]
      );

      expect(fields.status.size).toBe(0);
    });
  });

  it('marks an evaluation with zero total hits as zero results', () => {
    const rows = buildQueryEvaluationRows({
      queryTexts: ['zsr-query', 'found-query', 'legacy-query'],
      evaluationByQueryText: new Map([
        [
          'zsr-query',
          { queryText: 'zsr-query', metrics: { ndcg: 0 }, documentIds: [], totalHits: 0, took: 3 },
        ],
        [
          'found-query',
          {
            queryText: 'found-query',
            metrics: { ndcg: 0.5 },
            documentIds: ['doc-1'],
            totalHits: 42,
          },
        ],
        // Written before evaluation results recorded totalHits.
        ['legacy-query', { queryText: 'legacy-query', metrics: { ndcg: 0 }, documentIds: [] }],
      ]),
      experimentResults: [],
      variantStatusByQueryText: new Map(),
    });

    expect(rows[0].status).toBe('zero_results');
    expect(rows[0].statusMessage).toContain('zero search results');
    expect(rows[0].took).toBe(3);
    expect(rows[1].status).toBe('success');
    expect(rows[2].status).toBe('success');
  });
});
