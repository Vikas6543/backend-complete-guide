// CommonJS: loaded synchronously, exports is an ordinary object.
let count = 0;
module.exports = { get count() { return count; }, increment() { count += 1; } };
