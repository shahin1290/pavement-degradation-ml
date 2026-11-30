# Project notes — ML prediction of pavement layer moduli from TSD

_Last updated: 29 Nov 2026. Start every new Claude chat with: "Read PROJECT_NOTES.md in my repo."_

## 1. Goal (one paragraph)
Predict the layer moduli **E1 (asphalt), Mr2 (base), Mr3 (subbase), Mr4 (subgrade)** directly from a
TSD deflection bowl + layer thicknesses, instead of slow backcalculation (ERAPave). Training labels
are our own backcalculated moduli from **Östergötland + Västergötland** TSD data, corrected to 20 °C.
The model is a building block for a **digital twin** of the road network (Trafikverket / VTI, project sheet WP0–WP4);
a first twin page is now on the website (section 7).
Extra contribution beyond "ML backcalculation": **a reliability check + calibrated ranges**.
Supervisor: Prof. Sigurdur Erlingsson (VTI).

User preferences: simple English, simple attractive UI, one-line git commit messages.

**Names:** the website shows E1, Mr2, Mr3, Mr4 (E = elastic modulus of the asphalt, Mr = resilient modulus of the
granular layers and subgrade, as on the project poster). Code, data columns and the model keep the keys
**E1–E4** (E2 = Mr2, E3 = Mr3, E4 = Mr4). Display names: `frontend/src/services/layers.js`.

## 2. Data
| Item | Östergötland | Västergötland |
|---|---|---|
| Locations × surveys | 7,047 × 4 = **28,188 bowls** | 8,641 × 4 = **34,564 bowls** |
| Surveys | 1 = Aug 2022, 2 = Sep 2023, 3 = May 2024, 4 = Sep 2024 | same |
| Usable (fit RMS ≤ 5 %) | 26,048 (92.4 %) | 28,057 (81.2 %) |
| Usable but a modulus at a limit | 24.4 % of usable | **56.7 %** of usable |
| Clean (usable, no limit) | 19,681 (70 % of all) | 12,154 (35 % of all) |
| Excel | `data/Uttag_temp_korr 20m_Östergötland_260910.xlsx` | `data/Uttag_temp_korr 20m_Västergötland_260910.xlsx` |
| Backcalculation | `data/backcalc_rows0-7050_full.csv` | `data/backcalc_vg_full.csv` |
| Strains | `data/strains_all.csv` | `data/strains_vg.csv` |

- Model inputs: D0, D130, D215, D300, D450, D600, D900, D1200, D1500 (log) + thk1_mm, thk2_mm, thk3_mm.
- Other columns used in the analyses: soil type under the road, heavy traffic, ditch depth, 14-day rain per survey.
- No layer **materials** in the data (only thicknesses). Finland data has no thicknesses → not usable.
- Limits hit most often: Östergötland E2_min, E1_max, E3_min; Västergötland **E3_min, E1_max**, E2_max/min.
- Why Västergötland is worse: many thin roads where the 4-layer model cannot separate the layers (see the
  Notes tab on the website).
- Excels for the professor (original data + bowls corrected to 20 °C + moduli): `data/Claude outputs/`.

## 3. Backcalculation (our own, matches ERAPave)
- 4-layer linear elastic (MLET, Hankel transform), bounded least squares in log space.
- Load **50 kN per wheel** (ERAPave 100 kN axle), contact pressure 800 kPa; Poisson 0.35/0.35/0.35/0.40.
- **Limits in use ("compromise" set, MPa):** E1 1,500–10,000 · Mr2 100–1,000 · Mr3 50–1,000 · Mr4 30–2,000
  (`ml/config.py` `MODULUS_LIMITS`). A modulus stuck at a limit is flagged in column `at_limit` (e.g. `E3_min;E1_max`).
- Scripts: `backcalc.py`, `lsolver.py`, `export.py` (folder `bc/`); backend copy `backend/app/services/backcalc.py`.
- The ML Model page also runs this solver next to the ML prediction (BackcalcPanel). The ERAPave check panel was removed.

### Temperature correction to 20 °C
- Park et al. (2002) type equation with own-data coefficients:
  Östergötland **C0 = 2.45E-05, A = −8.24E-08**; Västergötland **C0 = 3.12E-05, A = −1.01E-07**.
- All 9 deflections are corrected, so the moduli and the model are at 20 °C.
- Old run before the correction: `data/before_tempcorr/`. Scripts: `correct_excel.py`, chart `fig_E1_vs_temp.py`.

