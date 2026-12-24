import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import { and, or, not, all } from "@prisma/orm-postgres/orm-client";
import contractJson from "../prisma/contract.json" with { type: "json" };

const MODEL_ROOTS = contractJson.roots || {};

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);
}

function modelNameFor(prop) {
  if (MODEL_ROOTS[prop]) return prop;
  const upper = prop.charAt(0).toUpperCase() + prop.slice(1);
  if (MODEL_ROOTS[upper]) return upper;
  return null;
}

const FIELD_OPERATORS = new Set([
  "equals",
  "not",
  "in",
  "notIn",
  "lt",
  "lte",
  "gt",
  "gte",
  "contains",
  "startsWith",
  "endsWith",
  "mode",
]);

function hasOperatorKeys(value) {
  return Object.keys(value).some((key) => FIELD_OPERATORS.has(key));
}

function likePattern(value, mode) {
  return { pattern: String(value), mode };
}

function translateField(field, value) {
  if (!field || typeof field.eq !== "function") {
    throw new Error("Unknown field in query filter");
  }
  if (value === null) return field.isNull();
  if (value instanceof Date || typeof value !== "object") return field.eq(value);
  if (Array.isArray(value)) return field.in(value);

  const conditions = [];
  for (const [op, raw] of Object.entries(value)) {
    if (raw === undefined) continue;
    switch (op) {
      case "equals":
        conditions.push(raw === null ? field.isNull() : field.eq(raw));
        break;
      case "not":
        if (raw === null) conditions.push(field.isNotNull());
        else if (isPlainObject(raw)) conditions.push(not(translateField(field, raw)));
        else conditions.push(field.neq(raw));
        break;
      case "in":
        conditions.push(field.in(raw));
        break;
      case "notIn":
        conditions.push(field.notIn(raw));
        break;
      case "lt":
        conditions.push(field.lt(raw));
        break;
      case "lte":
        conditions.push(field.lte(raw));
        break;
      case "gt":
        conditions.push(field.gt(raw));
        break;
      case "gte":
        conditions.push(field.gte(raw));
        break;
      case "contains": {
        const { pattern, mode } = likePattern(`%${raw}%`, value.mode);
        conditions.push(mode === "insensitive" ? field.ilike(pattern) : field.like(pattern));
        break;
      }
      case "startsWith": {
        const { pattern, mode } = likePattern(`${raw}%`, value.mode);
        conditions.push(mode === "insensitive" ? field.ilike(pattern) : field.like(pattern));
        break;
      }
      case "endsWith": {
        const { pattern, mode } = likePattern(`%${raw}`, value.mode);
        conditions.push(mode === "insensitive" ? field.ilike(pattern) : field.like(pattern));
        break;
      }
      case "mode":
        break;
      default:
        throw new Error(`Unsupported filter operator: ${op}`);
    }
  }
  if (!conditions.length) return all();
  return conditions.length === 1 ? conditions[0] : and(...conditions);
}

function translateWhere(row, where) {
  if (!where || !Object.keys(where).length) return all();
  const conditions = [];
  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue;
    if (key === "AND") {
      const parts = Array.isArray(value) ? value : [value];
      const translated = parts.map((part) => translateWhere(row, part));
      if (translated.length) conditions.push(and(...translated));
    } else if (key === "OR") {
      const parts = Array.isArray(value) ? value : [value];
      const translated = parts.map((part) => translateWhere(row, part));
      if (translated.length) conditions.push(or(...translated));
    } else if (key === "NOT") {
      if (Array.isArray(value)) {
        for (const part of value) conditions.push(not(translateWhere(row, part)));
      } else {
        conditions.push(not(translateWhere(row, value)));
      }
    } else if (
      isPlainObject(value) &&
      !hasOperatorKeys(value) &&
      key.includes("_") &&
      !key.endsWith("_id")
    ) {
      // Composite unique key, e.g. { userId_itemId: { userId, itemId } }.
      for (const [innerKey, innerValue] of Object.entries(value)) {
        conditions.push(translateField(row[innerKey], innerValue));
      }
    } else {
      conditions.push(translateField(row[key], value));
    }
  }
  if (!conditions.length) return all();
  return conditions.length === 1 ? conditions[0] : and(...conditions);
}

function applyOrderBy(collection, orderBy) {
  const list = Array.isArray(orderBy) ? orderBy : [orderBy];
  const selectors = [];
  for (const item of list) {
    if (!item) continue;
    for (const [field, direction] of Object.entries(item)) {
      selectors.push((row) => {
        const column = row[field];
        if (!column) throw new Error(`Unknown orderBy field: ${field}`);
        return direction === "desc" ? column.desc() : column.asc();
      });
    }
  }
  if (!selectors.length) return collection;
  return collection.orderBy(selectors.length === 1 ? selectors[0] : selectors);
}

