import { Alert, Box, Button, FormControl, InputLabel, Select, Stack, Typography } from "@mui/material";
import { useMemo, useState } from "react";
import { compareRuns, HISTORY_LIMIT, resultRowCount, ROW_LIMIT, RowDifference, SelectRun } from "../resultComparison";
import { ResultTables } from "./QueryResultView";

function ResultSide({ run, differences }: { run?: SelectRun, differences?: Map<number, RowDifference> }) {
  if (!run) return null;
  const savedCount = run.status === "success" ? resultRowCount(run.result) : 0;
  return (
    <Stack spacing={1} sx={{ minWidth: 0 }}>
      <Typography variant="body2">取得完了時刻 {new Date(run.completedAt).toLocaleString()}</Typography>
      <Box component="details">
        <summary>実行 SQL</summary>
        <Box component="pre" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{run.sql}</Box>
      </Box>
      {run.status === "failure" ? (
        <Alert severity="error">実行失敗・取得件数は未取得。{run.error}</Alert>
      ) : (
        <>
          <Typography variant="body2">
            {run.result.dbType} · 取得 {run.rowCount} 件 · 比較用に {savedCount} 件保存（上限 {ROW_LIMIT} 件）
          </Typography>
          {run.rowCount > savedCount && (
            <Alert severity="warning">保存した先頭 {ROW_LIMIT} 件を表示しています。</Alert>
          )}
          <ResultTables result={run.result} differences={differences} showTypes />
        </>
      )}
    </Stack>
  );
}

export function ResultComparison({ history }: { history: SelectRun[] }) {
  const [leftId, setLeftId] = useState("");
  const [rightId, setRightId] = useState("");
  // Use the option index so a SQL column named "" can still be selected.
  const [keyName, setKeyName] = useState<string>();
  const left = history.find(({ id }) => id === leftId);
  const right = history.find(({ id }) => id === rightId);
  const leftColumns = left?.status === "success" ? left.result.columns : [];
  const rightColumns = right?.status === "success" ? right.result.columns : [];
  const commonColumns = leftColumns.filter(({ name, typeName }) =>
    leftColumns.filter((column) => column.name === name).length === 1 &&
    rightColumns.filter((column) => column.name === name).length === 1 &&
    rightColumns.some((column) => column.name === name && column.typeName === typeName),
  );
  const keyIndex = commonColumns.findIndex(({ name }) => name === keyName);
  const key = commonColumns[keyIndex]?.name;
  const comparison = useMemo(
    () => left && right ? compareRuns(left, right, key) : undefined,
    [left, right, key],
  );
  const differences = comparison && !("reason" in comparison) ? comparison : undefined;
  const options = (otherId: string | undefined) => history.map((run, index) => (
    <option key={run.id} value={run.id} disabled={run.id === otherId}>
      #{history.length - index} · {new Date(run.completedAt).toLocaleTimeString()} · {run.status === "success" ? `${run.rowCount} 件` : "失敗"}
      {" · "}{run.sql.replace(/\s+/g, " ").trim().slice(0, 100)}
    </option>
  ));

  return (
    <Stack spacing={2}>
      <Typography variant="body2">抽出 SELECT の手動実行履歴（このセッションの直近 {HISTORY_LIMIT} 件）</Typography>
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 2 }}>
        <FormControl>
          <InputLabel shrink htmlFor="comparison-left">左の実行結果</InputLabel>
          <Select native label="左の実行結果" inputProps={{ id: "comparison-left" }} value={left?.id ?? ""}
            onChange={(event) => { setLeftId(event.target.value); setKeyName(undefined); }}>
            <option value="">選択してください</option>
            {options(right?.id)}
          </Select>
        </FormControl>
        <FormControl>
          <InputLabel shrink htmlFor="comparison-right">右の実行結果</InputLabel>
          <Select native label="右の実行結果" inputProps={{ id: "comparison-right" }} value={right?.id ?? ""}
            onChange={(event) => { setRightId(event.target.value); setKeyName(undefined); }}>
            <option value="">選択してください</option>
            {options(left?.id)}
          </Select>
        </FormControl>
      </Box>
      <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap">
        <Button disabled={!left || !right} onClick={() => { setLeftId(rightId); setRightId(leftId); }}>
          左右を入れ替え
        </Button>
        <FormControl size="small" sx={{ minWidth: 230 }}>
          <InputLabel shrink htmlFor="comparison-key">比較キー</InputLabel>
          <Select native label="比較キー" inputProps={{ id: "comparison-key" }} disabled={!commonColumns.length}
            value={String(keyIndex)} onChange={(event) => setKeyName(commonColumns[Number(event.target.value)]?.name)}>
            <option value="-1">キーなし（行順を無視して比較）</option>
            {commonColumns.map(({ name, ordinal }, index) => (
              <option key={ordinal} value={index}>{name || "（空の列名）"}</option>
            ))}
          </Select>
        </FormControl>
      </Stack>
      {comparison && ("reason" in comparison ? (
        <Alert severity="info">行・値の比較不可。{comparison.reason}</Alert>
      ) : (
        <Typography role="status">
          {(key === undefined ? "行順を無視して比較（重複の件数を含む）" : "比較キーで行を対応付け")}
          {" · 左のみ "}{comparison.left.size - comparison.changed} 件
          {" · 右のみ "}{comparison.right.size - comparison.changed} 件
          {" · 変更 "}{comparison.changed} 件
        </Typography>
      ))}
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 2 }}>
        <ResultSide run={left} differences={differences?.left} />
        <ResultSide run={right} differences={differences?.right} />
      </Box>
    </Stack>
  );
}
