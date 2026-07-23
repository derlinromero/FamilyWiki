from pydantic import BaseModel


class PhotoUploadRequest(BaseModel):
    content_type: str
    file_size: int


class PhotoUploadResponse(BaseModel):
    upload_url: str
    photo_url: str
    content_type: str
    max_file_size: int
    upload_headers: dict[str, str]


class PhotoCommitRequest(BaseModel):
    photo_url: str


class PhotoResponse(BaseModel):
    photo_url: str | None = None
