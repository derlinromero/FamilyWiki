export const ORIGINAL_PHOTO_MAX_BYTES = 8 * 1024 * 1024;
export const FINAL_PHOTO_MAX_BYTES = 1 * 1024 * 1024;
export const FINAL_PHOTO_SIZE = 600;
export const FINAL_PHOTO_TYPE = 'image/jpeg';
export const ACCEPTED_ORIGINAL_PHOTO_TYPES = ['image/jpeg', 'image/png'];

export function formatPhotoFileDetails(file) {
    if (!file) return 'archivo=no disponible';
    const sizeInMb = file.size ? (file.size / 1024 / 1024).toFixed(2) : '0.00';
    const type = file.type || 'sin MIME reportado';
    const name = file.name || 'sin nombre';
    return `archivo="${name}", tipo="${type}", tamaño=${sizeInMb} MB`;
}

export function getInitials(name = '') {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    return parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
}

export function validateOriginalPhoto(file) {
    if (!file) return 'Selecciona una imagen.';
    if (!ACCEPTED_ORIGINAL_PHOTO_TYPES.includes(file.type)) {
        return `La foto debe ser JPG o PNG. Detectado por el navegador: ${formatPhotoFileDetails(file)}.`;
    }
    if (file.size > ORIGINAL_PHOTO_MAX_BYTES) {
        return `La foto original no puede superar 8 MB. Detectado por el navegador: ${formatPhotoFileDetails(file)}.`;
    }
    return '';
}

function getImageSourceDetails(src, fileDetails = '') {
    const sourceType = src?.startsWith('data:')
        ? src.slice(5, src.indexOf(';') > -1 ? src.indexOf(';') : undefined)
        : 'origen no data URL';
    return [fileDetails, `origen="${sourceType || 'sin tipo de origen'}"`].filter(Boolean).join(', ');
}

function createImage(src) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.decoding = 'async';
        image.addEventListener('load', async () => {
            try {
                if (typeof image.decode === 'function') {
                    await image.decode();
                }
            } catch {
                // Some browsers resolve load after decoding and reject decode on cached/blob images.
            }
            resolve(image);
        });
        image.addEventListener('error', () => reject(new Error('El navegador no pudo decodificar la imagen seleccionada.')));
        image.src = src;
    });
}

export async function createCroppedPhotoBlob(imageSrc, cropPixels, fileDetails = '') {
    const sourceDetails = getImageSourceDetails(imageSrc, fileDetails);
    let image;
    try {
        image = await createImage(imageSrc);
    } catch (error) {
        throw new Error(`Etapa: decodificación de imagen. ${error.message} Detalles: ${sourceDetails}.`, { cause: error });
    }

    const canvas = document.createElement('canvas');
    canvas.width = FINAL_PHOTO_SIZE;
    canvas.height = FINAL_PHOTO_SIZE;
    const context = canvas.getContext('2d');
    if (!context) {
        throw new Error(`Etapa: canvas. No se pudo crear contexto 2D para recortar la foto. Detalles: ${sourceDetails}.`);
    }

    try {
        context.drawImage(
            image,
            cropPixels.x,
            cropPixels.y,
            cropPixels.width,
            cropPixels.height,
            0,
            0,
            FINAL_PHOTO_SIZE,
            FINAL_PHOTO_SIZE
        );
    } catch (error) {
        throw new Error(`Etapa: canvas.drawImage. No se pudo dibujar la foto para recortarla. Detalles: ${sourceDetails}. Error navegador: ${error.name || 'Error'}: ${error.message || 'sin mensaje'}.`, { cause: error });
    }

    const qualities = [0.86, 0.78, 0.7];
    for (const quality of qualities) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, FINAL_PHOTO_TYPE, quality));
        if (blob && blob.size <= FINAL_PHOTO_MAX_BYTES) {
            return blob;
        }
    }

    throw new Error(`Etapa: canvas.toBlob. La foto recortada supera 1 MB o el navegador no pudo convertirla a JPEG. Detalles: ${sourceDetails}.`);
}
