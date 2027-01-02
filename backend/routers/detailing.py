# backend/routers/detailing.py
# Mounted in server.py with prefix="/api/detailing".
import json
from typing import Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from engine.floor_detailing import Floor, Panel, detail_floor
from engine.ga_reader import GAError, find_panels, read_ga
from models.floor_detailing_schemas import FloorDetailingRequest

router = APIRouter()
MAX_BYTES = 20 * 1024 * 1024


@router.post("/read")
def read_general_arrangement(file: UploadFile = File(...), layers: Optional[str] = Form(None), page: Optional[int] = Form(None)):
    """the drawing's lines and the slab panels found on it (layers: JSON list of layer names, or none to let it choose)"""
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=422, detail="The file is over 20 MB. Export only the floor plan you want to detail.")
    try:
        chosen = json.loads(layers) if layers else None
        if chosen is not None and not (isinstance(chosen, list) and all(isinstance(x, str) for x in chosen)):
            raise GAError("The list of layers could not be read.")
        drawing = read_ga(data, file.filename or "", page)
        found = find_panels(drawing, chosen)
    except GAError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"The drawing could not be read: {e}")
    keys = ("kind", "circles", "scale_from", "scale_known", *(("art",) if drawing.get("art") else ("lines", "texts")))
    return {"drawing": {k: drawing[k] for k in keys},
            "pages": drawing.get("pages", []), "page": drawing.get("page", 0), **found}


@router.post("/floor/sync")
def detail_floor_slab(request: FloorDetailingRequest):
    f = request.floor
    panels = [Panel(p.id, p.name.strip(), p.x0, p.y0, p.x1, p.y1, {s: p.beam_widths.get(s, 0) for s in ("left", "right", "bottom", "top")},
                    p.void, None if p.void else p.bar_mm, p.short_spacing_mm or 0, p.long_spacing_mm or 0, p.cantilever) for p in request.panels]
    try:
        return detail_floor(Floor(f.thickness_mm, f.cover_mm, f.fck, f.fyk, f.dist_bar_mm, f.dist_spacing_mm), panels)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
