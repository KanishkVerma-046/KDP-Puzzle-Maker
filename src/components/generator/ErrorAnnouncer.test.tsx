// @vitest-environment happy-dom
import { act, render } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Field } from '@components/ui/Field';
import { TextInput } from '@components/ui/TextInput';
import ErrorAnnouncer, { ANNOUNCE_AFTER_MS } from './ErrorAnnouncer';

const Tool = ({ error }: { error?: string }) => (
  <div>
    <Field id="title" label="Title" error={error}>
      <TextInput />
    </Field>
    <ErrorAnnouncer />
  </div>
);
const said = () => document.querySelector('[role="status"]')!.textContent;
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('ErrorAnnouncer', () => {
  it('says a new field error after a pause in typing, and empties when it goes', async () => {
    const { rerender } = render(<Tool />);
    await wait(ANNOUNCE_AFTER_MS);
    expect(said()).toBe('');
    rerender(<Tool error="Too long." />);
    await wait(ANNOUNCE_AFTER_MS - 100);
    document.querySelector('input')!.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(ANNOUNCE_AFTER_MS - 100);
    expect(said()).toBe('');
    await wait(200);
    expect(said()).toBe('Title: Error: Too long.');
    rerender(<Tool />);
    await wait(ANNOUNCE_AFTER_MS);
    expect(said()).toBe('');
  });
});
