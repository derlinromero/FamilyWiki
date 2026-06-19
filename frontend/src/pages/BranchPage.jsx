import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { getPublicBranch } from '../services/api';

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
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        const loadBranch = async () => {
            try {
                setLoading(true);
                setError('');
                const response = await loadCachedBranch(token);
                setBranch(response.data);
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

                    <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5">
                        <p className="font-medium text-emerald-900 mb-1">
                            Esta rama estará disponible para colaboración en la siguiente fase.
                        </p>
                        <p className="text-emerald-800 text-sm">
                            Por ahora este link confirma que la rama fue preparada correctamente.
                        </p>
                    </div>
                </section>
            </main>
        </div>
    );
};

export default BranchPage;
