// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { defaultSection, type BookSpec, type WordSearchSectionSpec } from '@lib/book/spec';
import { SectionCard } from './SectionCard';
import { state } from './state';

describe('hidden messages in a section', () => {
  it('are stored one per line and leave the section when emptied', () => {
    state.spec.value = { ...state.spec.value, sections: [defaultSection('wordsearch', 's1')] } as BookSpec;
    const view = render(<SectionCard section={state.spec.value.sections[0]!} index={0} count={1} limits={undefined} />);
    const box = view.getByLabelText('Hidden messages (optional)') as HTMLTextAreaElement;
    fireEvent.input(box, { target: { value: 'Well done\n\nKeep going\n' } });
    expect((state.spec.value.sections[0] as WordSearchSectionSpec).messages).toEqual(['Well done', 'Keep going']);
    fireEvent.input(box, { target: { value: '  ' } });
    expect('messages' in state.spec.value.sections[0]!).toBe(false);
  });
});
