"""What-if scenarios for the Digital Twin page.

Takes one road point (layer thicknesses and moduli E1, Mr2, Mr3, Mr4) and recalculates the critical strains, the
cracking grade and the surface deflection bowl after a change:
  - wheel load (contact pressure 800 kPa, so a heavier wheel has a larger contact area)
  - extra asphalt (overlay) on top, with the same asphalt modulus
  - subgrade factor (e.g. 0.5 = wet season with half the subgrade stiffness; an assumption from the survey comparison)
  - base modulus (Mr2) set to another value
Same layered elastic model as the backcalculation and the strain calculation (checked against ERAPave).
"""
from backend.app.services import strain as strain_service
from backend.app.services import backcalc as backcalc_service

DEFAULT_LOAD_KN = 50.0


def _state(E, thk, wheel_kn):
    ten, com = strain_service.critical_strains(E, thk, wheel_kn=wheel_kn)
    h = [t / 1000 for t in thk]
    bowl = backcalc_service.bowl(E, h, wheel_kn=wheel_kn) if wheel_kn != DEFAULT_LOAD_KN else backcalc_service.bowl(E, h)
    return {
        "E_MPa": [round(float(e)) for e in E],
        "thk_mm": [round(float(t)) for t in thk],
        "wheel_kN": wheel_kn,
        "asphalt_tension_ue": round(ten, 1),
        "subgrade_compression_ue": round(com, 1),
        "grade": strain_service.grade(ten),
        "bowl_um": [round(float(v), 1) for v in bowl],
    }


def whatif(thk_mm, E_mpa, wheel_kn=DEFAULT_LOAD_KN, overlay_mm=0.0, subgrade_factor=1.0, base_mpa=None):
    thk = [float(t) for t in thk_mm]
    E = [float(e) for e in E_mpa]
    if len(thk) != 3 or len(E) != 4 or min(thk) <= 0 or min(E) <= 0:
        raise ValueError("need 3 positive thicknesses (mm) and 4 positive moduli (MPa)")
    if not (10 <= wheel_kn <= 150) or not (0 <= overlay_mm <= 300) or not (0.1 <= subgrade_factor <= 3):
        raise ValueError("scenario out of range (wheel 10–150 kN, overlay 0–300 mm, subgrade factor 0.1–3)")
    now = _state(E, thk, DEFAULT_LOAD_KN)
    E2 = list(E)
    thk2 = list(thk)
    thk2[0] += overlay_mm
    E2[3] *= subgrade_factor
    if base_mpa:
        E2[1] = float(base_mpa)
    scenario = _state(E2, thk2, float(wheel_kn))
    return {
        "now": now,
        "scenario": scenario,
        "sensors_mm": backcalc_service.SENSORS_MM,
        "grade_limits_ue": strain_service.GRADE_LIMITS,
        "changes": {"wheel_kN": wheel_kn, "overlay_mm": overlay_mm, "subgrade_factor": subgrade_factor,
                    "base_MPa": base_mpa},
    }
