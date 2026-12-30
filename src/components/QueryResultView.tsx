import { Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { Cell, QueryResult } from "../types";
import { RowDifference } from "../resultComparison";

import ArrowCircleUpIcon from '@mui/icons-material/ArrowCircleUp';

function displayCell(cell: Cell) {
  if (cell.kind === "null") return <em>SQL NULL</em>;
  if (cell.kind === "unavailable") return <em>取得不能</em>;
  if (cell.value === "") return <em>空文字</em>;
  return cell.value;
}

export function ResultTable({ result, differences, showTypes = false }: {
  result: QueryResult,
  differences?: Map<number, RowDifference>,
  showTypes?: boolean,
}) {
  const columns = [...result.columns].sort((a, b) => a.ordinal - b.ordinal);
  if (!columns.length) return <Typography>列情報未取得</Typography>;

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

export function QueryResultView({ result }: { result: QueryResult | null }) {
  return (
    <>
      <Typography>Result:</Typography>
      {result ? <ResultTable result={result} /> : <>結果無し</>}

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
