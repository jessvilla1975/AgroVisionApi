import hashlib
import os
from datetime import datetime, timedelta, timezone
from typing import Dict

import jwt
from fastapi import HTTPException, status

from .schemas import UserOut


JWT_SECRET = os.getenv("AGROVISION_JWT_SECRET", "dev-secret-change-in-production")
JWT_ALG = "HS256"
JWT_EXPIRE_MINUTES = int(os.getenv("AGROVISION_JWT_EXPIRE_MINUTES", "480"))


# Demo users for initial development.
# Replace with DB-backed users later.
USERS: Dict[str, dict] = {
    "admin": {
        "id": "u_admin",
        "username": "admin",
        "full_name": "Administrador",
        "role": "admin",
        "password_sha256": hashlib.sha256("admin".encode("utf-8")).hexdigest(),
    }
}


def authenticate_user(username: str, password: str) -> UserOut:
    user = USERS.get(username)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Credenciales invalidas")

    incoming_hash = hashlib.sha256(password.encode("utf-8")).hexdigest()
    if incoming_hash != user["password_sha256"]:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Credenciales invalidas")

    return UserOut(
        id=user["id"],
        username=user["username"],
        role=user["role"],
        full_name=user["full_name"],
    )


def create_access_token(user: UserOut) -> str:
    now = datetime.now(tz=timezone.utc)
    payload = {
        "sub": user.id,
        "username": user.username,
        "role": user.role,
        "full_name": user.full_name,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=JWT_EXPIRE_MINUTES)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


def verify_token(token: str) -> UserOut:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
        return UserOut(
            id=payload["sub"],
            username=payload["username"],
            role=payload["role"],
            full_name=payload.get("full_name", payload["username"]),
        )
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token invalido") from exc
