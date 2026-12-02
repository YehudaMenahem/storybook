import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Channel } from 'storybook/internal/channels';
import type { StoryContext } from 'storybook/internal/types';

import { addons } from 'storybook/preview-api';
import { fn } from 'storybook/test';

import { EVENT_ID } from './constants.ts';
import { loaders } from './loaders.ts';

vi.mock('storybook/preview-api', { spy: true });

const context = { parameters: {} } as StoryContext;
const channel = new Channel({});
const emit = vi.spyOn(channel, 'emit');

beforeEach(() => {
  emit.mockClear();
  vi.mocked(addons.getChannel).mockReturnValue(channel);
});

const emittedArgs = () => {
  expect(emit).toHaveBeenCalledExactlyOnceWith(EVENT_ID, expect.anything());
  return emit.mock.calls[0][1].data.args;
};

describe('loaders', () => {
  it('emits each mock call argument to the action channel, not the args array', () => {
    loaders[0](context);

    const event = { type: 'click' };
    fn().mockName('onClick')(event);

    expect(emittedArgs()).toBe(event);
  });

  it('strips Window from React synthetic events logged via mock calls', () => {
    loaders[0](context);

    class Window {}
    const fakeWindow = new Window();
    class SyntheticBaseEvent {}
    const event = Object.assign(Object.create(SyntheticBaseEvent.prototype), {
      persist: () => {},
      type: 'click',
      view: fakeWindow,
    });

    fn().mockName('onPress')(event);

    const emitted = emittedArgs();
    expect(Array.isArray(emitted)).toBe(false);
    expect(emitted.view).not.toBe(fakeWindow);
    expect(Object.keys(emitted.view)).toEqual([]);
  });
});
