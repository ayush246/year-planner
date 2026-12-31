// No console window next to the app
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    year_planner::run()
}
