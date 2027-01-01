// node examples/06-audit-log.ts
import { randomBytes } from 'node:crypto';
import { AuditLog } from '../src/audit/audit-log.ts';

const log = new AuditLog(randomBytes(32));
for (const [who, action, target] of [['asha', 'login', 'session'], ['admin', 'change-role', 'user/eve'], ['admin', 'refund', 'order/1001']] as const) {
  log.add({ at: '2026-01-05T12:00:00Z', who, action, target, result: 'ok' });
}
const last = log.entries.at(-1)!;
console.log('unchanged:            ', log.firstProblem(log.entries, last));
const changed = structuredClone(log.entries);
changed[1]!.event.who = 'ravi';
console.log('name changed in no. 2:', log.firstProblem(changed, last));
console.log('no. 2 deleted:        ', log.firstProblem(log.entries.toSpliced(1, 1), last));
console.log('end cut off:          ', log.firstProblem(log.entries.slice(0, 2), last), '(without the last seal kept elsewhere:', log.firstProblem(log.entries.slice(0, 2)) + ')');
