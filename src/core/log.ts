declare const __DEV__: boolean | undefined;

const IS_DEV = typeof __DEV__ === 'undefined' || __DEV__ === true;
const PREFIX = '[AdFilter]';

export const log = {
  info: (...args: unknown[]) => {
    if (IS_DEV) console.log(PREFIX, ...args);
  },
  warn: (...args: unknown[]) => {
    if (IS_DEV) console.info(PREFIX, '[WARN]', ...args);
  },
  error: (...args: unknown[]) => {
    if (IS_DEV) console.info(PREFIX, '[ERROR]', ...args);
  },
};
