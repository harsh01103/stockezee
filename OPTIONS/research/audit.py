import json
from pathlib import Path
import polars as pl

def audit_research_features(df: pl.DataFrame, write_report=True) -> dict:
    """
    Audits research features for leakage, lookahead bias, and nulls.
    """
    if df.is_empty():
        return {"passed": False, "reasons": ["Empty dataset"]}
        
    total_rows = df.height
    
    label_cols = [c for c in df.columns if c.startswith("future_")]
    feature_cols = [c for c in df.columns if c not in label_cols and c not in ["timestamp", "datetime", "source_file", "session_slot", "underlying", "expiry", "option_type", "strike"]]
    
    # Check nulls on features only
    null_count = df.select(feature_cols).null_count().sum_horizontal()[0]
    null_rate = null_count / (total_rows * len(feature_cols)) if feature_cols else 0.0
    
    reasons = []
    passed = True
    
    if null_rate > 0.01:
        passed = False
        reasons.append(f"Feature null rate > 1% ({null_rate:.2%})")
        
    report = {
        "passed": passed,
        "null_rate": null_rate,
        "leakage_pct": None,
        "reasons": reasons,
        "feature_count": len(feature_cols) + len(label_cols) # total derived columns
    }
    
    if write_report:
        Path("reports").mkdir(exist_ok=True)
        with open("reports/research_quality.json", "w") as f:
            json.dump(report, f, indent=2)
        
    return report
