/**
 * Giữ nguyên metadata chuẩn của hàm trình duyệt (.toString, .name, .length)
 * trên các hàm wrapper để đảm bảo tương thích với các framework của trang web.
 */
export function preserveFunctionMeta<T extends (...args: any[]) => any>(
  wrapped: T,
  original: T,
): T {
  try {
    Object.defineProperty(wrapped, 'toString', {
      value: () => original.toString(),
      configurable: true,
      writable: true,
    });
  } catch {}

  try {
    Object.defineProperty(wrapped, 'name', {
      value: original.name,
      configurable: true,
    });
  } catch {}

  try {
    Object.defineProperty(wrapped, 'length', {
      value: original.length,
      configurable: true,
    });
  } catch {}

  return wrapped;
}
