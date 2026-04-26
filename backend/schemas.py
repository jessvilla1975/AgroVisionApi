from typing import List, Optional

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str
    password: str


class UserOut(BaseModel):
    id: str
    username: str
    role: str
    full_name: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class BBox(BaseModel):
    x1: float
    y1: float
    x2: float
    y2: float


class DetectionItem(BaseModel):
    cls_id: int
    cls_name: str
    confidence: float
    bbox: BBox


class PredictResponse(BaseModel):
    filename: str
    total_detections: int
    detections: List[DetectionItem]
    annotated_image_url: Optional[str] = None


class NavItem(BaseModel):
    id: str
    label: str
    icon: str = Field(description="Nombre de icono para frontend")
    route: str


class NavigationResponse(BaseModel):
    navbar: List[NavItem]
    sidebar: List[NavItem]
