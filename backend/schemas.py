from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field


DetectionTarget = Literal["stones", "weeds", "combined"]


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


class Point(BaseModel):
    x: float
    y: float


class DetectionItem(BaseModel):
    model: str = Field(description="Modelo que genero la deteccion: stones | weeds")
    task: str = Field(description="detection | segmentation")
    model_version: str
    cls_id: int
    cls_name: str
    confidence: float
    bbox: BBox
    polygon: Optional[List[Point]] = None


class PredictResponse(BaseModel):
    filename: str
    target: DetectionTarget = "stones"
    models: List[str] = Field(default_factory=list)
    model_tasks: Dict[str, str] = Field(default_factory=dict)
    model_versions: Dict[str, str] = Field(default_factory=dict)
    total_detections: int
    counts_by_class: Dict[str, int] = Field(default_factory=dict)
    detections: List[DetectionItem]
    annotated_image_url: Optional[str] = None


class DetectionTargetInfo(BaseModel):
    id: DetectionTarget
    label: str
    models: List[str]
    tasks: Dict[str, List[str]] = Field(default_factory=dict)
    versions: Dict[str, Dict[str, List[str]]] = Field(default_factory=dict)
    available: bool = Field(description="True si los pesos entrenados estan disponibles")


class DetectionTargetsResponse(BaseModel):
    targets: List[DetectionTargetInfo]


class NavItem(BaseModel):
    id: str
    label: str
    icon: str = Field(description="Nombre de icono para frontend")
    route: str


class NavigationResponse(BaseModel):
    navbar: List[NavItem]
    sidebar: List[NavItem]
