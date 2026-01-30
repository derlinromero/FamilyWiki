from pydantic import BaseModel, EmailStr

class UserRegister(BaseModel):
    """Datos para registrar un usuario"""
    email: EmailStr  # Valida que sea un email válido
    password: str

class UserLogin(BaseModel):
    """Datos para login"""
    email: EmailStr
    password: str

class Token(BaseModel):
    """Respuesta cuando el usuario se autentica"""
    access_token: str
    token_type: str = "bearer"

class UserResponse(BaseModel):
    """Información del usuario (SIN la contraseña)"""
    id: int
    email: str

    class Config:
        from_attributes = True  # Permite convertir desde modelos SQLAlchemy