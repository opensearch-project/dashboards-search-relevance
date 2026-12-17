/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useMemo } from 'react';
import { EuiBreakpointSize, EuiCallOut, useIsWithinBreakpoints } from '@elastic/eui';
import { useOpenSearchDashboards } from '../../../../../../src/plugins/opensearch_dashboards_react/public';
import { AppPluginStartDependencies } from '../../../types';
import './vega_chart.scss';

// Phone width: below EUI's "m" breakpoint (768px). A module constant rather than an inline
// array, which would make the hook re-add its resize listener on every render.
const COMPACT_BREAKPOINTS: EuiBreakpointSize[] = ['xs', 's'];

/** Whether charts should use their narrow, phone-width layout. */
export const useCompactChart = () => useIsWithinBreakpoints(COMPACT_BREAKPOINTS);

interface VegaChartProps {
  /** A Vega-Lite specification. */
  spec: object;
  height: number;
  ariaLabel: string;
  errorTitle: string;
}

/** Renders a Vega-Lite spec through the expressions plugin's vega renderer. */
export const VegaChart: React.FC<VegaChartProps> = ({ spec, height, ariaLabel, errorTitle }) => {
  const {
    services: {
      expressions: { ReactExpressionRenderer },
    },
  } = useOpenSearchDashboards<Pick<AppPluginStartDependencies, 'expressions'>>();

  // The vega expression's spec argument is a string containing the JSON specification.
  const expression = useMemo(() => `vega spec=${JSON.stringify(JSON.stringify(spec))}`, [spec]);
  const renderError = useCallback(
    (message?: string | null) => (
      <EuiCallOut title={errorTitle} color="danger" iconType="alert">
        <p>{message || 'The chart could not be rendered.'}</p>
      </EuiCallOut>
    ),
    [errorTitle]
  );

  return (
    <div className="srwVegaChart" role="region" aria-label={ariaLabel} style={{ height }}>
      <ReactExpressionRenderer expression={expression} renderError={renderError} />
    </div>
  );
};