function applyInclude(collection, include) {
  let query = collection;
  for (const [relation, options] of Object.entries(include)) {
    if (!options) continue;
    if (options === true) {
      query = query.include(relation);
      continue;
    }
    query = query.include(relation, (related) => {
      let nested = related;
      if (options.where) nested = nested.where((row) => translateWhere(row, options.where));
      if (options.orderBy) nested = applyOrderBy(nested, options.orderBy);
      if (options.take != null) nested = nested.limit(options.take);
      if (options.skip != null) nested = nested.offset(options.skip);
      if (options.select) nested = nested.select(...selectFields(options.select));
      if (options.include) nested = applyInclude(nested, options.include);
      return nested;
    });
  }
  return query;
}

function selectFields(select) {
  return Object.entries(select)
    .filter(([, enabled]) => Boolean(enabled))
    .map(([field]) => field);
}

function stripUndefined(value) {
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (!isPlainObject(value)) return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    out[key] = stripUndefined(item);
  }
  return out;
}

function normalizeError(err) {
  const code = err?.code || err?.sqlState || err?.cause?.code || err?.cause?.sqlState;
  if (code === "23505") {
    const wrapped = new Error(err?.message || err?.cause?.message || "Unique constraint failed");
    wrapped.code = "P2002";
    wrapped.cause = err;
    return wrapped;
  }
  return err;
}

async function run(promise) {
  try {
    return await promise;
  } catch (err) {
    throw normalizeError(err);
  }
}

function conflictFields(where) {
  if (!where) return undefined;
  const keys = Object.keys(where).filter((key) => where[key] !== undefined);
  if (keys.length === 1) {
    const value = where[keys[0]];
    if (isPlainObject(value) && !hasOperatorKeys(value)) return Object.keys(value);
  }
  return keys;
}

function hasAtomicUpdate(data) {
  return Object.values(data || {}).some(
    (value) => isPlainObject(value) && ("increment" in value || "decrement" in value)
  );
}

async function resolveUpdateData(model, where, data) {
  if (!hasAtomicUpdate(data)) return stripUndefined(data);
  const current = await run(model.where((row) => translateWhere(row, where)).first());
  const out = { ...data };
  for (const [field, value] of Object.entries(data)) {
    if (!isPlainObject(value) || (!("increment" in value) && !("decrement" in value))) continue;
    const base = Number(current?.[field] ?? 0);
    out[field] = base + Number(value.increment || 0) - Number(value.decrement || 0);
  }
  return stripUndefined(out);
}

function createModelWrapper(modelName, baseDb) {
  const model = baseDb.orm.public[modelName];
  if (!model) throw new Error(`Unknown model: ${modelName}`);

  function start(args = {}, { forWrite = false } = {}) {
    let query = model;
    const hasWhere = args.where && Object.keys(args.where).length > 0;
    if (hasWhere) query = query.where((row) => translateWhere(row, args.where));
    else if (forWrite) query = query.where(all());
    if (args.orderBy) query = applyOrderBy(query, args.orderBy);
    if (args.take != null) query = query.limit(args.take);
    if (args.skip != null) query = query.offset(args.skip);
    if (args.select) query = query.select(...selectFields(args.select));
    if (args.include) query = applyInclude(query, args.include);
    return query;
  }

  return {
    findUnique(args = {}) {
      return run(start(args).first());
    },
    findFirst(args = {}) {
      return run(start(args).first());
    },
    findMany(args = {}) {
      return run(start(args).all());
    },
    count(args = {}) {
      const query = start({ where: args.where, forWrite: false });
      return run(query.aggregate((agg) => ({ total: agg.count() }))).then((result) => Number(result.total || 0));
    },
    create(args = {}) {
      return run(model.create(stripUndefined(args.data || {})));
    },
    async update(args = {}) {
      const data = await resolveUpdateData(model, args.where, args.data || {});
      return run(start({ where: args.where }, { forWrite: true }).updateFirst(data));
    },
    async updateMany(args = {}) {
      const data = await resolveUpdateData(model, args.where, args.data || {});
      const count = await run(start({ where: args.where }, { forWrite: true }).updateAndCount(data));
      return { count: Number(count || 0) };
    },
    delete(args = {}) {
      return run(start({ where: args.where }, { forWrite: true }).deleteFirst());
    },
    async deleteMany(args = {}) {
      const count = await run(start({ where: args.where }, { forWrite: true }).deleteAndCount());
      return { count: Number(count || 0) };
    },
    upsert(args = {}) {
      return run(
        model.upsert({
          create: stripUndefined(args.create || {}),
          update: stripUndefined(args.update || {}),
          conflictOn: conflictFields(args.where),
        })
      );
    },
  };
}

function createClientWrapper(baseDb) {
  const special = {
    $transaction(fn) {
      return baseDb.transaction(async (tx) => fn(createClientWrapper(tx)));
    },
    $connect() {
      return baseDb.connect();
    },
    $disconnect() {
      return baseDb.close();
    },
  };

  return new Proxy(special, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop !== "string") return undefined;
      const modelName = modelNameFor(prop);
      return modelName ? createModelWrapper(modelName, baseDb) : undefined;
    },
  });
}

// Singleton client for server-side use only.
let prisma;
export function getPrisma() {
  if (!prisma) {
    const url = process.env.DATABASE_URL || "file:./dev.db";
    const baseDb = postgres({
      contract: contractFromJson(contractJson),
      url,
    });
    prisma = createClientWrapper(baseDb);
  }
  return prisma;
}
