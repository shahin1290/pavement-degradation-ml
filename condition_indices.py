"""
Simple bowl indices SCI200 and BCI with condition classes (Saarenketo & Männistö 2024), compared with the
asphalt-strain grades (our layered model and the Trafikverket formula, Eq. 3).

  SCI200 = D0 - D200     upper layers (asphalt + base); D200 interpolated between D130 and D215
  BCI    = D900 - D1200  subgrade
  Classes (µm):  SCI200  Adequate <250, Satisfactory 250-300, Alarming 300-350, Deteriorating >350
                 BCI     Adequate <40,  Satisfactory 40-60,   Alarming 60-80,   Deteriorating >80
  Strain (µε):   Good <100, Adequate 100-200, Satisfactory 200-300, Alarming 300-400, Deteriorating >400
  The indices have no "Good" class, so for comparisons Good and Adequate are merged ("Good/Adequate").
Bowls: corrected to 20 °C (same as the backcalculation). Strain comparisons use usable bowls (fit <= 5 %).

Also: which layer each part of the bowl "sees" = Spearman rank correlation between the index and the backcalculated
moduli, on clean bowls (fit <= 5 %, no modulus at a limit). Shown on the website (Road condition tab, question 3).

Run from the project root:  uv run python condition_indices.py
Writes: data/condition_indices/indices_<region>.csv, summary tables, and the website files
        frontend/public/results/bowl_indices.json (Östergötland) and frontend/public/results/vg/bowl_indices.json
"""
import json
import os
import numpy as np
import pandas as pd

REGIONS = {"Östergötland": ("data/backcalc_rows0-7050_full.csv", "data/strains_all.csv"),
           "Västergötland": ("data/backcalc_vg_full.csv", "data/strains_vg.csv")}
OUT = "data/condition_indices"
C4 = ["Good/Adequate", "Satisfactory", "Alarming", "Deteriorating"]


def classify(v, limits):
    return pd.Categorical(np.select([v < limits[0], v < limits[1], v < limits[2]], C4[:3], C4[3]), C4, ordered=True)


def build(path_bc, path_st):
    d = pd.read_csv(path_bc)
    s = pd.read_csv(path_st)[["row_index", "survey", "asphalt_tension_ue"]]
    d = d.merge(s, on=["row_index", "survey"], how="left")
    d["D200"] = d.D130 + (d.D215 - d.D130) * (200 - 130) / (215 - 130)
    d["SCI200"] = d.D0 - d.D200
    d["BCI"] = d.D900 - d.D1200
    d["eq3"] = 37.4 + 0.988 * d.D0 - 0.553 * d.D200 - 0.502 * d.D600
    d["usable"] = d.poor_fit == 0
    d["at_limit"] = d.at_limit.fillna("").astype(str)
    d["cls_sci"] = classify(d.SCI200, [250, 300, 350])
    d["cls_bci"] = classify(d.BCI, [40, 60, 80])
    d["cls_ours"] = classify(d.asphalt_tension_ue, [200, 300, 400])
    d["cls_eq3"] = classify(d.eq3, [200, 300, 400])
    return d


WEB = {"Östergötland": "frontend/public/results/bowl_indices.json",
       "Västergötland": "frontend/public/results/vg/bowl_indices.json"}
WEB_INDICES = [  # id, name, where on the bowl, formula
    ("SCI200", "SCI200", "near the wheel (0–200 mm)", "D0 − D200"),
    ("BDI", "BDI", "middle (300–600 mm)", "D300 − D600"),
    ("BCI", "BCI", "far (900–1200 mm)", "D900 − D1200"),
    ("D1500", "D1500", "far end (1500 mm)", "D1500"),
]


