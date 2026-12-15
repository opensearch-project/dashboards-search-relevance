/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  EuiButton,
  EuiButtonEmpty,
  EuiCallOut,
  EuiModal,
  EuiModalBody,
  EuiModalFooter,
  EuiPanel,
  EuiResizableContainer,
  EuiDescriptionList,
  EuiDescriptionListTitle,
  EuiDescriptionListDescription,
  EuiSpacer,
  EuiToolTip,
  useIsWithinBreakpoints,
} from '@elastic/eui';
import React, { useCallback, useEffect, useState } from 'react';
import { RouteComponentProps, withRouter } from 'react-router-dom';
import {
  TableListView,
  reactRouterNavigate,
} from '../../../../../../src/plugins/opensearch_dashboards_react/public';
import { CoreStart } from '../../../../../../src/core/public';
import { ServiceEndpoints } from '../../../../common';
import {
  VisualComparison,
  convertFromSearchResult,
} from '../../query_compare/search_result/visual_comparison/visual_comparison';
import {
  Experiment,
  SearchResults,
  QueryEvaluation,
  QuerySnapshot,
  toQueryEvaluations,
  toQuerySnapshots,
  combineResults,
} from '../../../types/index';
import { MetricsSummaryPanel } from '../metrics/metrics_summary';
import {
  buildMobileMetricsColumn,
  hiddenOnMobile,
  queryMobileOptions,
} from '../metrics/query_results_mobile';
import {
  JACCARD_TOOL_TIP,
  RBO50_TOOL_TIP,
  RBO90_TOOL_TIP,
  FREQUENCY_WEIGHTED_TOOL_TIP,
  TOOK_TOOL_TIP,
} from '../../../../common';
import { formatTook } from '../../../utils/took';

interface PairwiseExperimentViewProps extends RouteComponentProps<{ id: string }> {
  http: CoreStart['http'];
  inputExperiment: Experiment;
  dataSourceId?: string | null;
}

type PairwiseTableRow = QueryEvaluation & {
  tookConfig0?: number;
  tookConfig1?: number;
};

