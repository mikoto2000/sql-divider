import { Button, FormControlLabel, Grid, Radio, RadioGroup, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { Parameter, ParameterPattern } from "../types";
import { addExtractedParameters, type ParameterOccurrence } from "../utils";

type ParametersProps = {
  parameters: Parameter[],
  parameterPattern: ParameterPattern,
  occurrences: ParameterOccurrence[],
  onParametersChange: (newParameters: Parameter[]) => void,
  onParameterPatternChange: (newParameterPattern: ParameterPattern) => void,
};

export const Parameters: React.FC<ParametersProps> = ({
  parameters,
  parameterPattern,
  occurrences,
  onParametersChange,
  onParameterPatternChange,
}) => {
  const [extraction, setExtraction] = useState<{ source: ParameterOccurrence[], message: string } | null>(null);

  const setParameters = (newParameters: Parameter[]) => {
    setExtraction(null);
    onParametersChange(newParameters);
  };

  const createParameterRow = (index: number, parameter: Parameter) => {
    return (
      <>
        <Grid
          key={index + "_name"}
          xs={5}
        >
          <TextField
            value={parameter.name}
            inputProps={{ "aria-label": `Parameter name ${index + 1}` }}
            sx={{ width: "100%" }}
            onChange={(e) => {
              const newName = e.currentTarget.value;
              setParameters(parameters.map((row, i) => i === index ? { ...row, name: newName } : row));
            }}
          >
          </TextField>
        </Grid>
        <Grid
          key={index + "_value"}
          xs={5}
        >
          <TextField
            value={parameter.value}
            inputProps={{ "aria-label": `Parameter value ${index + 1}` }}
            sx={{ width: "100%" }}
            onChange={(e) => {
              const newValue = e.currentTarget.value;
              setParameters(parameters.map((row, i) => i === index ? { ...row, value: newValue } : row));
            }}
          >
          </TextField>
        </Grid>
        <Grid
          key={index + "_button"}
          xs={2}
        >
          <Button
            variant="contained"
            color="error"
            sx={{ width: "100%", height: "100%" }}
            onClick={() => {
              setParameters(parameters.filter((_, i) => i !== index));
            }}
          >
            削除
          </Button>
        </Grid>
      </>
    );
  }


  return (
    <>
      <Typography>Parameters:</Typography>
      <RadioGroup
        row
        value={parameterPattern}
        onChange={(e) => {
          setExtraction(null);
          onParameterPatternChange(e.currentTarget.value as ParameterPattern);
        }}
      >
        <FormControlLabel value="mybatis" control={<Radio />} label="MyBatis(#{name})" />
        <FormControlLabel value="jpa" control={<Radio />} label="JPA(:name)" />
        <FormControlLabel value="dapper" control={<Radio />} label="Dapper(@name)" />
        <FormControlLabel value="log" control={<Radio />} label="log($N)" />
      </RadioGroup>
      <Grid container className="parameter-header">
        <Grid xs={5}>name</Grid>
        <Grid xs={5}>value</Grid>
        <Grid xs={2} />
      </Grid>
      <Grid container className="parameter">
        {parameters.map((e, i) => <Grid container key={i} xs={12}>{createParameterRow(i, e)}</Grid>)}
      </Grid>
      <Stack direction="row" spacing={1} justifyContent="flex-end" className="parameter-control">
        <Button
          variant="outlined"
          onClick={() => {
            const result = addExtractedParameters(parameters, occurrences);
            onParametersChange(result.parameters);
            let message: string;
            const { added, found } = result;
            if (added > 0) {
              message = `${added} 件追加しました`;
            } else {
              message = found ? "該当するパラメーターは登録済みです" : "抽出できるパラメーターがありません";
            }
            setExtraction({ source: occurrences, message });
          }}
        >
          SQL から抽出
        </Button>
        <Button
          variant="contained"
          sx={{ minHeight: "4em", minWidth: "16.67%" }}
          onClick={() => setParameters([...parameters, { name: "", value: "" }])}
        >
          追加
        </Button>
      </Stack>
      <Typography role="status">{extraction?.source === occurrences ? extraction.message : ""}</Typography>
    </>
  )
}
