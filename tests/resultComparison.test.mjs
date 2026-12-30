import assert from "node:assert/strict";
import test from "node:test";
import { compareRuns, rememberRun, resultRowCount, rowMatchesColumns, savedResult } from "../src/resultComparison.ts";

const column = (ordinal, name, typeName) => ({ ordinal, name, typeName });
const columns = [column(0, "id", "INT4"), column(1, "label", "TEXT")];
const value = (value) => ({ kind: "value", value });
const sqlNull = { kind: "null" };
const unavailable = { kind: "unavailable" };
const info = (id = "1", completedAt = 0) => ({ id, completedAt, sql: "SELECT id, label FROM sample" });
const run = (rows, schema = columns, dbType = "postgres") =>
  savedResult(info(), { dbType, columns: schema, rows });

test("keyed changes and side-only rows use each table's own column order", () => {
  const left = run([[value("1"), value("A")], [value("2"), sqlNull], [value("3"), value("C")]]);
  const right = run([[value("NULL"), value("2")], [value("A"), value("1")], [value("D"), value("4")]],
    [column(0, "label", "TEXT"), column(1, "id", "INT4")]);
  const snapshot = structuredClone([left, right]);
  const comparison = compareRuns(left, right, "id");
  assert.deepEqual(comparison, {
    left: new Map([[1, [1]], [2, "only"]]),
    right: new Map([[0, [0]], [2, "only"]]),
    changed: 1,
  });
  assert.deepEqual(compareRuns(right, left, "id"), {
    left: comparison.right, right: comparison.left, changed: 1,
  });
  assert.deepEqual([left, right], snapshot);
});

test("keyless comparisons ignore row order and retain duplicate counts", () => {
  const a = [value("1"), sqlNull];
  const b = [value("2"), value("")];
  const noDifferences = { left: new Map(), right: new Map(), changed: 0 };
  assert.deepEqual(compareRuns(run([a, b]), run([b, a])), noDifferences);
  assert.deepEqual(compareRuns(run([a, b, a]), run([b, a])), {
    ...noDifferences, left: new Map([[2, "only"]]),
  });
  const reversedColumns = [column(0, "label", "TEXT"), column(1, "id", "INT4")];
  assert.deepEqual(compareRuns(run([a, b]), run([[b[1], b[0]], [a[1], a[0]]], reversedColumns)),
    noDifferences);
});

test("SQL NULL, empty and literal NULL are separate values", () => {
  for (const [a, b] of [[sqlNull, value("NULL")], [sqlNull, value("")], [value("NULL"), value("")]]) {
    assert.equal(compareRuns(run([[value("1"), a]]), run([[value("1"), b]]), "id").changed, 1);
  }
});

test("invalid keys and unavailable non-key cells retain a reason", () => {
  const good = run([[value("1"), value("A")]]);
  assert.match(compareRuns(good, run([good.result.rows[0], good.result.rows[0]]), "id").reason, /右.*重複/);
  assert.match(compareRuns(run([[sqlNull, value("A")]]), good, "id").reason, /左.*SQL NULL/);
  assert.match(compareRuns(good, run([[unavailable, value("A")]]), "id").reason, /右.*キー.*取得不能/);
  assert.match(compareRuns(good, run([[value("1"), unavailable]]), "id").reason, /セル.*一致/);
  assert.match(compareRuns(good, good, "missing").reason, /比較キー/);
});

test("failures, unknown schema, incompatible columns, and database types have distinct reasons", () => {
  const good = run([[value("1"), value("A")]]);
  const failed = { ...info(), status: "failure", error: "synthetic error" };
  assert.match(compareRuns(good, failed).reason, /実行に失敗/);
  assert.match(compareRuns(good, run([], [])).reason, /列情報/);
  assert.match(compareRuns(good, run([[value("1")]], [columns[0]])).reason, /列名の構成/);
  assert.match(compareRuns(good, run(good.result.rows, [column(0, "ID", "INT4"), columns[1]])).reason, /列名の構成/);
  assert.match(compareRuns(good, run(good.result.rows, [columns[0], column(1, "id", "TEXT")])).reason, /同名/);
  assert.match(compareRuns(good, run(good.result.rows, [column(0, "id", "TEXT"), columns[1]])).reason, /型が異なり/);
  assert.match(compareRuns(good, run(good.result.rows, columns, "mysql")).reason, /DB 種別/);
});

test("saved row limit indicates truncation and disables value comparison", () => {
  const row = [value("1"), value("A")];
  const exactly = run(Array(1000).fill(row));
  const over = run(Array(1001).fill(row));
  assert.equal(exactly.rowCount, 1000);
  assert.equal(over.rowCount, 1001);
  assert.equal(over.result.rows.length, 1000);
  assert.equal(compareRuns(exactly, exactly).left.size, 0);
  assert.match(compareRuns(exactly, over).reason, /保存上限/);
});

test("history keeps distinct runs of the same SQL and the 20 newest completions", () => {
  const input = { dbType: "postgres", columns: [], rows: [] };
  let history = [];
  for (let i = 0; i < 21; i++) {
    history = rememberRun(history, savedResult(info(String(i), i), input));
  }
  assert.equal(history.length, 20);
  assert.equal(history[0].id, "20");
  assert.equal(history.at(-1).id, "1");
  assert.deepEqual(rememberRun(history, history[0]), history);
  assert.deepEqual(rememberRun(history, savedResult(info("late arrival", 0), input)), history);
});

test("missing, extra and sparse cells cannot be attributed to the first schema", () => {
  const good = run([[value("1"), sqlNull]]);
  for (const row of [[value("1")], [value("1"), sqlNull, value("extra")], Array(2), [value("1"), null]]) {
    assert.equal(rowMatchesColumns(row, columns), false);
    assert.match(compareRuns(run([row]), good, "id").reason, /欠損セル/);
    assert.match(compareRuns(good, run([row])).reason, /列構成を確認できない/);
  }
  assert.equal(rowMatchesColumns([value("1"), sqlNull], columns), true);
});

test("different row groups keep their own schemas and share the history row limit", () => {
  const first = [value("1"), sqlNull];
  const reordered = { columns: [column(0, "label", "TEXT"), column(1, "id", "INT4")], rows: [[sqlNull, value("2")]] };
  const mysql = {
    dbType: "mysql",
    columns,
    rows: [first],
    additionalRowGroups: [reordered],
  };
  const mixed = savedResult(info(), mysql);
  assert.equal(mixed.rowCount, 2);
  assert.deepEqual(mixed.result.additionalRowGroups, [reordered]);
  assert.match(compareRuns(mixed, mixed, "id").reason, /一度の実行に異なる列構成/);

  const full = { ...mysql, rows: Array(999).fill(first), additionalRowGroups: [reordered, reordered] };
  const truncated = savedResult(info(), full);
  assert.equal(truncated.rowCount, 1001);
  assert.equal(resultRowCount(truncated.result), 1000);
  assert.equal(truncated.result.additionalRowGroups.length, 1);
  assert.match(compareRuns(truncated, mixed).reason, /保存上限/);
});
