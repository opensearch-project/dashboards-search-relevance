/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { ExperimentListing } from '../views/experiment_listing';

const mockHttp = {
  get: jest.fn(),
  delete: jest.fn(),
};

const mockHistory = {
  push: jest.fn(),
};

let capturedFindItems: any = null;

const mockGetExperiments = jest.fn();
const mockDeleteExperiment = jest.fn();

jest.mock('../services/experiment_service', () => {
  return {
    ExperimentService: jest.fn().mockImplementation(() => ({
      getExperiments: mockGetExperiments,
      deleteExperiment: mockDeleteExperiment,
    })),
  };
});

jest.mock('../../../contexts/date_format_context', () => ({
  useConfig: () => ({ dateFormat: 'YYYY-MM-DD' }),
}));

jest.mock('@elastic/eui', () => {
  const originalModule = jest.requireActual('@elastic/eui');
  return {
    ...originalModule,
    EuiToolTip: ({ children, content }: any) => (
      <div data-test-subj="eui-tooltip" data-tooltip-content={content}>
        {children}
      </div>
    ),
  };
});

jest.mock('../../../../../../src/plugins/opensearch_dashboards_react/public', () => {
  const React = require('react');
  return {
    useOpenSearchDashboards: () => ({
      services: {
        notifications: { toasts: { addSuccess: jest.fn() } },
        share: {},
      },
    }),
    TableListView: ({ tableColumns, findItems }: any) => {
      capturedFindItems = findItems;
      const [items, setItems] = React.useState<any[]>([]);
      React.useEffect(() => {
        findItems('').then((res: any) => setItems(res.hits));
      }, []);
      return (
        <div data-testid="table-list-view">
          Table List View
          {items.map((item, rowIdx) => (
            <div key={rowIdx} data-testid={`row-${item.id}`}>
              {tableColumns.map((col: any, colIdx: number) => (
                <div key={colIdx} data-testid={`column-${col.field || colIdx}`}>
                  {col.render ? col.render(item[col.field], item) : item[col.field]}
                </div>
              ))}
            </div>
          ))}
        </div>
      );
    },
    reactRouterNavigate: () => ({}),
  };
});

jest.mock('../template_card/template_cards', () => ({
  TemplateCards: () => <div>Template Cards</div>,
}));

jest.mock('../../common/DeleteModal', () => ({
  DeleteModal: ({ onClose, onConfirm }) => (
    <div>
      <button onClick={onClose}>Cancel</button>
      <button onClick={onConfirm}>Confirm</button>
    </div>
  ),
}));

