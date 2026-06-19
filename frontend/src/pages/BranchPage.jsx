import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { getBranchPreview, getPublicBranch, saveBranchDraft } from '../services/api';

const branchRequestCache = new Map();

function loadCachedBranch(token) {
    if (!branchRequestCache.has(token)) {
        branchRequestCache.set(token, getPublicBranch(token));
    }
    return branchRequestCache.get(token);
}

const BranchPage = () => {
    const { token } = useParams();
    const navigate = useNavigate();
    const [branch, setBranch] = useState(null);
    const [draftText, setDraftText] = useState('');
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [saveMessage, setSaveMessage] = useState('');

    useEffect(() => {
        const loadBranch = async () => {
            try {
                setLoading(true);
                setError('');
                const response = await loadCachedBranch(token);
                setBranch(response.data);
                setDraftText(JSON.stringify(response.data.draft, null, 2));
            } catch (requestError) {
                setError(
                    requestError?.response?.status === 404
                        ? 'Link inválido o expirado'
                        : 'No se pudo cargar la rama. Intenta nuevamente.'
                );
            } finally {
                setLoading(false);
            }
        };

        loadBranch();
    }, [token]);

    const handleSaveDraft = async () => {
        try {
            setSaving(true);
            setSaveMessage('');
            setError('');

            const parsedDraft = JSON.parse(draftText);
            const response = await saveBranchDraft(token, parsedDraft);
            setBranch(response.data);
            setDraftText(JSON.stringify(response.data.draft, null, 2));
            setSaveMessage('Borrador guardado.');
        } catch (requestError) {
            if (requestError instanceof SyntaxError) {
                setError('El borrador no es un JSON válido.');
            } else if (requestError?.response?.status === 409) {
                setError('Esta rama está en solo lectura y ya no permite cambios.');
            } else {
                setError(requestError?.response?.data?.detail || 'No se pudo guardar el borrador.');
            }
        } finally {
            setSaving(false);
        }
    };

    const handleLoadPreview = async () => {
        try {
            setError('');
            const response = await getBranchPreview(token);
            setPreview(response.data);
        } catch (requestError) {
            setError(requestError?.response?.data?.detail || 'No se pudo cargar la vista previa.');
        }
    };

    const renderPreviewNode = (node, depth = 0) => (
        <div key={`${node.local_key ?? 'root'}-${depth}`} className={depth > 0 ? 'ml-4 mt-2' : ''}>
            <div className="rounded-lg bg-stone-50 border border-stone-200 px-3 py-2">
                {depth > 0 ? '• ' : ''}{node.name}
            </div>
            {node.children?.length > 0 && (
                <div className="mt-2 space-y-2">
                    {node.children.map((child) => renderPreviewNode(child, depth + 1))}
                </div>
            )}
        </div>
    );

    const isReadOnly = branch?.status === 'published' || branch?.status === 'locked';

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-stone-100">
                <div className="text-center">
                    <div className="text-5xl mb-4">🌿</div>
                    <p className="text-lg text-stone-700">Cargando rama familiar...</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-stone-100 p-4">
                <div className="max-w-md w-full rounded-2xl bg-white shadow-lg p-8 text-center">
                    <div className="text-5xl mb-4">🔒</div>
                    <h1 className="text-2xl font-bold text-stone-900 mb-2">Acceso no disponible</h1>
                    <p className="text-stone-600 mb-6">{error}</p>
                    <button
                        onClick={() => navigate('/login')}
                        className="px-5 py-2.5 rounded-lg bg-stone-900 text-white hover:bg-stone-700 transition"
                    >
                        Ir a inicio de sesión
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#fef3c7,_#fafaf9_55%)] text-stone-900">
            <main className="max-w-3xl mx-auto px-4 py-16">
                <section className="rounded-[28px] bg-white/90 backdrop-blur shadow-xl border border-amber-100 p-8 md:p-10">
                    <div className="inline-flex items-center gap-2 rounded-full bg-amber-100 text-amber-900 px-3 py-1 text-sm font-medium mb-5">
                        Rama asignada
                    </div>
                    <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-3">
                        Estamos completando la familia de {branch?.root_person?.name}
                    </h1>
                    <p className="text-stone-600 text-lg mb-8">
                        Árbol: {branch?.tree_name}
                    </p>

                    <div className="grid gap-4 md:grid-cols-2 mb-8">
                        <div className="rounded-2xl border border-stone-200 p-5 bg-stone-50">
                            <p className="text-sm text-stone-500 mb-1">Persona raíz de esta rama</p>
                            <p className="text-xl font-semibold">{branch?.root_person?.name}</p>
                        </div>
                        <div className="rounded-2xl border border-stone-200 p-5 bg-stone-50">
                            <p className="text-sm text-stone-500 mb-1">Estado actual</p>
                            <p className="text-xl font-semibold capitalize">{branch?.status}</p>
                        </div>
                    </div>

                    <div className="rounded-2xl border border-stone-200 p-5 bg-stone-50 mb-6">
                        <p className="font-medium text-stone-900 mb-2">Borrador de la rama</p>
                        <p className="text-sm text-stone-600 mb-4">
                            En esta fase el borrador se edita como JSON estructurado y se guarda por reemplazo completo.
                        </p>
                        <textarea
                            value={draftText}
                            onChange={(event) => setDraftText(event.target.value)}
                            readOnly={isReadOnly}
                            className="w-full min-h-72 rounded-xl border border-stone-300 bg-white px-4 py-3 font-mono text-sm text-stone-800"
                            aria-label="Editor de borrador"
                        />
                        <div className="flex flex-wrap gap-3 mt-4">
                            <button
                                onClick={handleSaveDraft}
                                disabled={saving || isReadOnly}
                                className="px-5 py-2.5 rounded-lg bg-stone-900 text-white hover:bg-stone-700 transition disabled:opacity-50"
                            >
                                {saving ? 'Guardando...' : 'Guardar borrador'}
                            </button>
                            <button
                                onClick={handleLoadPreview}
                                className="px-5 py-2.5 rounded-lg border border-stone-300 text-stone-800 hover:bg-stone-100 transition"
                            >
                                Ver vista previa
                            </button>
                        </div>
                        {isReadOnly && (
                            <p className="text-sm text-amber-800 mt-3">
                                Esta rama está en solo lectura.
                            </p>
                        )}
                        {saveMessage && <p className="text-sm text-emerald-700 mt-3">{saveMessage}</p>}
                    </div>

                    {preview && (
                        <div className="rounded-2xl border border-stone-200 p-5 bg-white">
                            <p className="font-medium text-stone-900 mb-4">Vista previa</p>
                            <div className="space-y-2">
                                {renderPreviewNode(preview.root)}
                            </div>
                            {preview.warnings?.length > 0 && (
                                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                                    <p className="font-medium text-amber-900 mb-2">Advertencias</p>
                                    <ul className="list-disc ml-5 text-sm text-amber-800">
                                        {preview.warnings.map((warning) => (
                                            <li key={warning}>{warning}</li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                    )}
                </section>
            </main>
        </div>
    );
};

export default BranchPage;
