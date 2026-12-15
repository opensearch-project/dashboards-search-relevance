/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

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
