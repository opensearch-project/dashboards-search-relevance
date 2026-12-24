/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  EuiCallOut,
  EuiFlexGroup,
  EuiFlexItem,
  EuiButtonEmpty,
  EuiIcon,
  EuiText,
  EuiPanel,
  EuiPageTemplate,
  EuiPageHeader,
  EuiButtonIcon,
  EuiButton,
  EuiSpacer,
  EuiBadge,
  EuiHealth,
  EuiToolTip,
} from '@elastic/eui';
import { RouteComponentProps, withRouter } from 'react-router-dom';
import moment from 'moment';
import {
  reactRouterNavigate,
  TableListView,
  useOpenSearchDashboards,
} from '../../../../../../src/plugins/opensearch_dashboards_react/public';
import { CoreStart } from '../../../../../../src/core/public';
import {
  Routes,
  SavedObjectIds,
  extractUserMessageFromError,
  getExperimentDisplayName,
} from '../../../../common';
import { DeleteModal } from '../../common/DeleteModal';
import { DashboardInstallModal } from '../../common/dashboard_install_modal';
import { useConfig } from '../../../contexts/date_format_context';
import { printType } from '../../../types/index';
import { ExperimentService } from '../services/experiment_service';
import { TemplateCards } from '../template_card/template_cards';
import {
  dashboardUrl,
  createPhraseFilter,
  addDaysToTimestamp,
  checkDashboardsInstalled,
  getScopedSavedObjectId,
} from '../../common_utils/dashboards';
import { getStatusColor } from '../../common_utils/status';
import { ScheduleModal } from './ScheduleModal';
import { DeleteScheduleModal } from './DeleteScheduleModal';
import gradientGenerateIcon from '../../../assets/gradient_generate_icon.svg';
import './experiment_listing.scss';
import { cardTitleMobileOptions, noHeaderMobileOptions } from '../../common/mobile_table';

interface ExperimentListingProps extends RouteComponentProps {
  http: CoreStart['http'];
  dataSourceId?: string;
  onAskAI?: () => void;
}

