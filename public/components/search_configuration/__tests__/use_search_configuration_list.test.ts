/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { renderHook, act } from '@testing-library/react';
import { useSearchConfigurationList } from '../hooks/use_search_configuration_list';
import { ServiceEndpoints, extractUserMessageFromError } from '../../../../common';

// Mock extractUserMessageFromError
jest.mock('../../../../common', () => ({
  ...jest.requireActual('../../../../common'),
  extractUserMessageFromError: jest.fn(),
}));

const mockExtractUserMessageFromError = extractUserMessageFromError as jest.MockedFunction<
  typeof extractUserMessageFromError
>;

const mockHttp = {
  get: jest.fn(),
  delete: jest.fn(),
};

describe('useSearchConfigurationList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockExtractUserMessageFromError.mockReturnValue(null);
  });

  it('should use extracted error message when available', async () => {
    const customError = new Error('Custom error');
    mockHttp.get.mockRejectedValue(customError);
    mockExtractUserMessageFromError.mockReturnValue('Extracted error message');

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any));

    await act(async () => {
      await result.current.findSearchConfigurations();
    });

    expect(result.current.error).toBe('Extracted error message');
    expect(mockExtractUserMessageFromError).toHaveBeenCalledWith(customError);
  });

  it('should fetch search configurations successfully', async () => {
    const mockResponse = {
      hits: {
        hits: [
          {
            _source: {
              id: '1',
              name: 'Test Config',
              index: 'test-index',
              query: '{"query": {"match_all": {}}}',
              timestamp: '2023-01-01T00:00:00Z',
            },
          },
        ],
      },
    };

    mockHttp.get.mockResolvedValue(mockResponse);

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any));

    await act(async () => {
      const response = await result.current.findSearchConfigurations();
      expect(response.total).toBe(1);
      expect(response.hits[0].search_configuration_name).toBe('Test Config');
    });

    expect(mockHttp.get).toHaveBeenCalledWith(ServiceEndpoints.SearchConfigurations, {});
  });

  it('should delete search configuration successfully', async () => {
    mockHttp.delete.mockResolvedValue({});

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any));

    await act(async () => {
      const success = await result.current.deleteSearchConfiguration('1');
      expect(success).toBe(true);
    });

    expect(mockHttp.delete).toHaveBeenCalledWith(`${ServiceEndpoints.SearchConfigurations}/1`, {});
  });

  it('should handle delete error', async () => {
    mockHttp.delete.mockRejectedValue(new Error('Delete failed'));

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any));

    await act(async () => {
      const success = await result.current.deleteSearchConfiguration('1');
      expect(success).toBe(false);
    });

    expect(result.current.error).toBe('Failed to delete search configuration');
  });

  it('should handle fetch error', async () => {
    mockHttp.get.mockRejectedValue(new Error('Fetch failed'));

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any));

    await act(async () => {
      const response = await result.current.findSearchConfigurations();
      expect(response.total).toBe(0);
      expect(response.hits).toEqual([]);
    });

    expect(result.current.error).toContain('Failed to load search configurations');
  });

  it('should map description from response', async () => {
    const mockResponse = {
      hits: {
        hits: [
          {
            _source: {
              id: '1',
              name: 'Test Config',
              description: 'Baseline algorithm',
              index: 'test-index',
              query: '{}',
              timestamp: '2023-01-01T00:00:00Z',
            },
          },
        ],
      },
    };

    mockHttp.get.mockResolvedValue(mockResponse);

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any));

    await act(async () => {
      const response = await result.current.findSearchConfigurations();
      expect(response.hits[0].description).toBe('Baseline algorithm');
    });
  });

  it('should filter search configurations by description', async () => {
    const mockResponse = {
      hits: {
        hits: [
          {
            _source: {
              id: '1',
              name: 'Config One',
              description: 'Baseline algorithm',
              index: 'index-one',
              query: '{}',
              timestamp: '2023-01-01T00:00:00Z',
            },
          },
          {
            _source: {
              id: '2',
              name: 'Config Two',
              description: 'Experimental variant',
              index: 'index-two',
              query: '{}',
              timestamp: '2023-01-01T00:00:00Z',
            },
          },
        ],
      },
    };

    mockHttp.get.mockResolvedValue(mockResponse);

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any));

    await act(async () => {
      const response = await result.current.findSearchConfigurations('baseline');
      expect(response.total).toBe(1);
      expect(response.hits[0].search_configuration_name).toBe('Config One');
    });
  });

  it('should filter search configurations by search term', async () => {
    const mockResponse = {
      hits: {
        hits: [
          {
            _source: {
              id: '1',
              name: 'Test Config',
              index: 'test-index',
              query: '{}',
              timestamp: '2023-01-01T00:00:00Z',
            },
          },
          {
            _source: {
              id: '2',
              name: 'Another Config',
              index: 'another-index',
              query: '{}',
              timestamp: '2023-01-01T00:00:00Z',
            },
          },
        ],
      },
    };

    mockHttp.get.mockResolvedValue(mockResponse);

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any));

    await act(async () => {
      const response = await result.current.findSearchConfigurations('test');
      expect(response.total).toBe(1);
      expect(response.hits[0].search_configuration_name).toBe('Test Config');
    });
  });

  it('should filter search configurations by GUID', async () => {
    const mockResponse = {
      hits: {
        hits: [
          {
            _source: {
              id: 'abc-123-guid',
              name: 'Config One',
              index: 'index-one',
              query: '{}',
              timestamp: '2023-01-01T00:00:00Z',
            },
          },
          {
            _source: {
              id: 'def-456-guid',
              name: 'Another Config',
              index: 'index-two',
              query: '{}',
              timestamp: '2023-01-01T00:00:00Z',
            },
          },
        ],
      },
    };

    mockHttp.get.mockResolvedValue(mockResponse);

    const { result } = renderHook(() =>
      useSearchConfigurationList(mockHttp as any)
    );

    await act(async () => {
      const response = await result.current.findSearchConfigurations('abc-123');
      expect(response.total).toBe(1);
      expect(response.hits[0].id).toBe('abc-123-guid');
      expect(response.hits[0].search_configuration_name).toBe('Config One');
    });
  });


  it('should handle empty response', async () => {
    mockHttp.get.mockResolvedValue(null);

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any));

    await act(async () => {
      const response = await result.current.findSearchConfigurations();
      expect(response.total).toBe(0);
      expect(response.hits).toEqual([]);
    });
  });

  it('should pass dataSourceId when fetching search configurations', async () => {
    mockHttp.get.mockResolvedValue({ hits: { hits: [] } });

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any, 'my-ds'));

    await act(async () => {
      await result.current.findSearchConfigurations();
    });

    expect(mockHttp.get).toHaveBeenCalledWith(ServiceEndpoints.SearchConfigurations, {
      query: { dataSourceId: 'my-ds' },
    });
  });

  it('should pass dataSourceId when deleting a search configuration', async () => {
    mockHttp.delete.mockResolvedValue({});

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any, 'my-ds'));

    await act(async () => {
      await result.current.deleteSearchConfiguration('abc');
    });

    expect(mockHttp.delete).toHaveBeenCalledWith(
      `${ServiceEndpoints.SearchConfigurations}/abc`,
      { query: { dataSourceId: 'my-ds' } }
    );
  });

  it('should clear the error when the data source changes', async () => {
    mockHttp.get.mockRejectedValue(new Error('No Living connections'));

    const { result, rerender } = renderHook(
      ({ dataSourceId }) => useSearchConfigurationList(mockHttp as any, dataSourceId),
      { initialProps: { dataSourceId: 'broken-ds' } }
    );

    await act(async () => {
      await result.current.findSearchConfigurations();
    });
    expect(result.current.error).not.toBeNull();

    rerender({ dataSourceId: 'healthy-ds' });

    expect(result.current.error).toBeNull();
  });

  it('should omit dataSourceId query param when not provided', async () => {
    mockHttp.get.mockResolvedValue({ hits: { hits: [] } });

    const { result } = renderHook(() => useSearchConfigurationList(mockHttp as any));

    await act(async () => {
      await result.current.findSearchConfigurations();
    });

    expect(mockHttp.get).toHaveBeenCalledWith(ServiceEndpoints.SearchConfigurations, {});
  });
});