export const PairwiseExperimentView: React.FC<PairwiseExperimentViewProps> = ({
  http,
  inputExperiment,
  history,
  dataSourceId,
}) => {
  const [experiment, setExperiment] = useState<Experiment | null>(null);
  const [searchConfigurations, setSearchConfigurations] = useState<any | null>(null);
  const [querySet, setQuerySet] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedQuery, setSelectedQuery] = useState<number | null>(null);
  const [queryResult1, setQueryResult1] = useState<SearchResults | null>(null);
  const [queryResult2, setQueryResult2] = useState<SearchResults | null>(null);

  const [queryEvaluations, setQueryEvaluations] = useState<QueryEvaluation[]>([]);
  const [querySnapshots, setQuerySnapshots] = useState<QuerySnapshot[][]>([]);

  const [tableColumns, setTableColumns] = useState<any[]>([]);

  // On a phone the comparison opens in a full-screen modal instead of beside the table.
  const compact = useIsWithinBreakpoints(['xs', 's']);

  const enrichEvaluationsWithTook = useCallback(
    (evaluations: QueryEvaluation[]): PairwiseTableRow[] => {
      const tookLookup = (snapshots: QuerySnapshot[] | undefined, queryText: string) =>
        snapshots?.find((snapshot) => snapshot.queryText === queryText)?.took;

      return evaluations.map((evaluation) => ({
        ...evaluation,
        tookConfig0: tookLookup(querySnapshots[0], evaluation.queryText),
        tookConfig1: tookLookup(querySnapshots[1], evaluation.queryText),
      }));
    },
    [querySnapshots]
  );

  const sanitizeResponse = (response) => response?.hits?.hits?.[0]?._source || undefined;

  const loadSearchConfigurations = async (searchConfigurationIds: string[]) => {
    const options = dataSourceId ? { query: { dataSourceId } } : {};
    const promises = searchConfigurationIds.map(async (id) => {
      return await http
        .get(ServiceEndpoints.SearchConfigurations + '/' + id, options)
        .then(sanitizeResponse);
    });
    return Promise.all(promises);
  };

  useEffect(() => {
    const fetchExperiment = async () => {
      try {
        setLoading(true);
        const options = dataSourceId ? { query: { dataSourceId } } : {};
        
        const _experiment = await http
          .get(ServiceEndpoints.Experiments + '/' + inputExperiment.id, options)
          .then(sanitizeResponse);
        const _searchConfigurations = _experiment
          ? await loadSearchConfigurations(_experiment.searchConfigurationList)
          : [];
        const _querySet = _experiment
          ? await http
              .get(ServiceEndpoints.QuerySets + '/' + _experiment.querySetId, options)
              .then(sanitizeResponse)
          : null;

        if (
          _experiment &&
          _searchConfigurations.length >= 2 &&
          _searchConfigurations.every(Boolean)
        ) {
          setExperiment(_experiment);
          setSearchConfigurations(_searchConfigurations);
          setQuerySet(_querySet);
          const parseResults = combineResults(
            toQueryEvaluations(_experiment),
            toQuerySnapshots(_experiment, _searchConfigurations[0].id),
            toQuerySnapshots(_experiment, _searchConfigurations[1].id)
          );
          if (parseResults.success) {
            setQueryEvaluations(parseResults.data[0]);
            setQuerySnapshots([parseResults.data[1], parseResults.data[2]]);
          } else {
            setError('Error parsing experiment');
            console.error('Error parsing query evaluations and snapshots:', parseResults.errors);
            setQueryEvaluations([]);
            setQuerySnapshots([]);
          }
        } else {
          setError('No matching experiment found');
        }
      } catch (err) {
        console.error('Failed to load experiment', err);
        setExperiment(null);
        setError('Error loading experiment data');
        console.error(err);
      } finally {
      }
    };

    fetchExperiment();
  }, [http, inputExperiment]);

  function extractMetricNames(queryEvaluations: any): string[] {
    if (queryEvaluations.length > 0) {
      return Object.keys(queryEvaluations[0].metrics);
    }
    return [];
  }

  useEffect(() => {
    if (experiment) {
      const metricNames = extractMetricNames(queryEvaluations);
      // metric tool tip texts
      const metricDescriptions: { [key: string]: string } = {
        jaccard: JACCARD_TOOL_TIP,
        rbo50: RBO50_TOOL_TIP,
        rbo90: RBO90_TOOL_TIP,
        frequencyWeighted: FREQUENCY_WEIGHTED_TOOL_TIP,
      };

      const selectQuery = (name: string) =>
        setSelectedQuery(queryEvaluations.findIndex((q) => q.queryText === name));

      const columns = [
        {
          field: 'queryText',
          name: 'Query',
          dataType: 'string',
          sortable: true,
          render: (name: string) => (
            <EuiButtonEmpty size="xs" onClick={() => selectQuery(name)} title={name}>
              {name}
            </EuiButtonEmpty>
          ),
          mobileOptions: queryMobileOptions(selectQuery),
        },
      ];
      metricNames.forEach((metricName) => {
        columns.push({
          field: 'metrics.' + metricName,
          name: (
            <EuiToolTip
              content={
                metricDescriptions[metricName] || `No description available for ${metricName}`
              }
            >
              <span>{metricName + '@' + experiment.size}</span>
            </EuiToolTip>
          ),
          dataType: 'number',
          sortable: true,
          render: (value) => {
            if (value !== undefined && value !== null) {
              return new Intl.NumberFormat(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              }).format(value);
            }
            return '-';
          },
          mobileOptions: hiddenOnMobile,
        });
      });
      columns.push(buildMobileMetricsColumn(metricNames));

      const configLabels = [
        searchConfigurations?.[0]?.name || 'A',
        searchConfigurations?.[1]?.name || 'B',
      ];
      const hasTook = querySnapshots.some((snapshots) =>
        snapshots?.some((snapshot) => snapshot.took !== undefined && snapshot.took !== null)
      );
      if (hasTook) {
        columns.push(
          {
            field: 'tookConfig0',
            name: (
              <EuiToolTip content={TOOK_TOOL_TIP}>
                <span>Time taken ({configLabels[0]})</span>
              </EuiToolTip>
            ),
            dataType: 'number',
            sortable: true,
            render: (value: number | undefined) => (
              <span data-test-subj="tookConfig0Cell">{formatTook(value)}</span>
            ),
          },
          {
            field: 'tookConfig1',
            name: (
              <EuiToolTip content={TOOK_TOOL_TIP}>
                <span>Time taken ({configLabels[1]})</span>
              </EuiToolTip>
            ),
            dataType: 'number',
            sortable: true,
            render: (value: number | undefined) => (
              <span data-test-subj="tookConfig1Cell">{formatTook(value)}</span>
            ),
          }
        );
      }

      setTableColumns(columns);
      setLoading(false);
    }
  }, [experiment, queryEvaluations, searchConfigurations, querySnapshots]);

  function resolve_attributes(ids, hits) {
    const res = ids.map((id) => hits.find((hit) => hit._id === id) || { _id: id });
    return res.map((x, index) => ({ ...x, rank: index + 1 }));
  }

  useEffect(() => {
    if (selectedQuery != null) {
      const queryText = queryEvaluations[selectedQuery].queryText;
      const snapshot1 = querySnapshots[0].find((s) => s.queryText === queryText).documentIds;
      const snapshot2 = querySnapshots[1].find((s) => s.queryText === queryText).documentIds;
      const query1 = {
        index: searchConfigurations[0].index,
        size: snapshot1.length,
        query: {
          terms: {
            _id: snapshot1,
          },
        },
      };
      const query2 = {
        index: searchConfigurations[1].index,
        size: snapshot2.length,
        query: {
          terms: {
            _id: snapshot2,
          },
        },
      };

      const dsQuery = dataSourceId ? { query: { dataSourceId } } : {};

      Promise.all([
        http.post(ServiceEndpoints.GetSearchResults, {
          body: JSON.stringify({ query: query1 }),
          ...dsQuery,
        }),
        http.post(ServiceEndpoints.GetSearchResults, {
          body: JSON.stringify({ query: query2 }),
          ...dsQuery,
        }),
      ])
        .then(([res1, res2]) => {
          setQueryResult1(resolve_attributes(snapshot1, convertFromSearchResult(res1.result)));
          setQueryResult2(resolve_attributes(snapshot2, convertFromSearchResult(res2.result)));
        })
        .catch((error: Error) => {
          console.error(error);
        });
    }
  }, [selectedQuery]);

  const findQueries = useCallback(
    async (search: any) => {
      const enriched = enrichEvaluationsWithTook(queryEvaluations);
      const filteredQueryEntries = search
        ? enriched.filter((q) => q.queryText.includes(search))
        : enriched;
      return { hits: filteredQueryEntries, total: filteredQueryEntries.length };
    },
    [queryEvaluations, enrichEvaluationsWithTook]
  );

  const experimentDetails = (
    <EuiPanel hasBorder={true}>
      <EuiDescriptionList type="column" compressed>
        <EuiDescriptionListTitle>Query Set</EuiDescriptionListTitle>
        <EuiDescriptionListDescription>
          <EuiButtonEmpty
            size="xs"
            {...reactRouterNavigate(history, `/querySet/view/${querySet?.id}${dataSourceId ? `?dataSourceId=${dataSourceId}` : ''}`)}
          >
            {querySet?.name}
          </EuiButtonEmpty>
        </EuiDescriptionListDescription>
        {searchConfigurations?.map((config, index) => (
          <React.Fragment key={config.id}>
            <EuiDescriptionListTitle>Search Configuration {index + 1}</EuiDescriptionListTitle>
            <EuiDescriptionListDescription>
              <EuiButtonEmpty
                size="xs"
                {...reactRouterNavigate(history, `/searchConfiguration/view/${config.id}${dataSourceId ? `?dataSourceId=${dataSourceId}` : ''}`)}
              >
                {config.name}
              </EuiButtonEmpty>
            </EuiDescriptionListDescription>
          </React.Fragment>
        ))}
      </EuiDescriptionList>
    </EuiPanel>
  );

  const queryResultsTable = error ? (
    <EuiCallOut title="Error" color="danger">
      <p>{error}</p>
    </EuiCallOut>
  ) : (
    <TableListView
      key={`table-${queryEvaluations.length}`}
      entityName="Query"
      entityNamePlural="Queries"
      tableColumns={tableColumns}
      findItems={findQueries}
      loading={loading}
      initialPageSize={10}
      search={{
        box: {
          incremental: true,
          placeholder: 'Query...',
          schema: true,
        },
      }}
    />
  );

  const comparison = selectedQuery != null && queryResult1 && queryResult2 && (
    <VisualComparison
      queryResult1={queryResult1}
      queryResult2={queryResult2}
      queryText={queryEvaluations[selectedQuery].queryText}
      resultText1={`${searchConfigurations[0].name} result`}
      resultText2={`${searchConfigurations[1].name} result`}
    />
  );

  // Clear the results too, so the next query's modal doesn't open on this query's comparison.
  const closeComparison = () => {
    setSelectedQuery(null);
    setQueryResult1(null);
    setQueryResult2(null);
  };

  const resultsPane = (
    <EuiPanel hasBorder paddingSize="l" className="srwQueryResultsPane">
      {compact ? (
        <>
          {queryResultsTable}
          {comparison && (
            <EuiModal
              onClose={closeComparison}
              className="srwDocumentScoresModal"
              data-test-subj="pairwiseComparisonModalMobile"
            >
              <EuiModalBody>{comparison}</EuiModalBody>
              <EuiModalFooter>
                <EuiButton fill onClick={closeComparison}>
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
                {queryResultsTable}
              </EuiResizablePanel>

              <EuiResizableButton />

              <EuiResizablePanel initialSize={50} minSize="30%">
                {comparison}
              </EuiResizablePanel>
            </>
          )}
        </EuiResizableContainer>
      )}
    </EuiPanel>
  );

  return (
    <>
      {experimentDetails}
      <EuiSpacer size="m" />
      <MetricsSummaryPanel
        metrics={queryEvaluations.map((q) => q.metrics)}
        tookValues={[
          ...(querySnapshots[0] ?? []).map((snapshot) => snapshot.took),
          ...(querySnapshots[1] ?? []).map((snapshot) => snapshot.took),
        ]}
      />
      <EuiSpacer size="m" />
      {resultsPane}
    </>
  );
};

export const PairwiseExperimentViewWithRouter = withRouter(PairwiseExperimentView);

export default PairwiseExperimentViewWithRouter;
