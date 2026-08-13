import { useCallback, useMemo, useRef, useState } from 'react';
import Cropper from 'react-easy-crop';

import {
    FINAL_PHOTO_TYPE,
    createCroppedPhotoBlob,
    formatPhotoFileDetails,
    getInitials,
    validateOriginalPhoto,
} from '../utils/photos';

const uploadPhotoBlob = async ({ blob, requestUpload, commitPhoto }) => {
    const uploadResponse = await requestUpload({
        content_type: FINAL_PHOTO_TYPE,
        file_size: blob.size,
    });
    const uploadData = uploadResponse.data;
    const uploadResult = await fetch(uploadData.upload_url, {
        method: 'PUT',
        headers: uploadData.upload_headers || { 'Content-Type': FINAL_PHOTO_TYPE },
        body: blob,
    });

    if (!uploadResult.ok) {
        throw new Error(`Etapa: subida a Cloudflare R2. PUT falló con HTTP ${uploadResult.status} ${uploadResult.statusText || ''}.`);
    }

    const commitResponse = await commitPhoto(uploadData.photo_url);
    return commitResponse.data.photo_url;
};

const readFileAsDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    const fileDetails = formatPhotoFileDetails(file);
    reader.addEventListener('load', () => {
        if (typeof reader.result !== 'string' || !reader.result.startsWith('data:')) {
            reject(new Error(`Etapa: FileReader.readAsDataURL. El navegador leyó el archivo, pero no devolvió un data URL válido. Detalles: ${fileDetails}.`));
            return;
        }
        resolve(reader.result);
    });
    reader.addEventListener('error', () => {
        const nativeError = reader.error;
        const nativeMessage = nativeError
            ? `${nativeError.name || 'Error'}: ${nativeError.message || 'sin mensaje'}`
            : 'sin detalle nativo';
        reject(new Error(`Etapa: FileReader.readAsDataURL. El navegador no pudo leer el archivo seleccionado. Detalles: ${fileDetails}. Error navegador: ${nativeMessage}.`));
    });
    reader.addEventListener('abort', () => {
        reject(new Error(`Etapa: FileReader.readAsDataURL. La lectura del archivo fue cancelada por el navegador. Detalles: ${fileDetails}.`));
    });
    reader.readAsDataURL(file);
});

const PhotoUploader = ({
    name,
    photoUrl,
    requestUpload,
    commitPhoto,
    removePhoto,
    onPhotoChange,
    disabled = false,
    helperText = 'Opcional, circular en el árbol.',
}) => {
    const fileInputRef = useRef(null);
    const [imageSrc, setImageSrc] = useState('');
    const [crop, setCrop] = useState({ x: 0, y: 0 });
    const [zoom, setZoom] = useState(1);
    const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [selectedFileDetails, setSelectedFileDetails] = useState('');
    const initials = useMemo(() => getInitials(name), [name]);

    const openFileDialog = () => {
        if (!disabled && !busy) {
            fileInputRef.current?.click();
        }
    };

    const handleFileChange = async (event) => {
        const file = event.target.files?.[0];
        const fileDetails = formatPhotoFileDetails(file);
        setSelectedFileDetails(fileDetails);
        const validationError = validateOriginalPhoto(file);
        if (validationError) {
            event.target.value = '';
            setError(validationError);
            return;
        }
        setBusy(true);
        setError('');
        try {
            const nextImageSrc = await readFileAsDataUrl(file);
            setImageSrc(nextImageSrc);
            setCrop({ x: 0, y: 0 });
            setZoom(1);
        } catch (readError) {
            setImageSrc('');
            setError(readError.message || 'No se pudo leer la imagen.');
        } finally {
            event.target.value = '';
            setBusy(false);
        }
    };

    const handleCropComplete = useCallback((_, croppedPixels) => {
        setCroppedAreaPixels(croppedPixels);
    }, []);

    const handleCancelCrop = () => {
        setImageSrc('');
        setError('');
        setSelectedFileDetails('');
    };

    const handleSaveCrop = async () => {
        if (!croppedAreaPixels) return;
        setBusy(true);
        setError('');
        try {
            const blob = await createCroppedPhotoBlob(imageSrc, croppedAreaPixels, selectedFileDetails);
            const nextPhotoUrl = await uploadPhotoBlob({ blob, requestUpload, commitPhoto });
            onPhotoChange(nextPhotoUrl);
            handleCancelCrop();
        } catch (requestError) {
            setError(requestError?.response?.data?.detail || requestError.message || 'No se pudo guardar la foto.');
        } finally {
            setBusy(false);
        }
    };

    const handleRemovePhoto = async () => {
        if (!photoUrl || disabled || busy) return;
        setBusy(true);
        setError('');
        try {
            const response = await removePhoto();
            onPhotoChange(response.data.photo_url || null);
        } catch (requestError) {
            setError(requestError?.response?.data?.detail || 'No se pudo quitar la foto.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
            <div className="flex items-center gap-4">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-gray-200 bg-white">
                    {photoUrl ? (
                        <img crossOrigin="anonymous" src={photoUrl} alt={`Foto de ${name}`} className="h-full w-full object-cover" />
                    ) : (
                        <div className="flex h-full w-full items-center justify-center bg-blue-50 text-lg font-semibold text-blue-700">
                            {initials}
                        </div>
                    )}
                </div>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-800">Foto</p>
                    <p className="text-xs text-gray-500">{helperText}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={openFileDialog}
                            disabled={disabled || busy}
                            className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                        >
                            {photoUrl ? 'Cambiar foto' : 'Agregar foto'}
                        </button>
                        {photoUrl && (
                            <button
                                type="button"
                                onClick={handleRemovePhoto}
                                disabled={disabled || busy}
                                className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                                Quitar foto
                            </button>
                        )}
                    </div>
                </div>
            </div>

            <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png"
                onChange={handleFileChange}
                className="sr-only"
            />
            {busy && <p className="mt-3 text-sm text-gray-500">Guardando foto...</p>}
            {error && <p className="mt-3 text-sm text-red-700">{error}</p>}

            {imageSrc && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
                    <div className="w-full max-w-md rounded-lg bg-white p-4 shadow-xl">
                        <div className="mb-3">
                            <p className="text-lg font-semibold text-gray-900">Ajustar foto</p>
                            <p className="text-sm text-gray-500">Mueve la imagen y ajusta el zoom dentro del círculo.</p>
                        </div>
                        <div className="relative h-72 overflow-hidden rounded-lg bg-gray-900">
                            <Cropper
                                image={imageSrc}
                                crop={crop}
                                zoom={zoom}
                                aspect={1}
                                cropShape="round"
                                showGrid={false}
                                onCropChange={setCrop}
                                onZoomChange={setZoom}
                                onCropComplete={handleCropComplete}
                            />
                        </div>
                        <label className="mt-4 block text-sm font-medium text-gray-700" htmlFor="photo-zoom">
                            Zoom
                        </label>
                        <input
                            id="photo-zoom"
                            type="range"
                            min="1"
                            max="3"
                            step="0.05"
                            value={zoom}
                            onChange={(event) => setZoom(Number(event.target.value))}
                            className="mt-2 w-full"
                        />
                        <div className="mt-4 flex gap-3">
                            <button
                                type="button"
                                onClick={handleCancelCrop}
                                disabled={busy}
                                className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={handleSaveCrop}
                                disabled={busy}
                                className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                                {busy ? 'Guardando...' : 'Guardar foto'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default PhotoUploader;
