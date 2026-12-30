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

pub type QueryRows = (Vec<Column>, Vec<Vec<Cell>>);

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct QueryResult {
    pub db_type: String,
    pub columns: Vec<Column>,
    pub rows: Vec<Vec<Cell>>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct Parameter {
    pub name: String,
    pub value: String,
}
