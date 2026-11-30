import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mediaUrl } from '../../src/utils/mediaUrl.ts';

describe('Home Image Gallery Helpers & Logic', () => {
  it('correctly extracts media URL from gallery item', () => {
    const item = {
      id: 'gallery-1',
      title: 'Annual Sports Day',
      description: 'Track and field events.',
      display_order: 0,
      is_active: true,
      media_id: 'media-1',
      media: {
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
      },
    };

    const url = mediaUrl(item.media);
    assert.equal(url, 'https://res.cloudinary.com/demo/image/upload/sample.jpg');
  });

  it('filters active gallery items and respects display order', () => {
    const items = [
      { id: 'item-2', title: 'Second', display_order: 1, is_active: true },
      { id: 'item-3', title: 'Hidden', display_order: 0, is_active: false },
      { id: 'item-1', title: 'First', display_order: 0, is_active: true },
    ];

    const activeSorted = items
      .filter((i) => i.is_active)
      .sort((a, b) => a.display_order - b.display_order);

    assert.equal(activeSorted.length, 2);
    assert.equal(activeSorted[0].id, 'item-1');
    assert.equal(activeSorted[1].id, 'item-2');
  });
});
