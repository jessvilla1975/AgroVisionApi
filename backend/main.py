from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .auth import authenticate_user, create_access_token, verify_token
from .detection import OUTPUTS_DIR, run_stones_prediction
from .schemas import (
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
            NavItem(id="historial", label="Historial", icon="history", route="/historial"),
            NavItem(id="config", label="Configuracion", icon="settings", route="/configuracion"),
        ],
    )


@app.post("/pipeline/stones/predict", response_model=PredictResponse)
async def predict_stones(
    file: UploadFile,
    conf: float = 0.25,
    _: UserOut = Depends(get_current_user),
):
    return await run_stones_prediction(file, conf=conf)
