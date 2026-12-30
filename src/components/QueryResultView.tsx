import { Alert, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { Cell, QueryResult, ResultRows } from "../types";
import { RowDifference, rowMatchesColumns } from "../resultComparison";

import ArrowCircleUpIcon from '@mui/icons-material/ArrowCircleUp';

function displayCell(cell: Cell | null | undefined) {
  if (cell == null) return <em>欠損</em>;
  if (cell.kind === "null") return <em>SQL NULL</em>;
  if (cell.kind === "unavailable") return <em>取得不能</em>;
  if (cell.value === "") return <em>空文字</em>;
  return cell.value;
}

function ResultTable({ result, differences, showTypes }: {
  result: ResultRows,
  differences?: Map<number, RowDifference>,
  showTypes?: boolean,
}) {
  const columns = [...result.columns].sort((a, b) => a.ordinal - b.ordinal);
  if (!columns.length && !result.rows.some((row) => row.length)) return <Typography>列情報未取得</Typography>;

  return (
    <TableContainer component={Paper} sx={showTypes ? { maxHeight: "60vh" } : undefined}>
      <Table size="small" stickyHeader={showTypes}>
        <TableHead>
          <TableRow>
            {differences && <TableCell>行差分</TableCell>}
            {columns.map((column) => (
              <TableCell key={column.ordinal}>
                {column.name}
                {showTypes && <Typography component="div" variant="caption">{column.typeName}</Typography>}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {result.rows.map((row, index) => {
            if (!rowMatchesColumns(row, columns)) {
              const width = Math.max(columns.length, row.length);
              return (
                <TableRow key={index}>
                  <TableCell colSpan={Math.max(1, columns.length + Number(Boolean(differences)))}>
                    <Typography variant="body2">列構成を確認できない行</Typography>
                    {Array.from({ length: width }, (_, position) => (
                      <Typography key={position} variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                        列 {position + 1} · {displayCell(row[position])}
                      </Typography>
                    ))}
                  </TableCell>
                </TableRow>
              );
            }
            const difference = differences?.get(index);
            return (
              <TableRow key={index} selected={difference === "only"}>
                {differences && <TableCell>{difference === "only" ? "この側のみ" : difference ? "変更" : ""}</TableCell>}
                {columns.map(({ ordinal }) => (
                  <TableCell key={ordinal} sx={{ whiteSpace: "pre-wrap" }}>
                    {Array.isArray(difference) && difference.includes(ordinal) && (
                      <Typography component="span" color="warning.main" fontWeight="bold">変更 · </Typography>
                    )}
                    {displayCell(row[ordinal])}
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function ResultTables({ result, differences, showTypes = false }: {
  result: QueryResult,
  differences?: Map<number, RowDifference>,
  showTypes?: boolean,
}) {
  const additional = result.additionalRowGroups ?? [];
  if (!additional.length) return <ResultTable result={result} differences={differences} showTypes={showTypes} />;
  return (
    <Stack spacing={1}>
      <Alert severity="info">列構成が異なる行を分けて表示しています。</Alert>
      {[result, ...additional].map((group, index) => (
        <ResultTable key={index} result={group} showTypes />
      ))}
    </Stack>
  );
}

export function QueryResultView({ result }: { result: QueryResult | null }) {
  return (
    <>
      <Typography>Result:</Typography>
      {result ? <ResultTables result={result} /> : <>結果無し</>}

      {/* トップに戻るボタン */}
      <ArrowCircleUpIcon
        color="secondary"
        sx={{
          position: "fixed",
          fontSize: "2.5em",
          right: "0.5em",
          bottom: "0.5em",
          cursor: "pointer"
        }}
        onClick={() => {
          window.scroll({
            top: 0,
          });
        }}
      />

    </>
  )
}