def web_json(d, path):
    """Small file for the website: correlations with the moduli and the Finnish classes of SCI200 and BCI."""
    clean = d[d.usable & (d.at_limit.fillna("") == "")].copy()
    clean["BDI"] = clean.D300 - clean.D600
    rows = [{"id": i, "name": n, "where": w, "formula": f,
             "corr": {e: round(float(clean[i].corr(clean[e], method="spearman")), 2) for e in ["E1", "E2", "E3", "E4"]}}
            for i, n, w, f in WEB_INDICES]
    u = d[d.usable]
    classes = {k: (u[c].value_counts(normalize=True).reindex(C4).fillna(0) * 100).round(1).to_dict()
               for k, c in [("SCI200", "cls_sci"), ("BCI", "cls_bci")]}
    out = {"n_clean": int(len(clean)), "n_usable": int(len(u)), "rows": rows, "classes": classes,
           "limits": {"SCI200": [250, 300, 350], "BCI": [40, 60, 80]},
           "median": {"SCI200": round(float(u.SCI200.median())), "BCI": round(float(u.BCI.median()))},
           "p99": {"SCI200": round(float(u.SCI200.quantile(0.99))), "BCI": round(float(u.BCI.quantile(0.99)))}}
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)


def agree(a, b):
    ok = a.notna() & b.notna()
    ca, cb = a[ok].cat.codes, b[ok].cat.codes
    return 100 * (ca == cb).mean(), 100 * (abs(ca - cb) <= 1).mean()


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    rows, dist = [], []
    for name, (bc, st) in REGIONS.items():
        d = build(bc, st)
        d[["row_index", "key", "survey", "D0", "D200", "D900", "D1200", "SCI200", "BCI", "eq3", "asphalt_tension_ue",
           "E1", "E2", "E3", "E4", "usable", "cls_sci", "cls_bci", "cls_ours", "cls_eq3"]].to_csv(
            f"{OUT}/indices_{'og' if name.startswith('Ö') else 'vg'}.csv", index=False)
        web_json(d, WEB[name])
        u = d[d.usable]
        for col, lab in [("cls_ours", "Asphalt strain (ours)"), ("cls_eq3", "Asphalt strain (Eq. 3)"),
                         ("cls_sci", "SCI200"), ("cls_bci", "BCI")]:
            p = u[col].value_counts(normalize=True).reindex(C4) * 100
            dist.append({"region": name, "indicator": lab, **p.round(1).to_dict()})
        for a, b, lab in [("cls_ours", "cls_sci", "ours vs SCI200"), ("cls_ours", "cls_eq3", "ours vs Eq. 3"),
                          ("cls_eq3", "cls_sci", "Eq. 3 vs SCI200"), ("cls_ours", "cls_bci", "ours vs BCI")]:
            same, near = agree(u[a], u[b])
            rows.append({"region": name, "pair": lab, "same_class_%": round(same, 1), "within_one_%": round(near, 1)})
        corr = {"region": name,
                "rho strain~SCI200": u[["asphalt_tension_ue", "SCI200"]].corr("spearman").iloc[0, 1],
                "rho strain~Eq3": u[["asphalt_tension_ue", "eq3"]].corr("spearman").iloc[0, 1],
                "rho BCI~Mr4": u[["BCI", "E4"]].corr("spearman").iloc[0, 1],
                "rho SCI200~E1": u[["SCI200", "E1"]].corr("spearman").iloc[0, 1],
                "rho BCI~strain": u[["BCI", "asphalt_tension_ue"]].corr("spearman").iloc[0, 1],
                "n_usable": len(u)}
        rows.append({k: (round(v, 2) if isinstance(v, float) else v) for k, v in corr.items()})
        print(name, "\n", pd.crosstab(u.cls_ours, u.cls_sci, margins=True), "\n")
    pd.DataFrame(dist).to_csv(f"{OUT}/class_distribution.csv", index=False)
    pd.DataFrame(rows).to_csv(f"{OUT}/agreement.csv", index=False)
    print(pd.DataFrame(dist).to_string(index=False)); print(); print(pd.DataFrame(rows).to_string(index=False))
