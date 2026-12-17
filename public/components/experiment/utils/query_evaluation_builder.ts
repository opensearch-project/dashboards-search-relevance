/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { QueryEvaluation } from '../../../types/index';
import { parseTook } from '../../../utils/took';

export type QueryEvaluationStatus = 'success' | 'zero_results' | 'failed' | 'not_run';

export interface QueryEvaluationRow extends QueryEvaluation {
  status: QueryEvaluationStatus;
  statusMessage?: string;
}

export interface ExperimentResultEntry {
  queryText?: string;
  evaluationId?: string;
}

export interface ExperimentVariantSource {
  timestamp?: string;
  status?: string;
  results?: {
    error?: string;
    details?: string;
    evaluationResultId?: string;
    took?: number | string;
  };
}

export interface QueryOutcomeCounts {
  success: number;
  zeroResults: number;
  failed: number;
  notRun: number;
}

const NO_HITS_DETAIL = 'no search hits found';

export const getQueryTextsFromQuerySet = (querySetQueries: unknown): string[] => {
  if (!querySetQueries) {
    return [];
  }

  if (Array.isArray(querySetQueries)) {
    return querySetQueries
      .map((entry) => {
        if (typeof entry === 'string') {
          return entry;
        }
        if (entry && typeof entry === 'object' && 'queryText' in entry) {
          return String((entry as { queryText: string }).queryText);
        }
        return null;
      })
      .filter((text): text is string => Boolean(text));
  }

  if (typeof querySetQueries === 'object') {
    return Object.values(querySetQueries as Record<string, string>).filter(
      (text) => typeof text === 'string' && text.length > 0
    );
  }

  return [];
};

const classifyVariant = (variant: ExperimentVariantSource): QueryEvaluationStatus | null => {
  const results = variant.results ?? {};
  const details = typeof results.details === 'string' ? results.details : '';

  if (variant.status === 'ERROR' || results.error) {
    return 'failed';
  }

  if (details.toLowerCase().includes(NO_HITS_DETAIL)) {
    return 'zero_results';
  }

  if (results.evaluationResultId) {
    return 'success';
  }

  return null;
};

/** What the experiment variants say about each query, keyed by query text. */
export interface VariantFieldsByQuery {
  /** Only statuses other than success: a successful query's status comes from its evaluation. */
  status: Map<string, QueryEvaluationStatus>;
  took: Map<string, number>;
  timestamp: Map<string, string>;
}

/**
 * Match experiment variants to queries by ID. Variants don't record their query text, but a
 * variant's results.evaluationResultId is the evaluationId of its query's entry in the
 * experiment's results.
 *
 * Experiments from before search-relevance#398 wrote no evaluation result for a query with zero
 * search results: its entry has no evaluationId, and its variant points at an evaluation result
 * that was never written. Those are paired by elimination. When every leftover variant has the
 * same status, the leftover queries all get it; their took and timestamp are only attached when
 * a single query is left, since otherwise there's no telling which query each belongs to.
 */
export const matchVariantsToQueries = (
  experimentResults: ExperimentResultEntry[],
  variants: ExperimentVariantSource[]
): VariantFieldsByQuery => {
  const fields: VariantFieldsByQuery = { status: new Map(), took: new Map(), timestamp: new Map() };
  const setFields = (queryText: string, variant: ExperimentVariantSource) => {
    const status = classifyVariant(variant);
    if (status && status !== 'success') {
      fields.status.set(queryText, status);
    }
    const took = parseTook(variant.results?.took);
    if (took !== undefined) {
      fields.took.set(queryText, took);
    }
    if (typeof variant.timestamp === 'string' && variant.timestamp.length > 0) {
      fields.timestamp.set(queryText, variant.timestamp);
    }
  };

  const queryByEvaluationId = new Map<string, string>();
  for (const result of experimentResults) {
    if (result?.queryText && result.evaluationId) {
      queryByEvaluationId.set(result.evaluationId, result.queryText);
    }
  }

  const leftoverVariants: ExperimentVariantSource[] = [];
  for (const variant of variants) {
    const evaluationId = variant.results?.evaluationResultId;
    const queryText = evaluationId ? queryByEvaluationId.get(evaluationId) : undefined;
    if (queryText) {
      setFields(queryText, variant);
    } else {
      leftoverVariants.push(variant);
    }
  }

  const matchedQueries = new Set(queryByEvaluationId.values());
  const leftoverQueries = [
    ...new Set(
      experimentResults
        .map((result) => result?.queryText)
        .filter((queryText): queryText is string => Boolean(queryText))
        .filter((queryText) => !matchedQueries.has(queryText))
    ),
  ];
  if (leftoverQueries.length === 0 || leftoverQueries.length !== leftoverVariants.length) {
    return fields;
  }

  const leftoverStatuses = new Set(leftoverVariants.map(classifyVariant));
  const [sharedStatus] = leftoverStatuses;
  if (leftoverQueries.length === 1) {
    setFields(leftoverQueries[0], leftoverVariants[0]);
  } else if (leftoverStatuses.size === 1 && sharedStatus && sharedStatus !== 'success') {
    leftoverQueries.forEach((queryText) => fields.status.set(queryText, sharedStatus));
  }
  return fields;
};