### Why limits (earlier finding, Östergötland, old limits)
Without limits many bowls still fit well but give **physically unrealistic** moduli, because layers trade off
(**non-uniqueness**). With the old limits, 37 % of bowls were unrealistic without limits.
- Example row 2437 S3 (road 131): no limits 5,429/21/80,072/87 (RMS 1.1 %) vs limits 4,530/100/66/225 (RMS 1.5 %).
- Limits never improve the fit; they pick the realistic answer among answers that fit within the noise.
- Wording: "ambiguous bowls" (limit-dependent), not "errors".
- File: `data/backcalc_full_with_vs_without_limits.csv`.

### Validation against ELMOD (Oct 2026)
6 bowls compared: our solver finds the same solution type as ELMOD in all 6. ELMOD gives impossible asphalt
moduli (11,000–77,000 MPa) for stiff-asphalt bowls without warning → supports limits + a reliability flag.
Road 796: the realistic answer fits clearly worse → probably a bound layer missing from the database.
Tool: `f25_from_case.py ROW SURVEY PREFIX`.

## 4. ML model (modulus prediction)
- `HistGradientBoostingRegressor` (max_iter 600, lr 0.05), one per modulus, trained on log(E).
- **One combined model on both regions**: `uv run python -m ml.train_combined`
  → `artifacts_combined/model.pkl`, `metrics.json`, `test_metrics_per_region.csv`.
  Copy `artifacts_combined/model.pkl` to `artifacts/model.pkl` for the website (done).
- Bowls with a modulus at a limit are left out of training (default; `--keep-at-limit` keeps them).
- Split per region by road stretch (blocks of 100 rows ≈ 2 km), test 20 %; the 20 ERAPave holdout cases are removed.
- **Median error on unseen stretches, clean test bowls:**

  | Tested on | E1 | Mr2 | Mr3 | Mr4 |
  |---|---|---|---|---|
  | Östergötland (4,225 bowls) | 6.2 % | 8.2 % | 5.0 % | 1.7 % |
  | Västergötland (1,823 bowls) | 9.0 % | 11.0 % | 5.2 % | 1.7 % |
  | Both (6,048 bowls) | 6.8 % | 8.8 % | 5.1 % | 1.7 % |

  On all usable test bowls (incl. at-limit) Västergötland is much worse (E1 14 %, Mr2 17 %), because the
  at-limit labels are not true values.
- `train.py` (old pipeline, Östergötland only) is kept but no longer used for the website.
- ML vs backcalculation: speed, plus one stable answer for similar bowls; for rare bowls (thin roads, unusual
  structures) the solver is more trustworthy.

## 5. Reliability module
- `ml/reliability.py`, run `uv run python train_reliability.py` → `artifacts/reliability.pkl` (~10 MB, in .gitignore).
- **Trained on both regions.** Label = **poor fit or at a limit**. (The old label "unrealistic without limits" only
  exists for Östergötland; there it covers 100 % of the unrealistic bowls, and 90 % of the flagged bowls are unrealistic.)
- Classifier: HGB + isotonic calibration. **AUC 0.957 (Östergötland), 0.977 (Västergötland).**
- Ranges: quantile HGB (10 % / 90 %) + conformal widening, target 80 %; test coverage about **80–84 %**.
- UI levels: < 20 % "✓ Trustworthy", 20–50 % "◐ Use with some care", ≥ 50 % "⚠ Use with caution".
- Must be trained with the same scikit-learn version as Cloud Run (1.9.0).

## 6. Road condition (strain) and road factors
- Critical strains with the same layered elastic model: asphalt tension and subgrade compression
  (`strain/calc_strains_all.py`, `strain/strain_analysis.py`, backend `services/strain.py`). Also the Trafikverket
  equation ε = 37.4 + 0.988·D0 − 0.553·D200 − 0.502·D600.
- **Grades** from asphalt strain, Finnish limits (Saarenketo & Männistö 2024): 100/200/300/400 µε →
  Good / Adequate / Satisfactory / Alarming / Deteriorating. The website shows **cracking risk with grades only**
  (no damage index in this iteration).
- Median asphalt strain: Östergötland 269 µε, Västergötland 221 µε.
- **Soil & road factors** (`soil_effect.py`): A = main model, B = within the same road, C = without limit values;
  a finding is "robust" when it holds in A, B and C. Glacial clay is the softest soil (the reference).
  Soil lies under the subgrade, so it mainly goes together with Mr3/Mr4, not the asphalt.
- **Moisture** (`moisture_effect.py`): Mr4 about 50 % lower in the wettest survey; E1 unchanged.
- **Rain**: only one value per region per survey, so its effect cannot be separated from the survey date
  (explained in the Notes tab).

