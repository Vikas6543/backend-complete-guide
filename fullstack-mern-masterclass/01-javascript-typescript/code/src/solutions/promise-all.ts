/** Promise.all from scratch: keeps order, rejects on the first failure. */
export function promiseAll<T>(values: Iterable<T | PromiseLike<T>>): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const input = [...values];
    const results = new Array<T>(input.length);
    let remaining = input.length;
    if (remaining === 0) return resolve([]);
    input.forEach((value, index) => {
      Promise.resolve(value).then((result) => {
        results[index] = result; // by index, not push: completion order varies
        if (--remaining === 0) resolve(results);
      }, reject);
    });
  });
}
