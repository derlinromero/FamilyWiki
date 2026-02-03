import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getTree, getTreePersons } from '../services/api';

const TreePage = () => {
    const { treeId } = useParams();
    const navigate = useNavigate();
    const [tree, setTree] = useState(null);
    const [persons, setPersons] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadTreeData();
    }, [treeId]);

    const loadTreeData = async () => {
        try {
            const [treeResponse, personsResponse] = await Promise.all([
                getTree(treeId),
                getTreePersons(treeId)
            ]);
            setTree(treeResponse.data);
            setPersons(personsResponse.data);
        } catch (error) {
            console.error('Error loading tree:', error);
        } finally {
            setLoading(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <div className="text-xl">Cargando árbol...</div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-50">
            <nav className="bg-white shadow-sm">
                <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate('/dashboard')}
                            className="text-blue-600 hover:text-blue-700"
                        >
                            ← Volver
                        </button>
                        <h1 className="text-2xl font-bold text-gray-800">{tree?.name}</h1>
                    </div>
                </div>
            </nav>

            <div className="max-w-7xl mx-auto px-4 py-8">
                <h2 className="text-xl font-bold mb-4">Personas en el árbol:</h2>

                {persons.length === 0 ? (
                    <p className="text-gray-500">No hay personas en este árbol aún.</p>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {persons.map((person) => (
                            <div key={person.id} className="bg-white p-4 rounded-lg shadow">
                                <h3 className="font-bold">{person.name}</h3>
                                <p className="text-sm text-gray-600">Género: {person.gender || 'No especificado'}</p>
                                <p className="text-sm text-gray-600">Padre ID: {person.parent_id || 'Raíz'}</p>
                                <p className="text-sm text-gray-600">Hijos: {person.children_ids.length}</p>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default TreePage;