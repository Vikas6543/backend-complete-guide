// npm run ex src/patterns/01-solid.ts

// BEFORE: one class with four reasons to change, and impossible to test alone.
//   class ReportService {
//     async run() {
//       const rows = await mongoose.connection.collection('orders').find().toArray();
//       const csv = rows.map(...).join('\n');
//       fs.writeFileSync('/reports/today.csv', csv);
//       await sendgrid.send({ to: 'boss@shop.example', ... });
//     }
//   }

interface Sale { day: string; totalPaise: number }

// I: small interfaces. Each user depends only on what it needs.
interface SalesSource { sales(): Promise<Sale[]> }
interface ReportFormat { extension: string; render(sales: Sale[]): string }
interface ReportTarget { deliver(name: string, content: string): Promise<void> }

// O: a new format is a new object. DailyReport is not edited.
const csv: ReportFormat = { extension: 'csv', render: (sales) => ['day,total', ...sales.map((s) => `${s.day},${s.totalPaise}`)].join('\n') };
const json: ReportFormat = { extension: 'json', render: (sales) => JSON.stringify(sales) };

// S: this class only coordinates.  D: it depends on interfaces, not on MongoDB or email.
class DailyReport {
  readonly #d: { source: SalesSource; format: ReportFormat; target: ReportTarget };
  constructor(source: SalesSource, format: ReportFormat, target: ReportTarget) { this.#d = { source, format, target }; }
  async run(day: string): Promise<void> {
    await this.#d.target.deliver(`sales-${day}.${this.#d.format.extension}`, this.#d.format.render(await this.#d.source.sales()));
  }
}

const source: SalesSource = { sales: async () => [{ day: '2026-01-05', totalPaise: 60_000 }] };
const target: ReportTarget = { deliver: async (name, content) => console.log(`${name}: ${content.replaceAll('\n', ' | ')}`) };
await new DailyReport(source, csv, target).run('2026-01-05');
await new DailyReport(source, json, target).run('2026-01-05');

// L: a subtype must keep the promises of its base type.
interface Storage { save(key: string, value: string): void; read(key: string): string | null }
class MemoryStorage implements Storage {
  protected items = new Map<string, string>();
  save(key: string, value: string) { this.items.set(key, value); }
  read(key: string) { return this.items.get(key) ?? null; }
}
class ReadOnlyStorage extends MemoryStorage { // compiles, but breaks every caller
  override save(): void { throw new Error('read only'); }
}
const backup = (storage: Storage) => { storage.save('backup', 'data'); return storage.read('backup'); };
console.log('normal storage:', backup(new MemoryStorage()));
try { backup(new ReadOnlyStorage()); } catch (error) { console.log('broken substitute:', (error as Error).message); }
