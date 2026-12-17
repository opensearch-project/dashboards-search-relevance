/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { DocumentScoresModal } from '../metrics/document_score_table';

describe('DocumentScoresModal', () => {
  const onClose = jest.fn();
  const documentScores = [
    { docId: 'B07D7TBSGH', rating: '3' },
    { docId: 'B08HPMD2C8', rating: 'N/A' },
  ];

  afterEach(() => {
    onClose.mockClear();
  });

  it('renders the query in the title and a row per document', () => {
    render(
      <DocumentScoresModal queryText="led tv" documentScores={documentScores} onClose={onClose} />
    );

    expect(screen.getByText('Document Scores for "led tv"')).toBeInTheDocument();
    expect(screen.getByText('B07D7TBSGH')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('B08HPMD2C8')).toBeInTheDocument();
    expect(screen.getByText('N/A')).toBeInTheDocument();
  });

  it('calls onClose when the Close button is clicked', () => {
    render(
      <DocumentScoresModal queryText="led tv" documentScores={documentScores} onClose={onClose} />
    );

    fireEvent.click(screen.getByText('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('downloads the scores as CSV', () => {
    const createObjectURL = jest.fn(() => 'blob:scores');
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, writable: true });
    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(
      <DocumentScoresModal queryText="led tv" documentScores={documentScores} onClose={onClose} />
    );

    fireEvent.click(screen.getByText('Download CSV'));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    clickSpy.mockRestore();
  });
});
