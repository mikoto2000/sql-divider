use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct Column {
    pub ordinal: usize,
    pub name: String,
    #[serde(rename = "typeName")]
    pub type_name: String,
}

impl Column {
    pub fn from_sqlx(column: &impl sqlx::Column) -> Self {
        use sqlx::TypeInfo;
        Self {
            ordinal: column.ordinal(),
            name: column.name().into(),
            type_name: column.type_info().name().into(),
        }
    }
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(tag = "kind", content = "value", rename_all = "camelCase")]
pub enum Cell {
    Value(String),
    Null,
    Unavailable,
}

impl Cell {
    pub fn from_decoded<T: ToString>(decoded: Result<T, sqlx::Error>) -> Self {
        match decoded {
            Ok(value) => Self::Value(value.to_string()),
            Err(_) => Self::Unavailable,
        }
    }
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
pub struct RowGroup {
    pub columns: Vec<Column>,
    pub rows: Vec<Vec<Cell>>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct QueryRows {
    #[serde(flatten)]
    pub first: RowGroup,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub additional_row_groups: Vec<RowGroup>,
}

impl QueryRows {
    pub fn from_rows<R: sqlx::Row>(
        rows: &[R],
        decode_cell: impl Fn(&R, &<R::Database as sqlx::Database>::Column) -> Cell,
    ) -> Self {
        use sqlx::{Column as _, TypeInfo as _};

        let mut groups: Vec<RowGroup> = Vec::new();
        for row in rows {
            let columns = row.columns();
            let same_columns = groups.last().is_some_and(|group| {
                group.columns.len() == columns.len()
                    && group.columns.iter().zip(columns).all(|(saved, actual)| {
                        saved.ordinal == actual.ordinal()
                            && saved.name == actual.name()
                            && saved.type_name == actual.type_info().name()
                    })
            });
            if !same_columns {
                groups.push(RowGroup {
                    columns: columns.iter().map(Column::from_sqlx).collect(),
                    rows: Vec::new(),
                });
            }
            groups.last_mut().expect("each row has a group").rows.push(
                columns
                    .iter()
                    .map(|column| decode_cell(row, column))
                    .collect(),
            );
        }
        let mut groups = groups.into_iter();
        Self {
            first: groups.next().unwrap_or_default(),
            additional_row_groups: groups.collect(),
        }
    }
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct QueryResult {
    pub db_type: String,
    #[serde(flatten)]
    pub result: QueryRows,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct Parameter {
    pub name: String,
    pub value: String,
}
