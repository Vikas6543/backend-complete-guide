// node examples/01-sql-injection.ts
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE users (email TEXT, password TEXT, role TEXT);
         INSERT INTO users VALUES ('asha@example.com', 'x1', 'customer'), ('admin@example.com', 'x2', 'admin');`);

const input = "' OR role = 'admin' --";

const text = `SELECT email, role FROM users WHERE email = '${input}'`;
console.log('the query becomes:  ', text);
console.log('text put together:  ', db.prepare(text).all().map((r) => ({ ...r })));
// The database receives query and value separately. The value can never become part of the query.
console.log('with a parameter:   ', db.prepare('SELECT email, role FROM users WHERE email = ?').all(input));

// Names of columns cannot be parameters. Choose from a fixed list instead.
const columns = { email: 'email', role: 'role' } as const;
const wanted = 'role; DROP TABLE users';
console.log('sort column:        ', Object.hasOwn(columns, wanted) ? 'allowed' : 'refused');
