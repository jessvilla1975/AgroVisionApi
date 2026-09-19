from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .auth import authenticate_user, create_access_token, verify_token
from .detection import OUTPUTS_DIR, list_targets, run_prediction
from .schemas import (
    DetectionTarget,
    DetectionTargetsResponse,
    LoginRequest,
    LoginResponse,
    NavigationResponse,
    NavItem,
    PredictResponse,
    UserOut,
)


app = FastAPI(title="AgroVisionApi Backend", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/outputs", StaticFiles(directory=str(OUTPUTS_DIR)), name="outputs")


def get_current_user(authorization: Optional[str] = Header(default=None)) -> UserOut:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token faltante")
    token = authorization.split(" ", 1)[1]
    return verify_token(token)


@app.get("/health")
def health():
    return {"ok": True, "service": "agrovision-backend"}


@app.post("/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest):
    user = authenticate_user(payload.username, payload.password)
    token = create_access_token(user)
    return LoginResponse(access_token=token, user=user)


@app.get("/auth/me", response_model=UserOut)
def me(user: UserOut = Depends(get_current_user)):
    return user


@app.get("/ui/navigation", response_model=NavigationResponse)
def get_navigation(_: UserOut = Depends(get_current_user)):
    return NavigationResponse(
        navbar=[
            NavItem(id="dashboard", label="Dashboard", icon="layout-dashboard", route="/dashboard"),
            NavItem(id="perfil", label="Perfil", icon="user-circle", route="/perfil"),
        ],
        sidebar=[
            NavItem(id="inicio", label="Inicio", icon="home", route="/dashboard"),
            NavItem(id="piedras", label="Pipeline Piedras", icon="scan-search", route="/pipeline/piedras"),
            NavItem(id="malezas", label="Pipeline Malezas", icon="leaf", route="/pipeline/malezas"),
            NavItem(id="historial", label="Historial", icon="history", route="/historial"),
            NavItem(id="config", label="Configuracion", icon="settings", route="/configuracion"),
        ],
    )


@app.get("/pipeline/targets", response_model=DetectionTargetsResponse)
def get_detection_targets(_: UserOut = Depends(get_current_user)):
    return DetectionTargetsResponse(targets=list_targets())


@app.post("/pipeline/predict", response_model=PredictResponse)
async def predict(
    file: UploadFile,
    target: DetectionTarget = "stones",
    conf: float = 0.25,
    stones_task: str = "detection",
    weeds_task: str = "detection",
    stones_version: Optional[str] = None,
    weeds_version: Optional[str] = None,
    _: UserOut = Depends(get_current_user),
):
    versions = {
        kind: version
        for kind, version in {
            "stones": stones_version,
            "weeds": weeds_version,
        }.items()
        if version
    }
    tasks = {"stones": stones_task, "weeds": weeds_task}
    return await run_prediction(
        file,
        target=target,
        conf=conf,
        tasks=tasks,
        versions=versions,
    )


@app.post("/pipeline/stones/predict", response_model=PredictResponse)
async def predict_stones(
    file: UploadFile,
    conf: float = 0.25,
    task: str = "detection",
    version: Optional[str] = None,
    _: UserOut = Depends(get_current_user),
):
    versions = {"stones": version} if version else None
    return await run_prediction(
        file,
        target="stones",
        conf=conf,
        tasks={"stones": task},
        versions=versions,
    )


@app.post("/pipeline/weeds/predict", response_model=PredictResponse)
async def predict_weeds(
    file: UploadFile,
    conf: float = 0.25,
    task: str = "detection",
    version: Optional[str] = None,
    _: UserOut = Depends(get_current_user),
):
    versions = {"weeds": version} if version else None
    return await run_prediction(
        file,
        target="weeds",
        conf=conf,
        tasks={"weeds": task},
        versions=versions,
    )
