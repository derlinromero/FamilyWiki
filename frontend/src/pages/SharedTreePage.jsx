import { useCallback, useEffect, useState } from "react";
import { useParams, useNavigate } from 'react-router-dom';
import { getSharedTree } from '../services/api';
import FamilyTree from '../components/FamilyTree';

const SharedTreePage = () => {
    const { shareToken } = useParams();
    const navigate = useNavigate();
    const [tree, setTree] = useState(null);
    const [persons, setPersons] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const loadSharedTree = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const response = await getSharedTree(shareToken);
            setTree(response.data.tree);
            setPersons(response.data.persons);
        } catch (error) {
            console.error('Error loading shared tree:', error);
            setError(error?.response?.status === 404
                ? 'Árbol no encontrando. Verifica que el link sea correcto.'
                : 'Error al cargar el árbol. Intenta nuevamente.'
            );
        } finally {
            setLoading(false);
        }
    }, [shareToken]);

    useEffect(() => {
        loadSharedTree();
    }, [loadSharedTree]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-center">
                    <div className="text-6xl mb-4">🌳</div>
                    <div className="text-xl text-gray-600">Cargando árbol compartido...</div>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="mn-h-screen flex items-center justify-center bg-gray-50 p-4">
                <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-8 text-center">
                    <div className="text-6xl mb-4">😕</div>
                    <h2 className="text-2xl font-bold text-gray-800 mb-2">
                        {error.includes('no encontrado') ? 'Árbol No Encontrado' : 'Error'}
                    </h2>
                    <p className="text-gray-600 mb-6">{error}</p>
                    <button
                        onClick={() => navigate('/login')}
                        className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition font-medium"
                    >
                        Ir a Inicio de Sesión
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="mn-h-screen bg-gray-50">
            {/* NAVITAGION - Modo Solo Lectura */}
            <nav className="bg-white shadow-sm border-b-4 border-yellow-400">
                <div className="max-w-7xl mx-auto px-4 py-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                            <div className="text-2xl">🌳</div>
                            <div>
                                <h1 className="text-2xl font-bold text-gray-800">{tree?.name}</h1>
                                <span className="text-sm text-gray-500">
                                    ({persons.length} {persons.length === 1 ? 'persona' : 'personas'})
                                </span>
                            </div>
                        </div>
                        <div className="flex items-center gap-3">
                            {/* Indicador de solo lectura */}
                            <div className="bg-yellow-100 border border-yellow-300 text-yellow-800 px-4 py-2 rounded-lg text-sm font-medium">
                                👁️ Solo Lectura
                            </div>
                            <button
                                onClick={() => navigate('/login')}
                                className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition font-medium"
                            >
                                Crear mi Árbol
                            </button>
                        </div>
                    </div>
                </div>
            </nav>

            {/* MAIN CONTENT */}
            <div className="max-w-7xl mx-auto px-4 py-6">
                {persons.length === 0 ? (
                    <div className="bg-white rounded-lg shadow p-12 text-center">
                        <div className="text-6xl mb-4">🌳</div>
                        <p className="text-gray-500 text-lg mb-4">
                            Este árbol genealógico aún no tiene personas.
                        </p>
                    </div>
                ) : (
                    <>
                        {/* Banner de información */}
                        <div className="bg-gradient-to-r from-blue-50 to-purple-50 border border-blue-200 rounded-lg p-4 mb-4">
                            <div className="flex items-start gap-3">
                                <span className="text-2xl">ℹ️</span>
                                <div className="flex-1">
                                    <p className="text-blue-800 font-medium mb-1">
                                        Estás viendo un árbol genealógico compartido
                                    </p>
                                    <ul className="text-blue-700 text-sm space-y-1">
                                        <li>• <strong>Click</strong> en una persona para ver su información</li>
                                        <li>• <strong>Arrastra</strong> para mover el árbol</li>
                                        <li>• <strong>Scroll</strong> para hacer zoom</li>
                                        <li>• Este árbol es de <strong>solo lectura</strong>, no puedes editarlo</li>
                                    </ul>
                                </div>
                            </div>
                        </div>

                        {/* Árbol Visual */}
                        <FamilyTree
                            persons={persons}
                            founderIds={[
                                tree?.founder_person_1_id,
                                tree?.founder_person_2_id,
                            ].filter(Boolean)}
                            onPersonClick={() => {}}
                            readOnly={true}
                        />

                        {/* Call to Action */}
                        <div className="mt-6 bg-white rounded-lg shadow p-6 text-center">
                            <h3 className="text=xl font-bold text-gray-800 mb-2">
                                ¿Quieres crear tu propio árbol genealógico?
                            </h3>
                            <p className="text-gray-600 mb-4">
                                Registra tu familia, comparte con otros y preserva tu historia familiar
                            </p>
                            <button
                                onClick={() => navigate('/register')}
                                className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition font-medium"
                            >
                                Crear Cuenta Gratis
                            </button>
                        </div>
                    </>
                )}
            </div>

            {/* Footer */}
            <footer className="bg-white border-t mt-12 py-6">
                <div className="max-w-7xl mx-auto mx-auto px-4 text-center text-gray-600 text-sm">
                    <p>Árbol Genealógico - Preserva tu historia familiar 🌳</p>
                </div>
            </footer>
        </div>
    );
};

export default SharedTreePage;
