import { matchParts } from './match-parts.pipe';

describe('matchParts', () => {
  it('should mark every case-insensitive occurrence and keep the original spelling', () => {
    expect(matchParts('KROGER FUEL kroger', ' Kroger ')).toEqual([
      { text: 'KROGER', match: true },
      { text: ' FUEL ', match: false },
      { text: 'kroger', match: true },
    ]);
  });

  it('should return the text unmarked when the term is blank or absent', () => {
    expect(matchParts('COSTCO #12', '  ')).toEqual([{ text: 'COSTCO #12', match: false }]);
    expect(matchParts('COSTCO #12', 'kroger')).toEqual([{ text: 'COSTCO #12', match: false }]);
  });

  it('should keep text around a match in the middle', () => {
    expect(matchParts('SQ *BLUE BOTTLE 0042', 'blue')).toEqual([
      { text: 'SQ *', match: false },
      { text: 'BLUE', match: true },
      { text: ' BOTTLE 0042', match: false },
    ]);
  });
});
