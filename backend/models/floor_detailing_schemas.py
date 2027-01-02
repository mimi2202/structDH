# backend/models/floor_detailing_schemas.py
# Detailing of a floor slab from its general arrangement (engine/floor_detailing.py).
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field, model_validator

BAR_SIZES = (8, 10, 12, 16, 20, 25)
Side = Literal["left", "right", "bottom", "top"]


class FloorSettings(BaseModel):
    thickness_mm: float = Field(150, ge=75, le=600)
    cover_mm: float = Field(25, ge=10, le=75)
    fck: float = Field(25, ge=12, le=90)
    fyk: float = Field(500, ge=250, le=600)
    dist_bar_mm: int = 10
    dist_spacing_mm: float = Field(300, ge=50, le=450)


class FloorPanel(BaseModel):
    id: str = Field(..., max_length=40)
    name: str = Field(..., min_length=1, max_length=40)
    x0: float
    y0: float
    x1: float
    y1: float
    beam_widths: Dict[Side, float]               # 0 = free edge (no beam)
    void: bool = False
    bar_mm: Optional[int] = None                 # None: this panel is not detailed
    short_spacing_mm: Optional[float] = Field(None, ge=50, le=400)
    long_spacing_mm: Optional[float] = Field(None, ge=50, le=400)
    cantilever: Literal["auto", "none", "left", "right", "bottom", "top"] = "auto"

    @model_validator(mode="after")
    def _check(self):
        if self.x1 - self.x0 < 300 or self.y1 - self.y0 < 300:
            raise ValueError(f"{self.name}: a panel side must be at least 300 mm")
        if self.x1 - self.x0 > 30000 or self.y1 - self.y0 > 30000:
            raise ValueError(f"{self.name}: a panel side is over 30 m. Check the scale of the drawing")
        for s in ("left", "right", "bottom", "top"):
            w = self.beam_widths.get(s, 0)
            if w and not 75 <= w <= 1500:
                raise ValueError(f"{self.name}: the beam width at the {s} edge must be 75 to 1500 mm, or 0 for a free edge")
        if (self.beam_widths.get("left", 0) + self.beam_widths.get("right", 0)) / 2 > self.x1 - self.x0 - 150 or \
           (self.beam_widths.get("bottom", 0) + self.beam_widths.get("top", 0)) / 2 > self.y1 - self.y0 - 150:
            raise ValueError(f"{self.name}: the beams leave no clear slab between them")
        if self.bar_mm and not self.void:
            if self.bar_mm not in BAR_SIZES:
                raise ValueError(f"{self.name}: choose a bar size from {', '.join(map(str, BAR_SIZES))} mm")
            if not self.short_spacing_mm or not self.long_spacing_mm:
                raise ValueError(f"{self.name}: enter the short-span and the long-span spacing")
        return self


class FloorDetailingRequest(BaseModel):
    floor: FloorSettings = FloorSettings()
    panels: List[FloorPanel] = Field(..., min_length=1, max_length=300)

    @model_validator(mode="after")
    def _check(self):
        names = [p.name.strip().upper() for p in self.panels]
        twice = sorted({n for n in names if names.count(n) > 1})
        if twice:
            raise ValueError(f"Two panels have the same name: {', '.join(twice)}")
        if self.floor.dist_bar_mm not in BAR_SIZES:
            raise ValueError("Choose a distribution bar size from the list")
        for i, p in enumerate(self.panels):
            for q in self.panels[i + 1:]:
                if not (p.bar_mm and not p.void) and not (q.bar_mm and not q.void):
                    continue                                       # neither is detailed: no harm
                if min(p.x1, q.x1) - max(p.x0, q.x0) > 60 and min(p.y1, q.y1) - max(p.y0, q.y0) > 60:
                    raise ValueError(f"{p.name} and {q.name} overlap. Correct their sizes or delete one")
        if not any(p.bar_mm and not p.void for p in self.panels):
            raise ValueError("Select at least one panel and give it a bar size and spacings")
        return self
