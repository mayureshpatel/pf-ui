import { Tag } from '@models/tag.model';
import {
  filterTags,
  normalizeHex,
  readableTextColor,
  sectionFromParam,
  sortTags,
  tagTransactionsQuery,
} from './settings-helpers';

const tag = (id: number, name: string): Tag => ({ id, userId: 1, name, color: null });

describe('settings helpers', () => {
  describe('sectionFromParam', () => {
    it('should accept each section and fall back to rules for anything else', () => {
      expect(sectionFromParam('appearance')).toBe('appearance');
      expect(sectionFromParam('rules')).toBe('rules');
      expect(sectionFromParam('tags')).toBe('tags');
      expect(sectionFromParam('merchant-rules')).toBe('rules');
      expect(sectionFromParam(undefined)).toBe('rules');
      expect(sectionFromParam('')).toBe('rules');
      expect(sectionFromParam('nope')).toBe('rules');
      expect(sectionFromParam(['tags'])).toBe('tags');
      expect(sectionFromParam(['x'])).toBe('rules');
    });
  });

  describe('tags', () => {
    it('should sort by name case-insensitively, then id', () => {
      expect(
        sortTags([tag(2, 'Banana'), tag(3, 'apple'), tag(1, 'apple')]).map((t) => t.id),
      ).toEqual([1, 3, 2]);
    });

    it('should filter by name', () => {
      expect(filterTags([tag(1, 'Trip'), tag(2, 'Tax')], 'tr').map((t) => t.id)).toEqual([1]);
      expect(filterTags([tag(1, 'Trip')], '')).toHaveLength(1);
    });

    it('should link to the tag on the transactions page for all time', () => {
      expect(tagTransactionsQuery(tag(7, 'Trip'))).toEqual({ tagId: '7', period: 'all' });
    });
  });

  describe('readableTextColor', () => {
    it('should pick the text colour with the better contrast on a tag colour', () => {
      expect(readableTextColor('#3b82f6')).toBe('#1c1917');
      expect(readableTextColor('#10B981')).toBe('#1c1917');
      expect(readableTextColor('#EAB308')).toBe('#1c1917');
      expect(readableTextColor('#1e293b')).toBe('#ffffff');
      expect(readableTextColor('#7c3aed')).toBe('#ffffff');
    });

    it('should accept a colour without the # and fall back to white on anything unreadable', () => {
      expect(readableTextColor('1e293b')).toBe('#ffffff');
      expect(readableTextColor(null)).toBe('#ffffff');
      expect(readableTextColor('nope')).toBe('#ffffff');
    });
  });

  describe('normalizeHex', () => {
    it('should give a bare 6-digit hex, expanding 3-digit colours and dropping anything else', () => {
      expect(normalizeHex('#3B82F6')).toBe('3B82F6');
      expect(normalizeHex('3b82f6')).toBe('3b82f6');
      expect(normalizeHex('#abc')).toBe('aabbcc');
      expect(normalizeHex(null)).toBe('');
      expect(normalizeHex('')).toBe('');
      expect(normalizeHex('red')).toBe('');
    });
  });
});
