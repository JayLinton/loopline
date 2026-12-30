use std::fs::File;
use std::io::{BufWriter, Write};

fn write_rows(mut out: impl Write, rows: &[Vec<String>]) -> std::io::Result<()> {
    out.write_all(b"\xef\xbb\xbf")?;
    for row in rows {
        for (index, value) in row.iter().enumerate() {
            if index > 0 {
                out.write_all(b",")?;
            }
            out.write_all(b"\"")?;
            // Treat model output as text when opened in spreadsheet software.
            if value.trim_start().starts_with(['=', '+', '-', '@']) {
                out.write_all(b"'")?;
            }
            out.write_all(value.replace('"', "\"\"").as_bytes())?;
            out.write_all(b"\"")?;
        }
        out.write_all(b"\r\n")?;
    }
    out.flush()
}

#[tauri::command]
pub async fn save_csv(rows: Vec<Vec<String>>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(path) = rfd::FileDialog::new()
            .add_filter("CSV", &["csv"])
            .set_file_name("Loopline.csv")
            .save_file()
        else {
            return Ok(false);
        };
        let file = File::options()
            .write(true)
            .create_new(true)
            .open(path.with_extension("csv"))
            .map_err(|_| "请使用新的文件名，并确认目录可写".to_string())?;
        write_rows(BufWriter::new(file), &rows).map_err(|_| "写入表格失败".to_string())?;
        Ok(true)
    })
    .await
    .map_err(|_| "导出失败".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn handles_unicode_quotes_and_formulas() {
        let mut out = vec![];
        write_rows(&mut out, &[vec!["甲,\n\"乙\"".into(), " =2+2".into()]]).unwrap();
        assert_eq!(
            String::from_utf8(out).unwrap(),
            "\u{feff}\"甲,\n\"\"乙\"\"\",\"' =2+2\"\r\n"
        );
    }
}
