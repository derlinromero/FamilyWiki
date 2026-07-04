from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routes import auth, trees, persons, share, branches

app = FastAPI(
    title="FamilyWiki API",
    description="API para FamilyWiki",
    version="1.0.0"
)

# CORS (para que el frontend pueda conectarse)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Incluir rutas
app.include_router(auth.router)
app.include_router(trees.router)
app.include_router(persons.router)
app.include_router(share.router)
app.include_router(branches.router)

@app.get("/")
def root():
    return {"message": "Family Tree API", "version": "1.0.0"}
