// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from './Button';
import { Checkbox } from './Checkbox';
import { CopyButton } from './CopyButton';
import { Field } from './Field';
import { NumberInput } from './NumberInput';
import { ProgressBar } from './ProgressBar';
import { RadioGroup } from './RadioGroup';
import { SegmentedControl } from './SegmentedControl';
import { Select } from './Select';
import { Switch } from './Switch';
import { countText } from './Textarea';
import { TextInput } from './TextInput';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const describedText = (element: HTMLElement) =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent);

describe('Field', () => {
  it('labels the control and describes it with the hint, then the error', () => {
    render(
      <Field id="title" label="Puzzle title" hint="Printed above the grid." error="Enter a title.">
        <TextInput />
      </Field>,
    );
    const input = screen.getByLabelText('Puzzle title');
    expect(input.id).toBe('title');
    expect(input.getAttribute('aria-describedby')).toBe('title-hint title-error');
    expect(describedText(input)).toEqual(['Printed above the grid.', 'Error: Enter a title.']);
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('leaves aria-invalid off and describes only the hint when there is no error', () => {
    render(
      <Field id="title" label="Puzzle title" hint="Printed above the grid." required>
        <TextInput />
      </Field>,
    );
    // The visible "Required" note is aria-hidden, so it stays out of the name.
    const input = screen.getByRole('textbox', { name: 'Puzzle title' }) as HTMLInputElement;
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.getAttribute('aria-describedby')).toBe('title-hint');
    expect(input.required).toBe(true);
  });

  it('adds a control’s own description (the unit) after the field’s', () => {
    render(
      <Field id="margin" label="Outside margin" hint="At least 0.25 in.">
        <NumberInput unit="in" unitLabel="inches" />
      </Field>,
    );
    const input = screen.getByLabelText('Outside margin');
    expect(input.getAttribute('aria-describedby')).toBe('margin-hint margin-unit');
    expect(describedText(input)[1]).toBe('ininches');
    expect(input.getAttribute('inputmode')).toBe('numeric');
  });
});

const difficulty = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

describe.each([
  ['SegmentedControl', SegmentedControl],
  ['RadioGroup', RadioGroup],
] as const)('%s', (_, Control) => {
  it('is a fieldset of native radios named by its legend', () => {
    const onChange = vi.fn();
    render(
      <Control name="difficulty" legend="Difficulty" options={difficulty} defaultValue="medium" onChange={onChange} />,
    );
    const group = screen.getByRole('group', { name: 'Difficulty' });
    expect(group.tagName).toBe('FIELDSET');
    expect(group.querySelector('legend')?.textContent).toBe('Difficulty');

    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(radios.map((radio) => radio.type)).toEqual(['radio', 'radio', 'radio']);
    expect(new Set(radios.map((radio) => radio.name))).toEqual(new Set(['difficulty']));
    expect(radios.every((radio) => group.contains(radio))).toBe(true);
    expect(screen.getByRole('radio', { name: 'Medium' })).toHaveProperty('checked', true);

    fireEvent.click(screen.getByLabelText('Hard'));
    expect(screen.getByRole('radio', { name: 'Hard' })).toHaveProperty('checked', true);
    expect(screen.getByRole('radio', { name: 'Medium' })).toHaveProperty('checked', false);
    expect(onChange).toHaveBeenCalledWith('hard');
  });

  it('describes the group with its error', () => {
    render(<Control name="paper" legend="Paper" options={difficulty} error="Choose one." />);
    const group = screen.getByRole('group', { name: 'Paper' });
    expect(describedText(group)).toEqual(['Error: Choose one.']);
    expect(screen.getAllByRole('radio').every((radio) => radio.getAttribute('aria-invalid') === 'true')).toBe(true);
  });
});

describe('Switch', () => {
  it('is a native checkbox with role switch and follows its checked state', () => {
    render(<Switch id="answers" label="Show answers" />);
    const toggle = screen.getByRole('switch', { name: 'Show answers' }) as HTMLInputElement;
    expect(toggle.tagName).toBe('INPUT');
    expect(toggle.type).toBe('checkbox');
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(true);
  });

  it('renders checked when told to', () => {
    render(<Switch id="bleed" label="Bleed" checked />);
    expect(screen.getByRole('switch', { name: 'Bleed' })).toHaveProperty('checked', true);
  });
});

describe('ProgressBar', () => {
  it('exposes the count as aria values and visible text', () => {
    render(<ProgressBar id="job" label="Generating puzzles" progress={{ done: 37, total: 120 }} unit="puzzles" />);
    const bar = screen.getByRole('progressbar', { name: 'Generating puzzles' });
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('120');
    expect(bar.getAttribute('aria-valuenow')).toBe('37');
    expect(bar.getAttribute('aria-valuetext')).toBe('37 of 120 puzzles');
    // Shown next to the label (hidden from AT, which reads aria-valuetext) and in the status region.
    const shown = screen.getAllByText('37 of 120 puzzles');
    expect(shown.some((el) => el.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(shown.some((el) => el.getAttribute('role') === 'status')).toBe(true);
  });

  it('fills to the count through CSSOM, not a style prop (check:seo refuses style="…" in server HTML)', () => {
    const { container } = render(<ProgressBar id="job" label="Generating puzzles" progress={{ done: 30, total: 120 }} />);
    expect(container.querySelector<HTMLElement>('[role="progressbar"] > div')!.style.scale).toBe('0.25 1');
  });

  it('is indeterminate without a count', () => {
    render(<ProgressBar id="job" label="Building the PDF" progress={null} pendingText="Preparing pages…" />);
    const bar = screen.getByRole('progressbar', { name: 'Building the PDF' });
    expect(bar.hasAttribute('aria-valuenow')).toBe(false);
    expect(bar.getAttribute('aria-valuetext')).toBe('Preparing pages…');
  });

  it('announces at most once per interval, then the latest count, and completion at once', () => {
    vi.useFakeTimers();
    const view = render(
      <ProgressBar id="job" label="Generating" progress={{ done: 0, total: 10 }} unit="puzzles" announceEvery={3000} />,
    );
    const status = () => screen.getByRole('status').textContent;
    expect(status()).toBe('0 of 10 puzzles');

    for (const done of [1, 2, 3]) {
      view.rerender(<ProgressBar id="job" label="Generating" progress={{ done, total: 10 }} unit="puzzles" announceEvery={3000} />);
      act(() => {
        vi.advanceTimersByTime(500);
      });
    }
    expect(status()).toBe('0 of 10 puzzles');

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(status()).toBe('3 of 10 puzzles');

    view.rerender(<ProgressBar id="job" label="Generating" progress={{ done: 10, total: 10 }} unit="puzzles" announceEvery={3000} />);
    expect(status()).toBe('10 of 10 puzzles');
  });

  it('shows Cancel only when it can cancel', () => {
    const onCancel = vi.fn();
    const view = render(<ProgressBar id="job" label="Generating" progress={null} />);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    view.rerender(<ProgressBar id="job" label="Generating" progress={null} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe('Button', () => {
  it('ignores clicks while loading and announces the loading text', () => {
    const onClick = vi.fn();
    render(
      <Button loading loadingText="Generating puzzles" onClick={onClick}>
        Generate
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Generate' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect((button as HTMLButtonElement).disabled).toBe(false); // keeps focus
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('Generating puzzles');
  });

  it('can show the loading text beside the spinner instead of a spinner alone', () => {
    render(
      <Button id="long-job" loading loadingText="Making your book…" showLoadingText>
        Export PDF
      </Button>,
    );
    const button = document.getElementById('long-job')!;
    expect(button.textContent).toBe('Making your book…');
    expect(button.querySelector('.animate-spin')).not.toBeNull();
  });

  it('runs the action once when clicked twice in a row', () => {
    const onGenerate = vi.fn();
    function Generate() {
      const [busy, setBusy] = useState(false);
      return (
        <Button
          loading={busy}
          onClick={() => {
            setBusy(true);
            onGenerate();
          }}
        >
          Generate
        </Button>
      );
    }
    render(<Generate />);
    const button = screen.getByRole('button', { name: 'Generate' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onGenerate).toHaveBeenCalledOnce();
  });

  it('renders a link when given href, and drops the href when disabled', () => {
    const view = render(<Button href="/book-builder">Build a book</Button>);
    expect(screen.getByRole('link', { name: 'Build a book' }).getAttribute('href')).toBe('/book-builder');
    view.rerender(
      <Button href="/book-builder" disabled>
        Build a book
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Build a book' });
    expect(link.hasAttribute('href')).toBe(false);
    expect(link.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('countText', () => {
  it('counts non-empty lines and words', () => {
    expect(countText('')).toEqual({ lines: 0, words: 0 });
    expect(countText('CAT\n\nDOG\nSEA HORSE\n')).toEqual({ lines: 3, words: 4 });
  });
});

describe('CopyButton', () => {
  const stubClipboard = (writeText: (text: string) => Promise<void>) =>
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

  it('copies the text, says so, then returns to its label', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    render(<CopyButton text={() => 'Cover: 12.5202 × 9.25 in'} />);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Copy result' })));
    expect(writeText).toHaveBeenCalledWith('Cover: 12.5202 × 9.25 in');
    expect(screen.getByRole('button').textContent).toBe('Copied');
    expect(screen.getByRole('status').textContent).toBe('Result copied');
    act(() => void vi.advanceTimersByTime(3000));
    expect(screen.getByRole('button').textContent).toBe('Copy result');
  });

  it('asks the visitor to copy by hand when the clipboard refuses', async () => {
    stubClipboard(() => Promise.reject(new Error('denied')));
    render(<CopyButton text={() => 'x'} />);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Copy result' })));
    expect(screen.getByRole('status').textContent).toBe("Couldn’t copy. Select the result and copy it yourself.");
  });
});

/*
 * Touch screens: the 44px hit area is drawn over the control, so its owner must be a label
 * (a tap on a plain span toggles nothing). happy-dom has no hit testing: a real tap is
 * checked in a browser.
 */
describe.each([
  ['Checkbox', 'checkbox', (disabled: boolean) => <Checkbox id="c" label="Large print" disabled={disabled} />],
  ['Switch', 'switch', (disabled: boolean) => <Switch id="c" label="Large print" disabled={disabled} />],
  [
    'RadioGroup',
    'radio',
    (disabled: boolean) => (
      <RadioGroup name="c" legend="Size" options={[{ value: 'a', label: 'Large print', disabled }]} />
    ),
  ],
] as const)('%s touch area', (_, role, control) => {
  const setup = (disabled = false) => {
    const onChange = vi.fn();
    const { container } = render(<div onChange={onChange}>{control(disabled)}</div>);
    const input = screen.getByRole(role, { name: 'Large print' }) as HTMLInputElement;
    const area = container.querySelector('[data-touch-area]') as HTMLElement;
    return { input, area, onChange };
  };

  it('is its own label of the control, so a tap on it toggles once', () => {
    const { input, area, onChange } = setup();
    expect(area.tagName).toBe('LABEL');
    expect(area.getAttribute('for')).toBe(input.id);
    expect(area.textContent).toBe('');
    expect(area.contains(input)).toBe(false);
    fireEvent.click(area);
    expect(input.checked).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('comes after the text label, which checkers read first', () => {
    const { input } = setup();
    expect(document.querySelector(`label[for="${input.id}"]`)?.textContent).toBe('Large print');
  });

  it('does nothing when disabled', () => {
    const { input, area } = setup(true);
    fireEvent.click(area);
    expect(input.checked).toBe(false);
  });

  it('spaces stacked rows on touch screens so hit areas do not overlap', () => {
    const { area } = setup();
    expect(area.closest('.items-start')?.className).toContain('pointer-coarse:py-2.5');
  });
});

describe('text-like controls on touch screens', () => {
  it('are at least 44px high', () => {
    render(
      <>
        <TextInput id="t" aria-label="Title" />
        <Select id="s" aria-label="Paper" options={[{ value: 'a', label: 'A' }]} />
        <NumberInput id="n" aria-label="Pages" />
      </>,
    );
    for (const box of [
      screen.getByRole('textbox'),
      screen.getByRole('combobox'),
      screen.getByRole('spinbutton').parentElement!,
    ]) {
      expect(box.className).toContain('pointer-coarse:min-h-touch');
    }
  });
});
