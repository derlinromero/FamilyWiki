from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from database import get_db
from app.utils.auth import get_password_hash, verify_password, create_access_token, get_current_user
from app.models.user import User
from app.schemas.auth import UserRegister, UserLogin, Token, UserResponse

router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post("/register", response_model=Token, status_code=status.HTTP_201_CREATED)
def register(user_data: UserRegister, db: Session = Depends(get_db)):
    """
    Registrar un nuevo usuario.
    
    1. Verifica que el email no exista
    2. Hashea la contraseña
    3. Crea el usuario en la BD
    4. Retorna un token JWT
    """

    # Verificar si el email ya existe
    existing_user = db.query(User).filter(
        User.email == user_data.email
        ).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El email ya está registrado"
        )
    
    # Crear usuario con contraseña hasheada
    hashed_password = get_password_hash(user_data.password)
    new_user = User(
        email=user_data.email,
        password=hashed_password
    )
    
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    
    # Crear token JWT con el ID del usuario
    access_token = create_access_token(data={"sub": new_user.id})
    
    return {"access_token": access_token, "token_type": "bearer"}

@router.post("/login", response_model=Token)
def login(user_data: UserLogin, db: Session = Depends(get_db)):
    """
    Iniciar sesión.
    
    1. Busca el usuario por email
    2. Verifica la contraseña
    3. Retorna un token JWT
    """

    # Buscar usuario
    user = db.query(User).filter(
        User.email == user_data.email
        ).first()
    if not user or not verify_password(user_data.password, user.password): # type: ignore
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email o contraseña incorrectos"
        )
    
    # Crear token
    access_token = create_access_token(data={"sub": user.id})
    
    return {"access_token": access_token, "token_type": "bearer"}

@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    """
    Obtener información del usuario actual.
    
    Requiere token JWT en el header: Authorization: Bearer <token>
    """
    
    return current_user