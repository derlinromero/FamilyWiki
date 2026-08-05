import os
from urllib.parse import urlparse
from uuid import uuid4

import boto3
from botocore.auth import SigV4QueryAuth
from botocore.client import Config
from botocore.awsrequest import AWSRequest
from botocore.credentials import Credentials
from fastapi import HTTPException, status


ALLOWED_PHOTO_CONTENT_TYPES = {"image/jpeg"}
MAX_PHOTO_FILE_SIZE = 1 * 1024 * 1024
UPLOAD_URL_TTL_SECONDS = int(os.getenv("R2_UPLOAD_URL_TTL_SECONDS", "300"))
PHOTO_UPLOAD_HEADERS = {"x-amz-content-sha256": "UNSIGNED-PAYLOAD"}


def _require_env(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Falta configurar {name} para subir fotos",
        )
    return value


def validate_photo_upload(content_type: str, file_size: int) -> None:
    if content_type not in ALLOWED_PHOTO_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La foto final debe ser JPEG",
        )
    if file_size <= 0 or file_size > MAX_PHOTO_FILE_SIZE:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La foto final no puede superar 1 MB",
        )


def _get_r2_client():
    return boto3.client(
        "s3",
        endpoint_url=_require_env("R2_ENDPOINT_URL"),
        aws_access_key_id=_require_env("R2_ACCESS_KEY_ID"),
        aws_secret_access_key=_require_env("R2_SECRET_ACCESS_KEY"),
        config=Config(signature_version="s3v4"),
        region_name="auto",
    )


def build_public_photo_url(object_key: str) -> str:
    public_base_url = _require_env("R2_PUBLIC_BASE_URL").rstrip("/")
    return f"{public_base_url}/{object_key}"


def build_person_photo_key(tree_id: int, person_id: int) -> str:
    return f"trees/{tree_id}/persons/{person_id}/photos/{uuid4().hex}.jpg"


def build_branch_draft_photo_key(branch_link_id: int, local_key: str) -> str:
    safe_local_key = "".join(char if char.isalnum() or char in {"-", "_"} else "-" for char in local_key)
    return f"branches/{branch_link_id}/draft-persons/{safe_local_key}/photos/{uuid4().hex}.jpg"


def create_presigned_photo_upload_url(object_key: str, content_type: str, file_size: int) -> dict[str, str | int]:
    validate_photo_upload(content_type, file_size)
    bucket_name = _require_env("R2_BUCKET_NAME")
    endpoint_url = _require_env("R2_ENDPOINT_URL").rstrip("/")
    access_key_id = _require_env("R2_ACCESS_KEY_ID")
    secret_access_key = _require_env("R2_SECRET_ACCESS_KEY")
    upload_url = f"{endpoint_url}/{bucket_name}/{object_key}"
    upload_headers = {
        "Content-Type": content_type,
        **PHOTO_UPLOAD_HEADERS,
    }
    request = AWSRequest(
        method="PUT",
        url=upload_url,
        headers=upload_headers,
    )
    SigV4QueryAuth(
        Credentials(access_key_id, secret_access_key),
        "s3",
        "auto",
        expires=UPLOAD_URL_TTL_SECONDS,
    ).add_auth(request)
    return {
        "upload_url": request.url,
        "photo_url": build_public_photo_url(object_key),
        "content_type": content_type,
        "max_file_size": MAX_PHOTO_FILE_SIZE,
        "upload_headers": upload_headers,
    }


def object_key_from_public_url(photo_url: str | None) -> str | None:
    if not photo_url:
        return None
    public_base_url = os.getenv("R2_PUBLIC_BASE_URL", "").rstrip("/")
    if not public_base_url or not photo_url.startswith(f"{public_base_url}/"):
        return None
    return photo_url[len(public_base_url) + 1:]


def delete_photo_by_url(photo_url: str | None) -> None:
    object_key = object_key_from_public_url(photo_url)
    if not object_key:
        return
    try:
        _get_r2_client().delete_object(Bucket=_require_env("R2_BUCKET_NAME"), Key=object_key)
    except Exception:
        # La DB manda. Un fallo al limpiar storage no debe romper edición/eliminación.
        return


def copy_photo_to_person_url(photo_url: str | None, tree_id: int, person_id: int) -> str | None:
    source_key = object_key_from_public_url(photo_url)
    if not source_key:
        return photo_url

    destination_key = build_person_photo_key(tree_id, person_id)
    if source_key == destination_key:
        return photo_url

    bucket_name = _require_env("R2_BUCKET_NAME")
    _get_r2_client().copy_object(
        Bucket=bucket_name,
        CopySource={"Bucket": bucket_name, "Key": source_key},
        Key=destination_key,
        ContentType="image/jpeg",
        MetadataDirective="REPLACE",
    )
    return build_public_photo_url(destination_key)


def validate_committed_photo_url(photo_url: str) -> None:
    public_base_url = _require_env("R2_PUBLIC_BASE_URL").rstrip("/")
    parsed_url = urlparse(photo_url)
    parsed_base = urlparse(public_base_url)
    if parsed_url.scheme != parsed_base.scheme or parsed_url.netloc != parsed_base.netloc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La URL de foto no pertenece al storage configurado",
        )
    if not object_key_from_public_url(photo_url):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La URL de foto no pertenece al storage configurado",
        )
