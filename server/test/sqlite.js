/** 測試用：以 node:sqlite 模擬 Durable Object 的 ctx.storage.sql。 */
import { DatabaseSync } from 'node:sqlite';

export function memorySql() {
  const db = new DatabaseSync(':memory:');
  return {
    exec(query, ...bindings) {
      const statement = db.prepare(query);
      const rows = statement.columns().length > 0 ? statement.all(...bindings) : (statement.run(...bindings), []);
      return { toArray: () => rows };
    },
  };
}

/** 測試用：模擬 Durable Object storage 的 get／put（存入時複製，跟真的一樣不共用物件）。 */
export function memoryStorage() {
  const map = new Map();
  return {
    map,
    get: async (key) => (map.has(key) ? structuredClone(map.get(key)) : undefined),
    put: async (key, value) => {
      map.set(key, structuredClone(value));
    },
  };
}
