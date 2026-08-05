import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/authContext";
import { getTrees, createTree, deleteTree } from '../services/api';
import { getTreeTheme } from '../utils/treeThemes';
import useDocumentTitle from '../utils/useDocumentTitle';

const Dashboard = () => {
    useDocumentTitle('Mis árboles | FamilyWiki');

    const [trees, setTrees] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [newTreeName, setNewTreeName] = useState('');
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        loadTrees();
    }, []);

    const loadTrees = async () => {
        try {
            const response = await getTrees();
            setTrees(response.data);
        } catch (error) {
            console.error('Error loading trees:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleCreateTree = async (e) => {
        e.preventDefault();
        if (!newTreeName.trim()) return;

        try {
            await createTree(newTreeName);
            setNewTreeName('');
            setShowCreateModal(false);
            loadTrees();
        } catch (error) {
            console.error('Error creating tree:', error);
        }
    };

    const handleDeleteTree = async (treeId) => {
        if (!window.confirm('¿Estás seguro de eliminar este árbol?')) return;

        try {
            await deleteTree(treeId);
            loadTrees();
        } catch (error) {
            console.error('Error deleteing tree:', error);
        }
    };

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <div className="text-xl">Cargando...</div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-50">
            {/* Navbar */}
            <nav className="bg-white shadow-sm">
                <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
                    <h1 className="text-2xl font-bold text-gray-800">FamilyWiki</h1>
                    <div className="flex items-center gap-4">
                        <span className="text-gray-600">{user?.email}</span>
                        <button
                            onClick={handleLogout}
                            className="px-4 py-2 text-red-600 hover:bg-red-50 rounded transition-colors"
                        >
                            Cerrar Sesión
                        </button>
                    </div>
                </div>
            </nav>

            {/* Main Content */}
            <div className="max-w-7xl mx-auto px-4 py-8">
                <div className="flex justify-between items-center mb-6">
                    <h2 className="text-3xl font-bold text-gray-800">Mis Árboles Genealógicos</h2>
                    <button
                        onClick={() => setShowCreateModal(true)}
                        className="bg-blue-600 text-white px-4 py-2 rounder hover:bg-blue-700 transition-colors"
                    >
                        + Crear Árbol
                    </button>
                </div>

                {trees.length === 0 ? (
                    <div className="text-center py-12">
                        <p className="text-gray-500 text-lg mb-4">No tienes árboles genealógicos aún</p>
                        <button
                            onClick={() => setShowCreateModal(true)}
                            className="text-blue-600 hover:text-blue-700 font-semibold"
                        >
                            Crear to primer árbol
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {trees.map((tree) => {
                            const theme = getTreeTheme(tree.public_theme);

                            return (
                            <div key={tree.id} className="bg-white p-6 rounded-lg shadow hover:shadow-lg transition-shadow">
                                <div className="mb-2 flex items-start justify-between gap-3">
                                    <h3 className="text-xl font-semibold">{tree.name}</h3>
                                    <span
                                        className={`mt-1 h-5 w-5 shrink-0 rounded-full border border-white shadow ${theme.swatch}`}
                                        aria-label={`Color característico: ${theme.name}`}
                                        title={`Color característico: ${theme.name}`}
                                    />
                                </div>
                                <p className="text-gray-500 text-sm mb-4">
                                    Creado: {new Date(tree.created_at).toLocaleDateString('es-ES')}
                                </p>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => navigate(`/tree/${tree.id}`)}
                                        className="flex-1 bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 transition-colors"
                                    >
                                        Ver/Editar
                                    </button>
                                    <button
                                        onClick={() => handleDeleteTree(tree.id)}
                                        className="px-4 py-2 text-red-600 hover:bg-red-50 rounded transition-colors"
                                    >
                                        🗑️
                                    </button>
                                </div>
                            </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Modal Crear Árbol */}
            {showCreateModal && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
                    <div className="bg-white p-6 rounder-lg shadow-xl max-w-md w-full mx-4">
                        <h3 className="text-2xl font-bold mb-4">Crear Nuevo Árbol</h3>
                        <form onSubmit={handleCreateTree}>
                            <div className="mb-4">
                                <label className="block text-gray-700 text-sm font-bold mb-2">
                                    Nombre del Árbol
                                </label>
                                <input
                                    type="text"
                                    value={newTreeName}
                                    onChange={(e) => setNewTreeName(e.target.value)}
                                    className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    placeholder="Ej: Familia Romero"
                                    required
                                />
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="submit"
                                    className="flex-1 bg-blue-600 text-white-py-2 px-4 rounded hover:bg-blue-700 transition-colors"
                                >
                                    Crear
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowCreateModal(false);
                                        setNewTreeName('');
                                    }}
                                    className="flex-1 bg-gray-300 text-gray-700 py-2 px-3 rounded hover:bg-gray-400 transtition-colors"
                                >
                                    Cancelar
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Dashboard;
