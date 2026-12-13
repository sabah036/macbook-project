import { describe, expect, it } from 'vitest';
import { speakable, takeSentences } from './use-voice';

describe('takeSentences (speaking a streamed reply)', () => {
  it('returns only finished sentences while text is still streaming', () => {
    const r = takeSentences('MB-2612-014 is for sale. It costs 1 lakh 20 thou', 0);
    expect(r.sentences).toEqual(['MB-2612-014 is for sale.']);
    expect(r.next).toBe('MB-2612-014 is for sale.'.length);
  });

  it('continues from the offset and flushes the rest when the reply is final', () => {
    const text = 'MB-2612-014 is for sale. It costs 1 lakh 20 thousand taka';
    const first = takeSentences(text, 0);
    const rest = takeSentences(text, first.next, true);
    expect(rest.sentences).toEqual(['It costs 1 lakh 20 thousand taka']);
    expect(rest.next).toBe(text.length);
  });

  it('does not split inside numbers like 1.2', () => {
    const r = takeSentences('Budget is 1.2 lakh. Offer the M4 Air.', 0, true);
    expect(r.sentences).toEqual(['Budget is 1.2 lakh.', 'Offer the M4 Air.']);
  });

  it('treats line breaks as sentence ends and skips empty pieces', () => {
    const r = takeSentences('- MB-2612-014\n\n- MB-2612-020\n', 0);
    expect(r.sentences).toEqual(['- MB-2612-014', '- MB-2612-020']);
  });

  it('speaks a long clause at its first comma instead of waiting for the full sentence', () => {
    const text = 'There are 225 MacBooks for sale, with a total value of about 3 crore 13 lakh taka.';
    const r = takeSentences(text, 0);
    expect(r.sentences).toEqual(['There are 225 MacBooks for sale,']);
    expect(r.next).toBe('There are 225 MacBooks for sale,'.length);
  });

  it('does not split a short introductory clause', () => {
    const r = takeSentences('Hi there, I can check that for you now.', 0, true);
    expect(r.sentences).toEqual(['Hi there, I can check that for you now.']);
  });
});

describe('speakable', () => {
  it('drops markdown and reads taka amounts', () => {
    expect(speakable('**MB-2612-014**: ৳1,20,000 [open](/units/1)')).toBe('MB-2612-014: 1,20,000 taka open');
  });
});