export const ExperimentListing: React.FC<ExperimentListingProps> = ({
  http,
  history,
  dataSourceId,
  onAskAI,
}) => {
  const { dateFormat } = useConfig();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const experimentService = new ExperimentService(http);

  const [showDeleteExperimentModal, setShowDeleteExperimentModal] = useState(false);
  const [showDeleteScheduleModal, setShowDeleteScheduleModal] = useState(false);
  const [experimentToDelete, setExperimentToDelete] = useState<any>(null);
  // The underlying selected experiment to schedule
  const [experimentToSchedule, setExperimentToSchedule] = useState<any>(null);
  // The actual schedule with cron expression for the experiment to be scheduled
  const [scheduledForExperiment, setScheduledForExperiment] = useState<any>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [tableData, setTableData] = useState<any[]>([]);
  // Dashboard installation modal state
  const [showDashboardInstallModal, setShowDashboardInstallModal] = useState(false);
  const [pendingDashboardAction, setPendingDashboardAction] = useState<
    (() => Promise<void>) | null
  >(null);
  // Whether the modal to schedule an experiment is shown
  const [showScheduleExperimentModal, setShowScheduleExperimentModal] = useState(false);
  const [isAICalloutDismissed, setIsAICalloutDismissed] = useState(false);

  const { services } = useOpenSearchDashboards();
  const share = services.share;
  const workspaceId = services.workspaces?.currentWorkspaceId$?.getValue();

  const [isChatWindowOpen, setIsChatWindowOpen] = useState(
    () => services.chat?.isWindowOpen() ?? false
  );

  useEffect(() => {
    const sub = services.chat?.getWindowState$()?.subscribe((state) => {
      setIsChatWindowOpen(state.isWindowOpen);
    });
    return () => sub?.unsubscribe();
  }, [services.chat]);

  // An error hides the table, and only the table loads data, so clear the error to load again
  const reloadTable = () => {
    setError(null);
    setRefreshKey((prev) => prev + 1);
  };

  // Clear cached table data when data source changes so findExperiments re-fetches
  useEffect(() => {
    setTableData([]);
    reloadTable();
  }, [dataSourceId]);

  // Custom hook for experiment polling
  const useExperimentPolling = () => {
    const [experiments, setExperiments] = useState<any[]>([]);
    const intervalRef = useRef<NodeJS.Timeout | null>(null);
    const previousExperiments = useRef<any[]>([]);
    const [isBackgroundRefreshing, setIsBackgroundRefreshing] = useState(false);
    const pollingStartTime = useRef<number>(0);
    const errorCount = useRef<number>(0);

    const MAX_POLLING_DURATION = 10 * 60 * 1000;
    const MAX_ERRORS = 3;

    const startPolling = () => {
      if (intervalRef.current) return;

      pollingStartTime.current = Date.now();
      intervalRef.current = setInterval(async () => {
        if (
          Date.now() - pollingStartTime.current > MAX_POLLING_DURATION ||
          errorCount.current >= MAX_ERRORS
        ) {
          clearInterval(intervalRef.current!);
          intervalRef.current = null;
          setIsBackgroundRefreshing(false);
          return;
        }

        if (isBackgroundRefreshing) return;

        setIsBackgroundRefreshing(true);
        try {
          const parseResults = await experimentService.getExperiments(dataSourceId);

          if (parseResults.success) {
            const updatedList = parseResults.data;
            errorCount.current = 0;

            if (previousExperiments.current.length > 0) {
              const completions = updatedList.filter((curr) => {
                const prev = previousExperiments.current.find((p) => p.id === curr.id);
                return prev?.status === 'PROCESSING' && curr.status === 'COMPLETED';
              });

              completions.forEach((exp) => {
                services.notifications?.toasts.addSuccess({
                  title: 'Experiment Completed',
                  text: `Experiment ${exp.id} has completed successfully.`,
                });
              });
            }

            if (JSON.stringify(previousExperiments.current) !== JSON.stringify(updatedList)) {
              previousExperiments.current = updatedList;
              setExperiments(updatedList);
              setTableData(updatedList);
              setRefreshKey((prev) => prev + 1);
            }

            if (!updatedList.some((exp) => exp.status === 'PROCESSING')) {
              clearInterval(intervalRef.current!);
              intervalRef.current = null;
            }
          }
        } catch (err) {
          console.error('Background refresh failed:', err);
          errorCount.current++;
        } finally {
          setIsBackgroundRefreshing(false);
        }
      }, 15000);
    };

    const hasProcessing = experiments.some((exp) => exp.status === 'PROCESSING');

    useEffect(() => {
      if (hasProcessing && !intervalRef.current) {
        startPolling();
      }
      return () => {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      };
    }, [hasProcessing]);

    return { experiments, setExperiments, isBackgroundRefreshing, hasProcessing };
  };

  const {
    experiments,
    setExperiments,
    isBackgroundRefreshing,
    hasProcessing,
  } = useExperimentPolling();

  const openDashboard = async (experiment: any, dashboardId: string, indexPatternId: string) => {
    const resolvedDashboardId = getScopedSavedObjectId(dashboardId, workspaceId, dataSourceId);
    const resolvedIndexPatternId = getScopedSavedObjectId(indexPatternId, workspaceId, dataSourceId);

    const filters = [createPhraseFilter('experimentId', experiment.id, resolvedIndexPatternId)];

    // Create timeRange from experiment timestamp
    const timeRange = {
      from: addDaysToTimestamp(experiment.timestamp, -1),
      to: "now",
    };

    const url = await dashboardUrl(
      share,
      resolvedDashboardId,
      resolvedIndexPatternId,
      filters,
      timeRange,
      dataSourceId
    );
    window.open(url, '_blank');
  };

  const handleVisualizationClick = async (
    experiment: any,
    dashboardId: string,
    indexPatternId: string
  ) => {
    try {
      const dashboardsAreInstalled = await checkDashboardsInstalled(http, workspaceId, dataSourceId);
      if (!dashboardsAreInstalled) {
        setPendingDashboardAction(() => () =>
          openDashboard(experiment, dashboardId, indexPatternId)
        );
        setShowDashboardInstallModal(true);
        return;
      }

      // If dashboards are already installed, open directly
      await openDashboard(experiment, dashboardId, indexPatternId);
    } catch (error) {
      console.error('Failed to open dashboard:', error);
      setError('Failed to open dashboard visualization');
    }
  };

  const handleEvaluationVisualizationClick = async (experiment: any) => {
    const dashboardId = SavedObjectIds.ExperimentDeepDive;
    const indexPatternId = SavedObjectIds.SearchEvaluationIndexPattern;
    await handleVisualizationClick(experiment, dashboardId, indexPatternId);
  };

  const handlePointwiseExperimentScheduledRunsVisualizationClick = async (experiment: any) => {
    const dashboardId = SavedObjectIds.PointwiseExperimentScheduledRuns;
    const indexPatternId = SavedObjectIds.SearchEvaluationIndexPattern;
    await handleVisualizationClick(experiment, dashboardId, indexPatternId);
  };

  const handleHybridVisualizationClick = async (experiment: any) => {
    const dashboardId = SavedObjectIds.ExperimentVariantComparison;
    const indexPatternId = SavedObjectIds.SearchEvaluationIndexPattern;
    await handleVisualizationClick(experiment, dashboardId, indexPatternId);
  };

  // Handle manual dashboard installation
  const handleManualDashboardInstall = async () => {
    setPendingDashboardAction(null); // Clear any existing pending action
    setShowDashboardInstallModal(true);
  };

  // Handle delete function
  const handleDeleteExperiment = async () => {
    if (!experimentToDelete) return;

    setIsLoading(true);
    try {
      await experimentService.deleteExperiment(experimentToDelete.id, dataSourceId);

      // Close modal and clear state first
      setShowDeleteExperimentModal(false);
      setExperimentToDelete(null);
      setError(null);

      // Clear tableData to force fresh fetch
      setTableData([]);

      // Force table refresh after deletion
      setRefreshKey((prev) => prev + 1);
    } catch (err) {
      console.error('Failed to delete experiment', err);
      setError('Failed to delete experiment');
      setShowDeleteExperimentModal(false);
      setExperimentToDelete(null);
    } finally {
      setIsLoading(false);
    }
  };

  // Handle delete schedule function
  const handleDeleteSchedule = async () => {
    if (!scheduledForExperiment) return;

    setIsLoading(true);
    try {
      await experimentService.deleteScheduledExperiment(scheduledForExperiment.id, dataSourceId);

      // Close modal and clear state first
      setShowDeleteScheduleModal(false);
      setExperimentToSchedule(null);
      setError(null);

      // Clear tableData to force fresh fetch
      setTableData([]);

      // Force table refresh after deletion
      setRefreshKey((prev) => prev + 1);
    } catch (err) {
      console.error('Failed to delete schedule', err);
      setError('Failed to delete schedule');
      setShowDeleteScheduleModal(false);
      setExperimentToSchedule(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateScheduledExperiment = async (cronExpression: String) => {
    if (!experimentToSchedule) return;

    setIsLoading(true);
    try {
      await experimentService.createScheduledExperiment(JSON.stringify({
        experimentId: experimentToSchedule.id,
        cronExpression: `${cronExpression.trim()}`
      }), dataSourceId);

      setShowScheduleExperimentModal(false);
      setExperimentToSchedule(null);
      setError(null);
    } catch (err) {
      console.error('Failed to schedule experiment', err);
      setError('Failed to schedule experiment');
      setShowScheduleExperimentModal(false);
      setExperimentToSchedule(null);
    } finally {
      setIsLoading(false);
      // Clear tableData to force fresh fetch
      setTableData([]);

      // Force table refresh after deletion
      setRefreshKey((prev) => prev + 1);
    }
  }

  const experimentMatchesSearch = (item: any, rawSearch: string) => {
    const term = rawSearch.trim().toLowerCase();
    if (!term) {
      return true;
    }
    const displayName = getExperimentDisplayName(item?.name).toLowerCase();
    return (
      item.id?.toLowerCase().includes(term) ||
      item.type?.toLowerCase().includes(term) ||
      item.status?.toLowerCase().includes(term) ||
      (typeof item.name === 'string' && item.name.toLowerCase().includes(term)) ||
      (typeof item.description === 'string' && item.description.toLowerCase().includes(term)) ||
      displayName.includes(term)
    );
  };

  const getScheduledExperiment = async (experimentId: string) => {
    setIsLoading(true);
    try {
      const scheduledExperiment = (await experimentService.getScheduledExperiment(experimentId, dataSourceId));
      return scheduledExperiment.data;
    } catch (err) {
      console.error('Failed to retrieve schedule', err);
      setError('Failed to retrieve schedule');
    } finally {
      setIsLoading(false);
    }
  };

  // Column definitions
  const tableColumns = [
    {
      field: 'name',
      name: 'Name',
      mobileOptions: cardTitleMobileOptions,
      dataType: 'string',
      sortable: true,
      width: '27%',
      truncateText: true,
      render: (
        _name: string | undefined,
        experiment: { id: string; name?: string; description?: string }
      ) => {
        const fullName = getExperimentDisplayName(experiment.name);
        const description =
          typeof experiment.description === 'string' ? experiment.description.trim() : '';
        const navigateProps = reactRouterNavigate(
          history,
          `${Routes.ExperimentViewPrefix}/${experiment.id}${
            dataSourceId ? `?dataSourceId=${dataSourceId}` : ''
          }`
        );
        const tooltipContent = (
          <div className="srgExperimentListingNameTooltip">
            <span className="srgExperimentListingNameTooltip__name">{fullName}</span>
            {description ? (
              <span className="srgExperimentListingNameTooltip__description">{description}</span>
            ) : null}
          </div>
        );
        const nameButton = (
          <EuiButtonEmpty size="xs" className="srgExperimentListingNameButton" {...navigateProps}>
            <span className="srgExperimentListingNameButton__label">{fullName}</span>
          </EuiButtonEmpty>
        );
        return (
          <EuiToolTip
            content={tooltipContent}
            delay="regular"
            anchorClassName="srgExperimentListingNameTooltipAnchor"
          >
            {nameButton}
          </EuiToolTip>
        );
      },
    },
    {
      field: 'type',
      name: 'Experiment Type',
      dataType: 'string',
      sortable: true,
      render: (type: string) => <EuiText size="s">{printType(type)}</EuiText>,
    },
    {
      field: 'status',
      name: 'Status',
      dataType: 'string',
      sortable: true,
      render: (status: string) => {
        return <EuiHealth color={getStatusColor(status)}>{status}</EuiHealth>;
      },
    },
    {
      field: 'size',
      name: 'Queries Run',
      width: '10%',
      render: (size: number) => <EuiText size="s">{size}</EuiText>,
    },
    {
      field: 'timestamp',
      name: 'Timestamp',
      dataType: 'string',
      sortable: true,
      render: (timestamp: string) => (
        <EuiText size="s">{moment(timestamp).format(dateFormat)}</EuiText>
      ),
    },
    {
      field: 'id',
      name: 'Actions',
      mobileOptions: noHeaderMobileOptions,
      width: '10%',
      render: (id: string, item: any) => (
        <>
          {item.type === 'POINTWISE_EVALUATION' && item.status === 'COMPLETED' && (
            <EuiToolTip content="View Visualization">
              <EuiButtonIcon
                aria-label="Visualization"
                iconType="dashboardApp"
                color="primary"
                onClick={() => handleEvaluationVisualizationClick(item)}
              />
            </EuiToolTip>
          )}
          {item.type === 'HYBRID_OPTIMIZER' && item.status === 'COMPLETED' && (
            <EuiToolTip content="View Visualization">
              <EuiButtonIcon
                aria-label="Visualization"
                iconType="dashboardApp"
                color="primary"
                onClick={() => handleHybridVisualizationClick(item)}
              />
            </EuiToolTip>
          )}
          <EuiToolTip content="Delete">
            <EuiButtonIcon
              aria-label="Delete"
              iconType="trash"
              color="danger"
              onClick={() => {
                setExperimentToDelete(item);
                setShowDeleteExperimentModal(true);
              }}
            />
          </EuiToolTip>
          {item.type === 'POINTWISE_EVALUATION' && item.status === 'COMPLETED' && (
            displayScheduleIcon(item)
          )}
          {item.type === 'HYBRID_OPTIMIZER' && item.status === 'COMPLETED' && (
            displayScheduleIcon(item)
          )}
          {item.type === 'POINTWISE_EVALUATION' && item.isScheduled === true && (
            <EuiButtonIcon
              aria-label="Visualization"
              title="View Scheduled Runs"
              iconType="dashboardApp"
              color="primary"
              onClick={() => handlePointwiseExperimentScheduledRunsVisualizationClick(item)}
            />
          )}
        </>
      ),
    },
  ];

  const handleDeleteScheduleIconClick = async (experimentId: String) => {
    const scheduleForExperiment = await getScheduledExperiment(experimentId.valueOf())
    setScheduledForExperiment(scheduleForExperiment);
    setShowDeleteScheduleModal(true);
  }

  const displayScheduleIcon = (item: any) => {
    if (item.isScheduled === true) {
      return (
        <EuiToolTip content="Delete Schedule">
          <EuiButtonIcon
            aria-label="Schedule"
            iconType="clock"
            color="primary"
            onClick={() => {
              handleDeleteScheduleIconClick(item.id);
            }}
          />
        </EuiToolTip>
      );
    } else {
      return (
        <EuiToolTip content="Schedule Experiment">
          <EuiButtonIcon
            aria-label="Schedule"
            iconType="clock"
            color="text"
            onClick={() => {
              setExperimentToSchedule(item);
              setShowScheduleExperimentModal(true);
            }}
          />
        </EuiToolTip>
      );
    }
  };

  // Data fetching function
  const findExperiments = async (search: any) => {
    // Use tableData if available (from polling or previous fetch). Always filter from the
    // full cached list so search never permanently shrinks the cache.
    if (tableData.length > 0) {
      const filteredList = search
        ? tableData.filter((item) => experimentMatchesSearch(item, search))
        : tableData;
      return {
        total: filteredList.length,
        hits: filteredList,
      };
    }

    // Initial fetch only
    setIsLoading(true);
    setError(null);
    try {
      const parseResults = await experimentService.getExperiments(dataSourceId);

      if (!parseResults.success) {
        console.error(parseResults.errors);
        setError('Failed to parse experiment document');
        return {
          total: 0,
          hits: [],
        };
      }

      const list = parseResults.data;
      // Always cache the full unfiltered list. Search only affects the returned hits so
      // clearing the search box (or remounting after delete/refresh with an empty term)
      // restores all rows. Keeping the full list also preserves hasProcessing for polling.
      setExperiments(list);
      setTableData(list);

      const filteredList = search
        ? list.filter((item) => experimentMatchesSearch(item, search))
        : list;

      return {
        total: filteredList.length,
        hits: filteredList,
      };
    } catch (err) {
      console.error('Failed to load experiments', err);
      const errorMessage = extractUserMessageFromError(err);
      setError(errorMessage ? errorMessage : 'Failed to load experiments due to an unknown error.');
      return {
        total: 0,
        hits: [],
      };
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <EuiPageTemplate paddingSize="l" restrictWidth="100%">
      <EuiPageHeader
        pageTitle="Experiments"
        description={`Manage your existing experiments and create new ones. Click on a card to create an experiment.${hasProcessing ? ` (Auto-refreshing for 10 min${isBackgroundRefreshing ? ' ●' : ''})` : ''
          }`}
        rightSideItems={[
          <EuiButton onClick={reloadTable} size="s" iconType="refresh" isLoading={isLoading}>
            Refresh
          </EuiButton>,
          <EuiButton
            onClick={handleManualDashboardInstall}
            size="s"
            iconType="dashboardApp"
            color="primary"
          >
            Install Dashboards
          </EuiButton>,
        ]}
      />

      <EuiSpacer size="m" />

      {onAskAI && !isAICalloutDismissed && !isChatWindowOpen && (
        <>
          <EuiCallOut
            title={
              <EuiFlexGroup direction="column" gutterSize="s" alignItems="flexStart" responsive={false}>
                <EuiFlexItem>Tune your relevance with AI.</EuiFlexItem>
                <EuiFlexItem grow={false}>
                  <div className="chatHeaderButton__borderWrapper">
                    <EuiButtonEmpty
                      size="s"
                      onClick={onAskAI}
                      color="primary"
                      className="chatHeaderButton__button"
                    >
                      <EuiIcon type={gradientGenerateIcon} size="s" className="chatHeaderButton__icon" />
                      Ask AI
                    </EuiButtonEmpty>
                  </div>
                </EuiFlexItem>
              </EuiFlexGroup>
            }
            color="success"
            iconType="search"
            dismissible
            onDismiss={() => setIsAICalloutDismissed(true)}
          />
          <EuiSpacer size="m" />
        </>
      )}

      <TemplateCards history={history} onClose={() => { }} />

      <EuiSpacer size="m" />

      <EuiFlexItem>
        <EuiText>Click a name to view experiment details.</EuiText>
        {error && (
          <EuiCallOut title="Error" color="danger">
            <p>{error}</p>
          </EuiCallOut>
        )}
        {!error && (
          <TableListView
            key={`${refreshKey}-${dataSourceId ?? ''}`}
            headingId="experimentListingHeading"
            entityName="Experiment"
            entityNamePlural="Experiments"
            tableColumns={tableColumns}
            findItems={findExperiments}
            loading={isLoading}
            initialPageSize={10}
            search={{
              box: {
                incremental: true,
                placeholder: 'Search by name, description, id, type, or status...',
                schema: true,
              },
            }}
            sorting={{
              sort: {
                field: 'timestamp',
                direction: 'desc',
              },
            }}
          />
        )}
      </EuiFlexItem>

      {/* Delete Confirmation Modal */}
      {showDeleteExperimentModal && experimentToDelete && (
        <DeleteModal
          onClose={() => {
            setShowDeleteExperimentModal(false);
            setExperimentToDelete(null);
          }}
          onConfirm={handleDeleteExperiment}
          itemName={experimentToDelete.id}
        />
      )}

      {/* Dashboard Installation Modal */}
      {showDashboardInstallModal && (
        <DashboardInstallModal
          onClose={() => setShowDashboardInstallModal(false)}
          onSuccess={pendingDashboardAction}
          http={http}
          setError={setError}
          workspaceId={workspaceId}
          dataSourceId={dataSourceId}
        />
      )}

      {/* Job Scheduling Modal */}
      {showScheduleExperimentModal && experimentToSchedule && (
        <ScheduleModal
          onClose={() => {
            setShowScheduleExperimentModal(false);
            setExperimentToSchedule(null);
          }}
          onSubmit={handleCreateScheduledExperiment}
          itemName={experimentToSchedule.id}
        />
      )}

      {/* Delete Job Scheduling Modal */}
      {showDeleteScheduleModal && scheduledForExperiment && (
        <DeleteScheduleModal
          onClose={() => {
            setShowDeleteScheduleModal(false);
            setScheduledForExperiment(null);
          }}
          onSubmit={handleDeleteSchedule}
          scheduleForExperiment={scheduledForExperiment}
        />
      )}
    </EuiPageTemplate>
  );
};

export const ExperimentListingWithRoute = withRouter(ExperimentListing);

export default ExperimentListingWithRoute;
