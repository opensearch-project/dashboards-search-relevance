# CHANGELOG

Inspired from [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)

## [Unreleased]

### Breaking Changes

### Features
* Improve experiment detail UI for schedule information. ([#809](https://github.com/opensearch-project/dashboards-search-relevance/pull/809))

### Enhancements
* Move Workbench section navigation above the page content to provide more space for experiments and results. ([#977](https://github.com/opensearch-project/dashboards-search-relevance/pull/977))
* Navigate to the new experiment's view page on creation instead of the listing page, with a live-polling progress panel shown while it processes ([#985](https://github.com/opensearch-project/dashboards-search-relevance/pull/985))
* Add Metrics Distribution and Query Time charts to the evaluation experiment view, showing how each metric's per-query scores are spread (starting with NDCG, with each query as a dot you can hover) and how long each query took in the order they ran, rendered with Vega-Lite; list NDCG first in the Metrics Summary ([#1011](https://github.com/opensearch-project/dashboards-search-relevance/pull/1011))
* Show per-query document scores on the evaluation experiment view in a modal, and give the queries table the full page width ([#1007](https://github.com/opensearch-project/dashboards-search-relevance/pull/1007))
* Make the Search Relevance pages usable on phones: compact list cards, wider tables, a "Page 3 of 15" pager, smaller page titles, the current section tab kept in view, document scores in a full-screen modal on the evaluation experiment view, the pairwise comparison view laid out the same way, and a Query Analysis comparison that fits a phone ([#1010](https://github.com/opensearch-project/dashboards-search-relevance/pull/1010))

### Bug Fixes
* Surface the detailed error message on the Hybrid Optimizer experiment view, and show an informative empty state instead of a blank results table when an experiment completes with no evaluation results ([#550](https://github.com/opensearch-project/dashboards-search-relevance/issues/550))
* Guard visual comparison image rendering against non-string field values to prevent a crash when an image field contains numbers, arrays, booleans, or objects ([#945](https://github.com/opensearch-project/dashboards-search-relevance/issues/945))
* Keep the Query Analysis connection lines on their result rows; rows were 4px shorter than the line spacing, so each line drifted further off its row ([#1010](https://github.com/opensearch-project/dashboards-search-relevance/pull/1010))
* Load the experiment, query set, search configuration and judgment lists again when the data source changes after a failed load, and make the Refresh button of the experiment list work after an error ([#922](https://github.com/opensearch-project/dashboards-search-relevance/issues/922))

### Infrastructure
* Disable Codecov `changes` status check so indirect coverage diffs do not fail PRs
- Add SPDX license header checker and missing headers ([#941](https://github.com/opensearch-project/dashboards-search-relevance/pull/941))
* Run the FTR E2E Cypress specs in Electron instead of the runner's Chromium, which crashes Cypress 13 on Chrome 158+ when switching specs ("* is not a valid URL", cypress-io/cypress#35195) ([#1016](https://github.com/opensearch-project/dashboards-search-relevance/pull/1016))

### Documentation

### Maintenance

### Refactoring