## 7. App and deployment
- **Backend**: FastAPI `backend.app.main:app`. Routes: `GET /api/model-info`, `POST /api/predict`
  (ML moduli + reliability + backcalculation + strains), `POST /api/twin/whatif`.
  Services: `predictor.py`, `backcalc.py`, `strain.py`, `twin.py`; schemas in `models/schemas.py`.
- **Hosting**: Google Cloud Run, service `pavement-api`, region `europe-north1`, project `pavement-moduli`,
  URL `https://pavement-api-1061126389150.europe-north1.run.app`. `Dockerfile` copies `artifacts/model.pkl` +
  `artifacts/reliability.pkl`; `requirements-cloudrun.txt` has **scikit-learn==1.9.0** (must match the pickles).
  Deploy: `gcloud run deploy pavement-api --source . --region europe-north1 --allow-unauthenticated`
  (see `DEPLOY_CLOUD_RUN.md`).
- **Frontend**: React + MUI + recharts (Vite) on Vercel. `api.js` → `PRODUCTION_API` points to Cloud Run.
  Pages: 🎯 Project Overview → 🗺️ Roadmap → 📋 Input Data → 🧮 Backcalculation → 🤖 ML Model → 🛰️ Digital Twin.
- **Backcalculation page**: region switch Östergötland / Västergötland; tabs: Backcalculated cases, How the data
  was built, Temperature correction, Road profiles, Road factors soil & moisture, Road condition (with a
  filterable table), Notes. Data in `frontend/public/results/` (Östergötland) and `results/vg/`.
- **Digital Twin page**: road strip (500 m cells per survey, coloured by grade), x-ray of one 20 m point (layers,
  moduli, soil, bowl), history over the 4 surveys, and "Try a repair" (overlay only, before → after strain and grade).
  Kept simple on purpose; the backend `/api/twin/whatif` still accepts wheel load, Mr2 and `subgrade_factor` for later. Data: `frontend/public/twin/og|vg/` (~13 MB) built by `make_twin_data.py`.
  **If the backcalculation data changes, rebuild the twin data:** `uv run python make_twin_data.py`.
- Repo: `github.com/shahin1290/pavement-degradation-ml`. Large files (pkl, big CSV) not in Git.

## 8. Open next steps
- [ ] Discuss with the professor: Västergötland thin roads (56.7 % at a limit) — 3-layer model or fixed layers?
- [ ] Ask VTI: layer materials, thickness source for road 796, TSD calibration 2023 vs 2024, rain per location.
- [ ] Thesis notebooks: reliability (calibration + coverage plots, SHAP), non-uniqueness (RMS vs fixed Mr3, row 427),
      moisture effect.
- [ ] Digital twin next: condition forecast over time, link to maintenance plans, map view.
- [ ] New ERAPave check of the 20 holdout cases with the combined model.
- [ ] Optional: merge base + subbase (3 layers), or fix E1 from temperature, to reduce ambiguity.
- [ ] Fix git user.email config on the laptop.

## 9. Rebuild from scratch
```bash
# Models
uv run python -m ml.train_combined          # combined model -> artifacts_combined/ (copy model.pkl to artifacts/)
uv run python train_reliability.py          # artifacts/reliability.pkl (both regions)

# Website data, Östergötland
uv run python make_results_data.py
uv run python soil_effect.py --excel "data/Uttag_temp_korr 20m_Östergötland_260910.xlsx"
uv run python strain/strain_analysis.py --excel "data/Uttag_temp_korr 20m_Östergötland_260910.xlsx"
uv run python moisture_effect.py

# Website data, Västergötland (full commands in the header of make_results_vg.py)
uv run python make_results_vg.py
uv run python soil_effect.py --backcalc data/backcalc_vg_full.csv --excel "data/Uttag_temp_korr 20m_Västergötland_260910.xlsx" --json frontend/public/results/vg/soil_effect.json --outdir data/soil_effect_vg
uv run python strain/strain_analysis.py --strains data/strains_vg.csv --backcalc data/backcalc_vg_full.csv --excel "data/Uttag_temp_korr 20m_Västergötland_260910.xlsx" --out data/strain_analysis_vg --json frontend/public/results/vg/strain_condition.json

# Digital Twin data (rerun whenever the backcalculation data changes)
uv run python make_twin_data.py

# Deploy the backend
gcloud run deploy pavement-api --source . --region europe-north1 --allow-unauthenticated
```
