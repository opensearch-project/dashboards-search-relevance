/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useCallback, useEffect } from 'react';
import { CoreStart } from '../../../../../../src/core/public';
import { extractUserMessageFromError, ServiceEndpoints } from '../../../../common';

export interface SearchConfigurationItem {
  id: string;
  search_configuration_name: string;
  description?: string;
  index: string;
  query: string;
  timestamp: string;
}

export const useSearchConfigurationList = (http: CoreStart['http'], dataSourceId?: string | null) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The listing hides the table while there is an error, so a new data source must clear it
  useEffect(() => {
    setError(null);
  }, [dataSourceId]);

  const queryParams = dataSourceId ? { query: { dataSourceId } } : {};

  const mapSearchConfigurationFields = (obj: any): SearchConfigurationItem => {
    return {
      id: obj._source.id,
      search_configuration_name: obj._source.name,
      description: obj._source.description,
      index: obj._source.index,
      query: obj._source.query,
      timestamp: obj._source.timestamp,
    };
  };

  const findSearchConfigurations = useCallback(
    async (search?: string) => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await http.get(ServiceEndpoints.SearchConfigurations, queryParams);
        const list: SearchConfigurationItem[] = response ? response.hits.hits.map(mapSearchConfigurationFields) : [];
        const filteredList = search
          ? list.filter((item) => {
              const term = search.toLowerCase();
              return (
                item.search_configuration_name.toLowerCase().includes(term) ||
                item.id?.toLowerCase().includes(term) ||
                item.description?.toLowerCase().includes(term)
              );
            })
          : list;
        return {
          total: filteredList.length,
          hits: filteredList,
        };
      } catch (err) {
        console.error('Failed to load search configurations', err);
        const errorMessage = extractUserMessageFromError(err);
        setError(errorMessage || 'Failed to load search configurations due to an unknown error.');
        return {
          total: 0,
          hits: [],
        };
      } finally {
        setIsLoading(false);
      }
    },
    [http, dataSourceId]
  );

  const deleteSearchConfiguration = useCallback(
    async (id: string) => {
      setIsLoading(true);
      try {
        await http.delete(`${ServiceEndpoints.SearchConfigurations}/${id}`, queryParams);
        setError(null);
        return true;
      } catch (err) {
        console.error('Failed to delete search config', err);
        setError(extractUserMessageFromError(err) || 'Failed to delete search configuration');
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [http, dataSourceId]
  );

  return {
    isLoading,
    error,
    findSearchConfigurations,
    deleteSearchConfiguration,
  };
};
