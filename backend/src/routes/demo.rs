use axum::Json;

use crate::demo_data;
use crate::schemas::DemoScenarioList;

pub async fn scenarios() -> Json<DemoScenarioList> {
    Json(DemoScenarioList {
        items: demo_data::scenarios(),
    })
}
