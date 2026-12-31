// npm run ex src/05-prototypes.ts
class Repository {
  find() { return 'base find'; }
}
class UserRepository extends Repository {
  override find() { return `user find -> ${super.find()}`; }
}

const repo = new UserRepository();
console.log(repo.find());
console.log('own properties:', Object.keys(repo), '| method lives on prototype:', Object.hasOwn(UserRepository.prototype, 'find'));
console.log('chain:', Object.getPrototypeOf(repo) === UserRepository.prototype, Object.getPrototypeOf(UserRepository.prototype) === Repository.prototype);

// Losing `this`: a detached method has no receiver.
class Service {
  name = 'orders';
  describe() { return this.name; }
  describeBound = () => this.name; // one function per instance, `this` captured
}
const { describe, describeBound } = new Service();
try { describe(); } catch (error) { console.log('detached:', (error as Error).message); }
console.log('arrow property:', describeBound());

// Prototype pollution: a naive deep merge of user JSON changes every object.
type Dict = Record<string, unknown>;
const isObject = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);

function unsafeMerge(target: Dict, source: Dict): Dict {
  for (const key in source) {
    const value = source[key];
    if (isObject(value)) {
      if (!isObject(target[key])) target[key] = {};
      unsafeMerge(target[key] as Dict, value);
    } else target[key] = value;
  }
  return target;
}
function safeMerge(target: Dict, source: Dict): Dict {
  for (const key of Object.keys(source)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const value = source[key];
    if (isObject(value)) {
      const existing = Object.hasOwn(target, key) ? target[key] : undefined;
      target[key] = safeMerge(isObject(existing) ? existing : {}, value);
    } else target[key] = value;
  }
  return target;
}

const attack = JSON.parse('{"__proto__":{"isAdmin":true}}') as Dict;
unsafeMerge({}, attack);
console.log('after unsafe merge, a brand new object says isAdmin =', ({} as Dict)['isAdmin']);
delete (Object.prototype as unknown as Dict)['isAdmin'];
safeMerge({}, attack);
console.log('after safe merge:', ({} as Dict)['isAdmin']);