const getStatusMessage = (status: QueryEvaluationStatus, errorMessage?: string): string | undefined => {
  switch (status) {
    case 'failed':
      return errorMessage || 'Query failed to execute';
    case 'zero_results':
      return 'Query succeeded but returned zero search results';
    case 'not_run':
      return 'Query was not evaluated';
    default:
      return undefined;
  }
};

export const buildQueryEvaluationRows = ({
  queryTexts,
  evaluationByQueryText,
  experimentResults,
  variantStatusByQueryText,
  tookByQueryText,
  timestampByQueryText,
}: {
  queryTexts: string[];
  evaluationByQueryText: Map<string, QueryEvaluation>;
  experimentResults: ExperimentResultEntry[];
  variantStatusByQueryText: Map<string, QueryEvaluationStatus>;
  tookByQueryText?: Map<string, number>;
  timestampByQueryText?: Map<string, string>;
}): QueryEvaluationRow[] => {
  const experimentResultsByQuery = new Map<string, ExperimentResultEntry[]>();

  for (const result of experimentResults) {
    const queryText = result?.queryText;
    if (!queryText) {
      continue;
    }
    const existing = experimentResultsByQuery.get(queryText) ?? [];
    existing.push(result);
    experimentResultsByQuery.set(queryText, existing);
  }

  return queryTexts.map((queryText) => {
    const variantTook = tookByQueryText?.get(queryText);
    const variantTimestamp = timestampByQueryText?.get(queryText);
    const evaluation = evaluationByQueryText.get(queryText);
    if (evaluation) {
      // Since search-relevance#398 a query with zero search results gets an evaluation result
      // too, with every metric 0 and totalHits 0.
      const zeroResults = evaluation.totalHits === 0;
      return {
        ...evaluation,
        // Prefer evaluation-result fields; fall back to variant when absent.
        took: evaluation.took ?? variantTook,
        timestamp: evaluation.timestamp ?? variantTimestamp,
        status: zeroResults ? ('zero_results' as const) : ('success' as const),
        ...(zeroResults && { statusMessage: getStatusMessage('zero_results') }),
      };
    }

    const variantStatus = variantStatusByQueryText.get(queryText);
    const experimentEntries = experimentResultsByQuery.get(queryText) ?? [];
    const hasEvaluationId = experimentEntries.some((entry) => Boolean(entry.evaluationId));
    const withVariantFields = <T extends object>(
      row: T
    ): T & { took?: number; timestamp?: string } => {
      const withTook = variantTook === undefined ? row : { ...row, took: variantTook };
      return variantTimestamp === undefined
        ? withTook
        : { ...withTook, timestamp: variantTimestamp };
    };

    if (hasEvaluationId) {
      return withVariantFields({
        queryText,
        metrics: {},
        documentIds: [],
        status: 'success' as const,
      });
    }

    if (variantStatus) {
      return withVariantFields({
        queryText,
        metrics: {},
        documentIds: [],
        status: variantStatus,
        statusMessage: getStatusMessage(variantStatus),
      });
    }

    if (experimentEntries.length > 0) {
      return withVariantFields({
        queryText,
        metrics: {},
        documentIds: [],
        status: 'failed' as const,
        statusMessage: getStatusMessage('failed'),
      });
    }

    return withVariantFields({
      queryText,
      metrics: {},
      documentIds: [],
      status: 'not_run' as const,
      statusMessage: getStatusMessage('not_run'),
    });
  });
};

export const countQueryOutcomes = (rows: QueryEvaluationRow[]): QueryOutcomeCounts => {
  return rows.reduce(
    (counts, row) => {
      switch (row.status) {
        case 'zero_results':
          counts.zeroResults++;
          break;
        case 'failed':
          counts.failed++;
          break;
        case 'not_run':
          counts.notRun++;
          break;
        default:
          counts.success++;
      }
      return counts;
    },
    { success: 0, zeroResults: 0, failed: 0, notRun: 0 }
  );
};

export const parseVariantSources = (hits: Array<{ _source?: ExperimentVariantSource }>): ExperimentVariantSource[] =>
  hits.map((hit) => hit._source).filter((source): source is ExperimentVariantSource => Boolean(source));
