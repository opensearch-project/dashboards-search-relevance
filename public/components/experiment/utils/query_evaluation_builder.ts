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

export const getQueryExecutionOrder = (experimentResults: ExperimentResultEntry[]): string[] => {
  const order: string[] = [];
  const seen = new Set<string>();

  for (const result of experimentResults) {
    const queryText = result?.queryText;
    if (queryText && !seen.has(queryText)) {
      seen.add(queryText);
      order.push(queryText);
    }
  }

  return order;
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

const variantsInExecutionOrder = (
  queryExecutionOrder: string[],
  variants: ExperimentVariantSource[]
): ExperimentVariantSource[] | null => {
  if (queryExecutionOrder.length === 0 || variants.length !== queryExecutionOrder.length) {
    return null;
  }
  return [...variants].sort((a, b) =>
    String(a.timestamp ?? '').localeCompare(String(b.timestamp ?? ''))
  );
};

export const mapQueryStatusesFromVariants = (
  queryExecutionOrder: string[],
  variants: ExperimentVariantSource[]
): Map<string, QueryEvaluationStatus> => {
  const statusByQuery = new Map<string, QueryEvaluationStatus>();
  const sortedVariants = variantsInExecutionOrder(queryExecutionOrder, variants);
  if (!sortedVariants) {
    return statusByQuery;
  }

  queryExecutionOrder.forEach((queryText, index) => {
    const variantStatus = classifyVariant(sortedVariants[index]);
    if (variantStatus && variantStatus !== 'success') {
      statusByQuery.set(queryText, variantStatus);
    }
  });

  return statusByQuery;
};

/**
 * Map per-query took from experiment variants (including zero-hit rows that store took
 * on the variant results map next to "details": "no search hits found").
 */
export const mapTookFromVariants = (
  queryExecutionOrder: string[],
  variants: ExperimentVariantSource[]
): Map<string, number> => {
  const tookByQuery = new Map<string, number>();
  const sortedVariants = variantsInExecutionOrder(queryExecutionOrder, variants);
  if (!sortedVariants) {
    return tookByQuery;
  }

  queryExecutionOrder.forEach((queryText, index) => {
    const took = parseTook(sortedVariants[index]?.results?.took);
    if (took !== undefined) {
      tookByQuery.set(queryText, took);
    }
  });

  return tookByQuery;
};

export const mapTimestampsFromVariants = (
  queryExecutionOrder: string[],
  variants: ExperimentVariantSource[]
): Map<string, string> => {
  const timestampByQuery = new Map<string, string>();
  const sortedVariants = variantsInExecutionOrder(queryExecutionOrder, variants);
  if (!sortedVariants) {
    return timestampByQuery;
  }

  queryExecutionOrder.forEach((queryText, index) => {
    const timestamp = sortedVariants[index]?.timestamp;
    if (typeof timestamp === 'string' && timestamp.length > 0) {
      timestampByQuery.set(queryText, timestamp);
    }
  });

  return timestampByQuery;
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
      return {
        ...evaluation,
        // Prefer evaluation-result fields; fall back to variant when absent.
        took: evaluation.took ?? variantTook,
        timestamp: evaluation.timestamp ?? variantTimestamp,
        status: 'success' as const,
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
