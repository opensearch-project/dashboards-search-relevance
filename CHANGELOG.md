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

### Bug Fixes
* Surface the detailed error message on the Hybrid Optimizer experiment view, and show an informative empty state instead of a blank results table when an experiment completes with no evaluation results ([#550](https://github.com/opensearch-project/dashboards-search-relevance/issues/550))
* Guard visual comparison image rendering against non-string field values to prevent a crash when an image field contains numbers, arrays, booleans, or objects ([#945](https://github.com/opensearch-project/dashboards-search-relevance/issues/945))
* Show queries with zero search results as Zero results instead of Failed, by matching experiment variants to queries by ID rather than position and reading `totalHits` from evaluation results ([#1013](https://github.com/opensearch-project/dashboards-search-relevance/pull/1013))

### Infrastructure
* Disable Codecov `changes` status check so indirect coverage diffs do not fail PRs
- Add SPDX license header checker and missing headers ([#941](https://github.com/opensearch-project/dashboards-search-relevance/pull/941))

### Documentation

### Maintenance

### Refactoring
