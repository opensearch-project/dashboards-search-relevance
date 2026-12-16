/*
 * Copyright OpenSearch Contributors
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  EuiButton,
  EuiModal,
  EuiModalBody,
  EuiModalFooter,
  EuiModalHeader,
  EuiModalHeaderTitle,
} from '@elastic/eui';
import { useIsPhone } from '../../../common/mobile_table';
import { HighlightText } from './highlight_text';
import { isImageUrlFieldValue } from './image_utils';

interface Position {
  top: number;
  left: number;
}

interface ItemDetailHoverPaneProps {
  item: any;
  mousePosition: { x: number; y: number } | null;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  imageFieldName: string | null;
  highlightPreTags?: string[];
  highlightPostTags?: string[];
  allowModal?: boolean;
}

const EXCLUDED_FIELDS = [
  '_id',
  '_score',
  'rank',
  'rank1',
  'rank2',
  'score1',
  'score2',
  'change',
  'status',
];
export const ItemDetailHoverPane: React.FC<ItemDetailHoverPaneProps> = ({
  item,
  mousePosition,
  onMouseEnter,
  onMouseLeave,
  imageFieldName,
  highlightPreTags,
  highlightPostTags,
  allowModal = true,
}) => {
  const [tooltipPosition, setTooltipPosition] = useState<Position>({ top: 0, left: 0 });
  // A 500px pane placed beside the pointer runs off a phone screen, so phones get a full-screen
  // modal instead.
  const isPhone = useIsPhone();
  const useModal = isPhone && allowModal;
  const useInlinePanel = isPhone && !allowModal;

  // Calculate tooltip position based on mouse position and viewport
  useEffect(() => {
    if (!mousePosition || useModal || useInlinePanel) return;

    // Get viewport dimensions
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    // Calculate tooltip width (approximately 30% of viewport)
    const tooltipWidth = viewportWidth * 0.3;
    // Calculate position with 1/6th viewport width spacing
    const spacing = viewportWidth / 6;

    // Get mouse position
    const mouseX = mousePosition.x;
    const mouseY = mousePosition.y;

    // Determine which side has more space
    const spaceOnRight = viewportWidth - mouseX;
    const spaceOnLeft = mouseX;

    const left =
      spaceOnRight > spaceOnLeft
        ? Math.min(mousePosition.x + spacing, viewportWidth - tooltipWidth - 20)
        : Math.max(20, mousePosition.x - spacing - tooltipWidth);

    const top = Math.max(
      20,
      Math.min(
        mousePosition.y - 200,
        viewportHeight - 420 // 400 + 20 padding
      )
    );

    // Update tooltip position
    setTooltipPosition({ left, top });
  }, [mousePosition, useModal, useInlinePanel]);

  if (!item) return null;

  const details = (
    <>
      {imageFieldName && isImageUrlFieldValue(item[imageFieldName]) ? (
        <>
          <div className="flex items-center mb-2">
            <div className="w-16 h-16 flex-shrink-0 mr-3">
              <img
                width="16"
                height="16"
                src={item[imageFieldName]}
                className="w-16 h-16 object-cover rounded"
              />
            </div>
          </div>
          <div className="border-t border-b py-2 mb-2" />
        </>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <div className="mb-1 text-sm">
          <span className="font-semibold">ID:</span> <span className="font-mono">{item._id}</span>
        </div>
      </div>

      {/* Display all fields from the item */}
      {Object.entries(item)
        .filter(([key]) => !EXCLUDED_FIELDS.includes(key))
        .filter(([key, value]) => typeof value === 'string')
        .map(([key, value]) => {
          const highlightedText = item.highlight && item.highlight[key] ? item.highlight[key][0] : String(value);
          return (
            <div key={key} className="mb-1 text-sm">
              <span className="font-semibold">{key.charAt(0).toUpperCase() + key.slice(1)}:</span>
              {typeof value === 'string' && value.length > 100 ? (
                <p className="text-xs mt-1">
                  <HighlightText text={highlightedText} preTags={highlightPreTags} postTags={highlightPostTags} />
                </p>
              ) : (
                <span> <HighlightText text={highlightedText} preTags={highlightPreTags} postTags={highlightPostTags} /></span>
              )}
            </div>
          );
        })}
    </>
  );

  if (useModal) {
    return (
      <EuiModal onClose={onMouseLeave} data-test-subj="itemDetailsModalMobile">
        <EuiModalHeader>
          <EuiModalHeaderTitle>Item Details</EuiModalHeaderTitle>
        </EuiModalHeader>
        <EuiModalBody>{details}</EuiModalBody>
        <EuiModalFooter>
          <EuiButton fill onClick={onMouseLeave}>
            Close
          </EuiButton>
        </EuiModalFooter>
      </EuiModal>
    );
  }

  return (
    <div
      className={
        useInlinePanel
          ? 'bg-white shadow-lg rounded-lg p-4 z-20 border comparison-tooltip mt-4'
          : 'fixed bg-white shadow-lg rounded-lg p-6 z-20 border comparison-tooltip'
      }
      style={
        useInlinePanel
          ? { width: '100%', maxHeight: '50vh', overflow: 'auto' }
          : {
              left: `${tooltipPosition.left}px`,
              top: `${tooltipPosition.top}px`,
              width: '500px',
              maxHeight: '600px',
              overflow: 'auto',
            }
      }
      data-test-subj={useInlinePanel ? 'itemDetailsPanelEmbedded' : undefined}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="flex justify-between items-start mb-2">
        <h3 className="text-lg font-semibold">Item Details</h3>
        <button onClick={onMouseLeave} className="text-gray-500 hover:text-gray-700">
          ✕
        </button>
      </div>

      {details}
    </div>
  );
};

export default ItemDetailHoverPane;
