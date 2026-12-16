/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import { EuiBreakpointSize, useIsWithinBreakpoints } from '@elastic/eui';

/**
 * The phone layout: below EUI's "m" breakpoint (768px). The SCSS side is
 * `@include ouiBreakpoint('xs', 's')`.
 *
 * A module constant, not an inline array: the hook's effect depends on the array, so a new one each
 * render would re-add its resize listener on every render.
 */
const PHONE_BREAKPOINTS: EuiBreakpointSize[] = ['xs', 's'];

/** Whether the viewport is phone width. */
export const useIsPhone = () => useIsWithinBreakpoints(PHONE_BREAKPOINTS);

/**
 * Column `mobileOptions` for EUI tables in their phone layout.
 *
 * Below EUI's "m" breakpoint (768px), tables render each row as a card with every column on its
 * own labeled line. These options apply only in that layout; desktop tables are unchanged.
 */

/** The row's name as the card's title: full width, larger, no "Name" label above it. */
export const cardTitleMobileOptions = {
  header: false,
  fullWidth: true,
  enlarge: true,
};

/** Drops the column's label in the card, for columns that explain themselves, like actions. */
export const noHeaderMobileOptions = {
  header: false,
};

/** A full-width line in the card, for long values. */
export const fullWidthMobileOptions = {
  fullWidth: true,
};

/** Leaves the column out of the card. */
export const hiddenOnMobile = {
  show: false,
};