describe('ExperimentListing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedFindItems = null;
  });

  it('renders page header and template cards', () => {
    mockHttp.get.mockResolvedValue({ hits: { hits: [] } });

    render(<ExperimentListing http={mockHttp} history={mockHistory} />);

    expect(screen.getByText('Experiments')).toBeInTheDocument();
    expect(screen.getByText('Template Cards')).toBeInTheDocument();
    expect(screen.getByText('Table List View')).toBeInTheDocument();
  });

  it('renders refresh and install dashboards buttons', () => {
    mockHttp.get.mockResolvedValue({ hits: { hits: [] } });

    render(<ExperimentListing http={mockHttp} history={mockHistory} />);

    expect(screen.getByText('Refresh')).toBeInTheDocument();
    expect(screen.getByText('Install Dashboards')).toBeInTheDocument();
  });

  it('handles experiment deletion', async () => {
    const mockExperiment = { id: 'exp-1', type: 'PAIRWISE_COMPARISON' };
    mockHttp.get.mockResolvedValue({ hits: { hits: [] } });
    mockHttp.delete.mockResolvedValue({});

    render(<ExperimentListing http={mockHttp} history={mockHistory} />);

    // Simulate delete action would be triggered from table actions
    // This is a simplified test since the actual delete is triggered from table row actions
    expect(screen.queryByText('Cancel')).not.toBeInTheDocument();
  });

  it('displays error message when fetch fails', async () => {
    mockHttp.get.mockRejectedValue(new Error('Fetch failed'));

    render(<ExperimentListing http={mockHttp} history={mockHistory} />);

    await waitFor(() => {
      expect(screen.getByText('Error')).toBeInTheDocument();
    });
  });

  it('filters by id, type, and status', async () => {
    const mockData = [
      { id: "exp-1", type: "PAIRWISE", status: "RUNNING" },
      { id: "exp-2", type: "HYBRID", status: "FAILED" },
      { id: "xyz-123", type: "POINTWISE", status: "COMPLETED" }
    ];

    mockGetExperiments.mockResolvedValue({
      success: true,
      data: mockData
    });

    render(<ExperimentListing http={mockHttp} history={mockHistory} />);

    await waitFor(() => expect(capturedFindItems).toBeDefined());

    await act(async () => {
      await capturedFindItems("");
    });
    // 1. Search by ID
    let result = await capturedFindItems("xyz");
    expect(result.hits.length).toBe(1);
    expect(result.hits[0].id).toBe("xyz-123");

    // 2. Search by TYPE
    result = await capturedFindItems("pairwise");
    expect(result.hits.length).toBe(1);
    expect(result.hits[0].type).toBe("PAIRWISE");

    // 3. Search by STATUS
    result = await capturedFindItems("completed");
    expect(result.hits.length).toBe(1);
    expect(result.hits[0].status).toBe("COMPLETED");
  });

  it('restores the full list after a search-filtered fetch on a cold cache', async () => {
    // Regression: when tableData is empty and findItems is first called with a search term,
    // the full unfiltered list must still be cached so clearing search restores every row.
    const mockData = [
      { id: 'exp-1', type: 'PAIRWISE', status: 'RUNNING' },
      { id: 'exp-2', type: 'HYBRID', status: 'FAILED' },
      { id: 'xyz-123', type: 'POINTWISE', status: 'COMPLETED' },
    ];

    // Mount auto-fetch returns empty so tableData stays empty (still a cold cache).
    mockGetExperiments
      .mockResolvedValueOnce({ success: true, data: [] })
      .mockResolvedValue({ success: true, data: mockData });

    render(<ExperimentListing http={mockHttp} history={mockHistory} />);

    await waitFor(() => expect(capturedFindItems).toBeDefined());

    // Allow the TableListView mount fetch (empty list) to settle.
    await act(async () => {
      await Promise.resolve();
    });

    // Cold network fetch with an active search term — return filtered hits, cache all rows.
    let result: any;
    await act(async () => {
      result = await capturedFindItems('xyz');
    });
    expect(result.hits).toHaveLength(1);
    expect(result.hits[0].id).toBe('xyz-123');

    // Clearing search uses the full cache (no extra fetch) and restores all experiments.
    const fetchCountAfterSearch = mockGetExperiments.mock.calls.length;
    await act(async () => {
      result = await capturedFindItems('');
    });
    expect(result.hits).toHaveLength(3);
    expect(result.hits.map((h: { id: string }) => h.id)).toEqual([
      'exp-1',
      'exp-2',
      'xyz-123',
    ]);
    expect(mockGetExperiments.mock.calls.length).toBe(fetchCountAfterSearch);
  });

  it('renders correct tooltips for experiment actions', async () => {
    const mockData = [
      { id: "exp-1", type: "POINTWISE_EVALUATION", status: "COMPLETED", isScheduled: false }
    ];

    mockGetExperiments.mockResolvedValue({
      success: true,
      data: mockData
    });

    render(<ExperimentListing http={mockHttp} history={mockHistory} />);

    await waitFor(() => {
      const tooltips = screen.getAllByTestId('eui-tooltip');
      const contents = tooltips.map(t => t.getAttribute('data-tooltip-content'));
      expect(contents).toContain('View Visualization');
      expect(contents).toContain('Delete');
      expect(contents).toContain('Schedule Experiment');
    });
  });

  describe('AI callout banner', () => {
    it('does not show AI callout when onAskAI is not provided', () => {
      mockHttp.get.mockResolvedValue({ hits: { hits: [] } });

      render(<ExperimentListing http={mockHttp} history={mockHistory} />);

      expect(screen.queryByText('Tune your relevance with AI.')).not.toBeInTheDocument();
      expect(screen.queryByText('Ask AI')).not.toBeInTheDocument();
    });

    it('shows AI callout when onAskAI is provided', () => {
      mockHttp.get.mockResolvedValue({ hits: { hits: [] } });
      const mockOnAskAI = jest.fn();

      render(<ExperimentListing http={mockHttp} history={mockHistory} onAskAI={mockOnAskAI} />);

      expect(screen.getByText('Tune your relevance with AI.')).toBeInTheDocument();
      expect(screen.getByText('Ask AI')).toBeInTheDocument();
    });

    it('calls onAskAI when Ask AI button is clicked', () => {
      mockHttp.get.mockResolvedValue({ hits: { hits: [] } });
      const mockOnAskAI = jest.fn();

      render(<ExperimentListing http={mockHttp} history={mockHistory} onAskAI={mockOnAskAI} />);
      fireEvent.click(screen.getByText('Ask AI'));

      expect(mockOnAskAI).toHaveBeenCalledTimes(1);
    });

    it('hides AI callout when dismiss button is clicked', () => {
      mockHttp.get.mockResolvedValue({ hits: { hits: [] } });
      const mockOnAskAI = jest.fn();

      render(<ExperimentListing http={mockHttp} history={mockHistory} onAskAI={mockOnAskAI} />);
      expect(screen.getByText('Tune your relevance with AI.')).toBeInTheDocument();

      fireEvent.click(screen.getByLabelText('dismissible_icon'));

      expect(screen.queryByText('Tune your relevance with AI.')).not.toBeInTheDocument();
    });
  });

  describe('after a failed load', () => {
    const renderWithFailedLoad = async () => {
      mockGetExperiments.mockRejectedValue(new Error('No Living connections'));
      const view = render(
        <ExperimentListing http={mockHttp} history={mockHistory} dataSourceId="broken-ds" />
      );
      await screen.findByText('Error');
      expect(screen.queryByText('Table List View')).not.toBeInTheDocument();

      mockGetExperiments.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'exp-1',
            name: 'My experiment',
            type: 'POINTWISE_EVALUATION',
            status: 'COMPLETED',
          },
        ],
      });
      return view;
    };

    it('loads the experiments of a newly selected data source', async () => {
      const { rerender } = await renderWithFailedLoad();

      rerender(
        <ExperimentListing http={mockHttp} history={mockHistory} dataSourceId="healthy-ds" />
      );

      expect(await screen.findByText('My experiment')).toBeInTheDocument();
      expect(screen.queryByText('Error')).not.toBeInTheDocument();
      expect(mockGetExperiments).toHaveBeenLastCalledWith('healthy-ds');
    });

    it('loads the experiments again with the Refresh button', async () => {
      await renderWithFailedLoad();

      fireEvent.click(screen.getByText('Refresh'));

      expect(await screen.findByText('My experiment')).toBeInTheDocument();
      expect(screen.queryByText('Error')).not.toBeInTheDocument();
    });
  });

  it('renders "Delete Schedule" tooltip when an experiment is scheduled', async () => {
    const mockData = [
      { id: "exp-2", type: "POINTWISE_EVALUATION", status: "COMPLETED", isScheduled: true }
    ];

    mockGetExperiments.mockResolvedValue({
      success: true,
      data: mockData
    });

    render(<ExperimentListing http={mockHttp} history={mockHistory} />);

    await waitFor(() => {
      const tooltips = screen.getAllByTestId('eui-tooltip');
      const contents = tooltips.map(t => t.getAttribute('data-tooltip-content'));
      expect(contents).toContain('Delete Schedule');
    });
  });
});
