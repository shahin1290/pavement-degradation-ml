"""
Data files for the Digital Twin page (frontend/public/twin/<region>/).

For every road section: every 20 m point with its layers, soil, heavy traffic and, per survey, the temperature-corrected
deflection bowl, the backcalculated moduli (E1, Mr2, Mr3, Mr4 = columns E1-E4), fit, limit flags, asphalt and subgrade
strain, Trafikverket strain, condition grade and rain; plus 500 m cells per survey for the road strip.

Reads (data/): backcalc_rows0-7050_full.csv + strains_all.csv + Östergötland Excel,
               backcalc_vg_full.csv + strains_vg.csv + Västergötland Excel
Writes: frontend/public/twin/og|vg/index.json and roads/<section>.json

Run from the project root:  uv run python make_twin_data.py
"""
import json
import os

import numpy as np
import pandas as pd

REGIONS = {
    "og": ("Östergötland", "data/backcalc_rows0-7050_full.csv", "data/strains_all.csv",
           "data/Uttag_temp_korr 20m_Östergötland_260910.xlsx"),
    "vg": ("Västergötland", "data/backcalc_vg_full.csv", "data/strains_vg.csv",
           "data/Uttag_temp_korr 20m_Västergötland_260910.xlsx"),
}
OUT = "frontend/public/twin"
DEFL = ["D0", "D130", "D215", "D300", "D450", "D600", "D900", "D1200", "D1500"]
GRADES = ["Good", "Adequate", "Satisfactory", "Alarming", "Deteriorating"]
LIMITS = [100, 200, 300, 400]                  # asphalt strain (µε), Saarenketo & Männistö 2024
CELL_KM = 0.5


def grade(v):
    return None if v is None or pd.isna(v) else GRADES[int(np.searchsorted(LIMITS, v, side="right"))]


def r(v, d=0):
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return None
    return int(round(v)) if d == 0 else round(float(v), d)


def build(rid, name, bc_path, st_path, xl_path):
    b = pd.read_csv(bc_path)
    s = pd.read_csv(st_path)[["row_index", "survey", "asphalt_tension_ue", "subgrade_compression_ue"]]
    d = b.merge(s, on=["row_index", "survey"], how="left")
    x = pd.read_excel(xl_path, sheet_name="Uttag_temp_korr")
    x["row_index"] = np.arange(len(x))
    rain = x.melt(id_vars="row_index", value_vars=[f"Medelförtsd_{k}_PCIP_14_DAYS" for k in (1, 2, 3, 4)],
                  var_name="c", value_name="rain_mm")
    rain["survey"] = rain.c.str.extract(r"_(\d)_")[0].astype(int)
    d = d.merge(rain[["row_index", "survey", "rain_mm"]], on=["row_index", "survey"], how="left")
    loc = x[["row_index", "Förstaförsoil_GJ2_tx", "Medelförpmsv4_TAADT"]].rename(
        columns={"Förstaförsoil_GJ2_tx": "soil", "Medelförpmsv4_TAADT": "heavy"})
    d = d.merge(loc, on="row_index", how="left")

    d["section"] = d.key.str.extract(r"^(.*)D\d+$")[0]
    d["road"] = d.key.str.extract(r"V([^D]+)D")[0]
    d["km"] = d.key.str.extract(r"D(\d+)$")[0].astype(float) / 1000
    d["usable"] = d.poor_fit == 0
    d["at_limit"] = d.at_limit.fillna("").astype(str)
    d["D200"] = d.D130 + (d.D215 - d.D130) * (200 - 130) / (215 - 130)
    d["eq3"] = 37.4 + 0.988 * d.D0 - 0.553 * d.D200 - 0.502 * d.D600
    dates = d.groupby("survey").survey_date.agg(lambda v: v.mode().iat[0])
    surveys = {int(k): pd.to_datetime(v).strftime("%b %Y") for k, v in dates.items()}

    out = os.path.join(OUT, rid)
    os.makedirs(os.path.join(out, "roads"), exist_ok=True)
    index_roads = []
    for sec, g in d.groupby("section"):
        g = g.sort_values(["km", "survey"])
        fid = sec.replace(".", "_")
        # points
        points = []
        for (ri, key), p in g.groupby(["row_index", "key"], sort=False):
            f = p.iloc[0]
            pt = {"key": key, "km": round(float(f.km), 3), "thk": [r(f.thk1_mm), r(f.thk2_mm), r(f.thk3_mm)],
                  "soil": None if pd.isna(f.soil) else str(f.soil), "heavy": r(f.heavy), "s": {}}
            for q in p.itertuples():
                pt["s"][int(q.survey)] = {
                    "E": [r(q.E1), r(q.E2), r(q.E3), r(q.E4)], "D": [r(getattr(q, c), 1) for c in DEFL],
                    "rms": r(q.rms_pct, 2), "ok": bool(q.usable), "lim": q.at_limit, "T": r(q.asphalt_temp_C, 1),
                    "rain": r(q.rain_mm), "ours": r(q.asphalt_tension_ue) if q.usable else None,
                    "sub": r(q.subgrade_compression_ue) if q.usable else None, "eq3": r(q.eq3),
                    "grade": grade(q.asphalt_tension_ue) if q.usable else None}
            points.append(pt)
        # 500 m cells per survey
        g = g.assign(cell=(g.km // CELL_KM) * CELL_KM)
        cells = {}
        for sv, gs in g.groupby("survey"):
            rows = []
            for c, gc in gs.groupby("cell"):
                u = gc[gc.usable & gc.asphalt_tension_ue.notna()]
                med = float(u.asphalt_tension_ue.median()) if len(u) else None
                rows.append({"km": round(float(c), 1), "n": int(len(gc)), "used": int(len(u)),
                             "strain": r(med), "grade": grade(med),
                             "uncertain": round(float((u.at_limit != "").mean()), 2) if len(u) else None})
            cells[int(sv)] = rows
        road = {"id": fid, "section": sec, "road": str(g.road.iloc[0]), "km_from": round(float(g.km.min()), 2),
                "km_to": round(float(g.km.max()), 2), "points": points, "cells": cells}
        with open(os.path.join(out, "roads", f"{fid}.json"), "w", encoding="utf-8") as fh:
            json.dump(road, fh, ensure_ascii=False, separators=(",", ":"))
        u = g[g.usable & g.asphalt_tension_ue.notna()]
        index_roads.append({"id": fid, "section": sec, "road": road["road"], "km_from": road["km_from"],
                            "km_to": road["km_to"], "locations": len(points),
                            "median_strain": r(u.asphalt_tension_ue.median()) if len(u) else None,
                            "alarming_pct": round(100 * float((u.asphalt_tension_ue >= 300).mean()), 1) if len(u) else None})
    index_roads.sort(key=lambda z: -z["locations"])
    with open(os.path.join(out, "index.json"), "w", encoding="utf-8") as fh:
        json.dump({"region": name, "surveys": surveys, "grades": GRADES, "limits": LIMITS, "cell_km": CELL_KM,
                   "load": "50 kN wheel, 800 kPa", "roads": index_roads}, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{name}: {len(index_roads)} road sections, {d.row_index.nunique():,} locations -> {out}/")


if __name__ == "__main__":
    for rid, args in REGIONS.items():
        build(rid, *args)
