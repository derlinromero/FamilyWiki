export const ORIGINAL_PHOTO_MAX_BYTES = 8 * 1024 * 1024;
export const FINAL_PHOTO_MAX_BYTES = 1 * 1024 * 1024;
export const FINAL_PHOTO_SIZE = 600;
export const FINAL_PHOTO_TYPE = 'image/jpeg';
export const ACCEPTED_ORIGINAL_PHOTO_TYPES = ['image/jpeg', 'image/png'];

export function getInitials(name = '') {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    return parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
}

export function validateOriginalPhoto(file) {
    if (!file) return 'Selecciona una imagen.';
    if (!ACCEPTED_ORIGINAL_PHOTO_TYPES.includes(file.type)) {
        return 'La foto debe ser JPG o PNG.';
    }
    if (file.size > ORIGINAL_PHOTO_MAX_BYTES) {
        return 'La foto original no puede superar 8 MB.';
    }
    return '';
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
        image.addEventListener('error', () => reject(new Error('No se pudo leer la imagen.')));
        image.src = src;
    });
}

export async function createCroppedPhotoBlob(imageSrc, cropPixels) {
    const image = await createImage(imageSrc);
    const canvas = document.createElement('canvas');
    canvas.width = FINAL_PHOTO_SIZE;
    canvas.height = FINAL_PHOTO_SIZE;
    const context = canvas.getContext('2d');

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

    const qualities = [0.86, 0.78, 0.7];
    for (const quality of qualities) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, FINAL_PHOTO_TYPE, quality));
        if (blob && blob.size <= FINAL_PHOTO_MAX_BYTES) {
            return blob;
        }
    }

    throw new Error('La foto recortada supera 1 MB. Usa otra imagen o reduce el zoom.');
}
