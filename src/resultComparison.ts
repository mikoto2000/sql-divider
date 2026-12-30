import type { Cell, Column, QueryResult } from "./types";

export const HISTORY_LIMIT = 20;
export const ROW_LIMIT = 1000;
export const SELECT_RUN_EVENT = "select-run-completed";

type RunInfo = { id: string, completedAt: number, sql: string };
export type SelectRun = RunInfo & (
  | { status: "success", result: QueryResult, rowCount: number }
  | { status: "failure", error: string }
);

export function resultRowCount(result: QueryResult): number {
  return (result.additionalRowGroups ?? []).reduce((count, group) => count + group.rows.length, result.rows.length);
}

export function rowMatchesColumns(row: Cell[], columns: Column[]): boolean {
  return row.length === columns.length && columns.every(({ ordinal }) => row[ordinal] != null);
}

export function savedResult(run: RunInfo, result: QueryResult): SelectRun {
  const rows = result.rows.slice(0, ROW_LIMIT);
  let remaining = ROW_LIMIT - rows.length;
  const additionalRowGroups = [];
  for (const group of result.additionalRowGroups ?? []) {
    if (!remaining) break;
    const saved = group.rows.slice(0, remaining);
    additionalRowGroups.push({ ...group, rows: saved });
    remaining -= saved.length;
  }
  return {
    ...run,
    status: "success",
    rowCount: resultRowCount(result),
    result: { ...result, rows, additionalRowGroups },
  };
}

export function rememberRun(history: SelectRun[], run: SelectRun): SelectRun[] {
  return [run, ...history.filter(({ id }) => id !== run.id)]
    .sort((a, b) => b.completedAt - a.completedAt)
    .slice(0, HISTORY_LIMIT);
}

export type RowDifference = "only" | number[];

type Comparison =
  | { reason: string }
  | { left: Map<number, RowDifference>, right: Map<number, RowDifference>, changed: number };

function columnPositions(result: QueryResult) {
  return new Map(result.columns.map(({ name, ordinal }) => [name, ordinal]));
}

function keyRows(rows: Cell[][], ordinal: number, side: string): Map<string, number> | string {
  const keys = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const cell = row[ordinal];
    if (cell.kind === "null") return `${side}の比較キーに SQL NULL があります。`;
    if (cell.kind === "unavailable") return `${side}の比較キーに取得不能な値があります。`;
    if (keys.has(cell.value)) return `${side}の比較キーに重複があります。`;
    keys.set(cell.value, index);
  }
  return keys;
}

function cellValue(cell: Cell): string | null {
  return cell.kind === "value" ? cell.value : null;
}

export function compareRuns(left: SelectRun, right: SelectRun, key?: string): Comparison {
  if (left.status === "failure" || right.status === "failure") {
    return { reason: "実行に失敗した結果が含まれます。" };
  }
  const a = left.result;
  const b = right.result;
  if (left.rowCount > resultRowCount(a) || right.rowCount > resultRowCount(b)) {
    return { reason: "比較用の保存上限を超えた結果が含まれます。" };
  }
  if (a.additionalRowGroups?.length || b.additionalRowGroups?.length) {
    return { reason: "一度の実行に異なる列構成の行が含まれます。" };
  }
  if (!a.columns.length || !b.columns.length) return { reason: "列情報を取得できていません。" };
  if ([a, b].some(({ rows, columns }) => rows.some((row) => !rowMatchesColumns(row, columns)))) {
    return { reason: "列構成を確認できない行または欠損セルが含まれます。" };
  }
  if (a.dbType !== b.dbType) return { reason: "DB 種別が異なります。" };
  const aPositions = columnPositions(a);
  const bPositions = columnPositions(b);
  if (aPositions.size !== a.columns.length || bPositions.size !== b.columns.length) {
    return { reason: "同名の列があり、列を一意に対応付けられません。" };
  }
  if (aPositions.size !== bPositions.size || a.columns.some(({ name }) => !bPositions.has(name))) {
    return { reason: "列名の構成が異なります（大文字・小文字を区別）。" };
  }
  const bTypes = new Map(b.columns.map(({ name, typeName }) => [name, typeName]));
  const typeMismatch = a.columns.find(({ name, typeName }) => bTypes.get(name) !== typeName);
  if (typeMismatch) return { reason: `列「${typeMismatch.name}」の型が異なります。` };

  const aOrder = [...aPositions.values()];
  const bOrder = [...aPositions.keys()].map((name) => bPositions.get(name)!);
  let aKeys: Map<string, number> | undefined;
  let bKeys: Map<string, number> | undefined;
  if (key !== undefined) {
    if (!aPositions.has(key)) return { reason: "両方の結果にある列を比較キーに指定してください。" };
    const leftKeys = keyRows(a.rows, aPositions.get(key)!, "左");
    if (typeof leftKeys === "string") return { reason: leftKeys };
    const rightKeys = keyRows(b.rows, bPositions.get(key)!, "右");
    if (typeof rightKeys === "string") return { reason: rightKeys };
    aKeys = leftKeys;
    bKeys = rightKeys;
  }
  if ([a, b].some(({ rows }) => rows.some((row) => row.some(({ kind }) => kind === "unavailable")))) {
    return { reason: "取得不能なセルがあり、値の一致を判定できません。" };
  }

  const leftDiff = new Map<number, RowDifference>();
  const rightDiff = new Map<number, RowDifference>();
  let changed = 0;
  if (aKeys && bKeys) {
    for (const [value, aIndex] of aKeys) {
      const bIndex = bKeys.get(value);
      if (bIndex === undefined) {
        leftDiff.set(aIndex, "only");
        continue;
      }
      const aChanged: number[] = [];
      const bChanged: number[] = [];
      for (const [index, aOrdinal] of aOrder.entries()) {
        const bOrdinal = bOrder[index];
        if (cellValue(a.rows[aIndex][aOrdinal]) !== cellValue(b.rows[bIndex][bOrdinal])) {
          aChanged.push(aOrdinal);
          bChanged.push(bOrdinal);
        }
      }
      if (aChanged.length) {
        leftDiff.set(aIndex, aChanged);
        rightDiff.set(bIndex, bChanged);
        changed++;
      }
    }
    for (const [value, index] of bKeys) {
      if (!aKeys.has(value)) rightDiff.set(index, "only");
    }
  } else {
    const unmatched = new Map<string, number[]>();
    for (const [index, row] of b.rows.entries()) {
      const signature = JSON.stringify(bOrder.map((ordinal) => cellValue(row[ordinal])));
      const indices = unmatched.get(signature) ?? [];
      indices.push(index);
      unmatched.set(signature, indices);
    }
    for (const [index, row] of a.rows.entries()) {
      const signature = JSON.stringify(aOrder.map((ordinal) => cellValue(row[ordinal])));
      if (unmatched.get(signature)?.pop() === undefined) leftDiff.set(index, "only");
    }
    for (const indices of unmatched.values()) {
      for (const index of indices) rightDiff.set(index, "only");
    }
  }
  return { left: leftDiff, right: rightDiff, changed };
}
