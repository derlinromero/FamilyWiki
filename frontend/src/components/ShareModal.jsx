import { useState } from "react";

const ShareModal = ({ tree, onClose }) => {
    const [copied, setCopied] = useState(false);

    // Generar URL completa del link compartido
    const shareUrl = `${window.location.origin}/share/${tree.share_token}`;

    const handleCopyLink = async () => {
        try {
            await navigator.clipboard.writeText(shareUrl);
            setCopied(true);

            // Resetear el estado después de 2 segundos
            setTimeout(() => {
                setCopied(false);
            }, 2000);
        } catch (error) {
            console.error('Error copying to clipboard:', error);
            // Fallback para navegadores que no soportan clipboard API
            const textArea = document.createElement('textArea');
            textArea.select();
            try {
                document.execCommand('copy');
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
            } catch (err) {
                console.error('Fallback copy failed:', err);
            }
            document.body.removeChild(textArea);
        }
    };

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-lg shwadow-xl mx-w-lg w-full">
                <div className="p-6">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-2xl font-bold text-gray-800">Compartir Árbol</h2>
                        <button
                            onClick={onClose}
                            className="text-gray-400 hover:text-gray-600 text-2xl"
                        >
                            ×
                        </button>
                    </div>

                    <div className="space-y-4">
                        {/* Información */}
                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                            <p className="text-blue-800 text-sm">
                                <strong>🔗 Link de solo lectura</strong>
                            </p>
                            <p className="text-blue-700 text-sm mt-1">
                                Cualquier persona con este link podrá ver tu árbol genealógico, pero no podrá editarlo.
                            </p>
                        </div>

                        {/* Link para copiar */}
                        <div>
                            <label className="block text-sm font-maedium text-gray-700 mb-2">
                                Link para compartir:
                            </label>
                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={shareUrl}
                                    readOnly
                                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-700 text-sm"
                                    onClick={(e) => e.target.select()}
                                />
                                <button
                                    onClick={handleCopyLink}
                                    className={`px-4 py-2 rounded-lg font-medium transition ${copied ? 'bg-green-600 text-white' : 'bg-blue-600 text-white hover:bg-blue-700'}`}
                                >
                                    {copied ? '✓ Copiado!' : 'Copiar'}
                                </button>
                            </div>
                        </div>

                        {/* Instrucciones adicionales */}
                        <div className="bg-gray-50 rounded-lg p-4">
                            <p className="text-gray-700 text-sm font-medium mb-2">
                                💡 Cómo compartir:
                            </p>
                            <ol className="text-gray-600 text-sm spa-ce-y-1 list-decimal list-inside">
                                <li>Copia el link usando el botón "Copiar"</li>
                                <li>Envíalo por WhatsApp, email, o cualquier medio</li>
                                <li>Las personas podrán ver tu árbol sin necesidad de crear cuenta</li>
                            </ol>
                        </div>

                        {/* Advertencia de seguridad */}
                        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                            <p className="text-yellow-800 text-sm">
                                <strong>⚠️ Importante:</strong>
                            </p>
                            <p className="text-yellow-700 text-sm mt-1">
                                Cualquier persona con este link podrá ver toda la información de tu árbol. Compártelo solo con personas de confiaza.
                            </p>
                        </div>
                    </div>

                    {/* Botón cerrar */}
                    <div className="mt-6">
                        <button
                            onClick={onClose}
                            className="w-full bg-gray-200 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-300 transition font-medium"
                        >
                            Cerrar
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
export default ShareModal;