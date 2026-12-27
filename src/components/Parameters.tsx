import { Button, FormControlLabel, Grid, Radio, RadioGroup, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { Parameter, ParameterPattern } from "../types";

type ParametersProps = {
  parameters: Parameter[],
  parameterPattern: ParameterPattern,
  onParametersChange: (newParameters: Parameter[]) => void,
  onParameterPatternChange: (newParameterPattern: ParameterPattern) => void,
  onExtract: () => { added: number, found: boolean },
};

export const Parameters: React.FC<ParametersProps> = ({
  parameters,
  parameterPattern,
  onParametersChange,
  onParameterPatternChange,
  onExtract,
}) => {
  const [extractionMessage, setExtractionMessage] = useState("");

  const setParameters = (newParameters: Parameter[]) => {
    setExtractionMessage("");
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
          setExtractionMessage("");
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
            const { added, found } = onExtract();
            if (added > 0) {
              setExtractionMessage(`${added} 件追加しました`);
            } else {
              setExtractionMessage(found ? "該当するパラメーターは登録済みです" : "抽出できるパラメーターがありません");
            }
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
      <Typography role="status">{extractionMessage}</Typography>
    </>
  )
}
