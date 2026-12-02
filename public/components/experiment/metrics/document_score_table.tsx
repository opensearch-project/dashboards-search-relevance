/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  EuiBasicTable,
  EuiButton,
  EuiButtonEmpty,
  EuiModal,
  EuiModalBody,
  EuiModalFooter,
  EuiModalHeader,
  EuiModalHeaderTitle,
} from '@elastic/eui';
import React from 'react';
import { escapeCsvCell } from '../../common_utils/utils';

export const DocumentScoresModal: React.FC<{
  queryText: string;
  documentScores: Array<{ docId: string; rating: string }>;
  onClose: () => void;
}> = ({ queryText, documentScores, onClose }) => {
  const downloadCsv = () => {
    // Create CSV content
    const headers = ['Document ID', 'Rating'];
    const csvContent = [
      headers.join(','),
      // docId and rating come from stored judgments; escape them so a value cannot inject a
      // spreadsheet formula or break the row structure.
      ...documentScores.map((item) => [item.docId, item.rating].map(escapeCsvCell).join(',')),
    ].join('\n');

    // Create and trigger download
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `document_scores_${queryText}_${new Date().toISOString()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <EuiModal onClose={onClose} maxWidth={700}>
      <EuiModalHeader>
        <EuiModalHeaderTitle>
          <h2>Document Scores for "{queryText}"</h2>
        </EuiModalHeaderTitle>
      </EuiModalHeader>
      <EuiModalBody>
        <EuiBasicTable
          items={documentScores}
          columns={[
            {
              field: 'docId',
              name: 'Document ID',
              sortable: true,
            },
            {
              field: 'rating',
              name: 'Rating',
              sortable: true,
            },
          ]}
        />
      </EuiModalBody>
      <EuiModalFooter>
        <EuiButtonEmpty onClick={downloadCsv} iconType="download">
          Download CSV
        </EuiButtonEmpty>
        <EuiButton onClick={onClose} fill>
          Close
        </EuiButton>
      </EuiModalFooter>
    </EuiModal>
  );
};
