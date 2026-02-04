import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getTree, getTreePersons, createPerson, updatePerson, deletePerson } from '../services/api';

const TreePage = () => {
    const { treeId } = useParams();
    const navigate = useNavigate();
    const [tree, setTree] = useState(null);
    const [persons, setPersons] = useState([]);
    const [loading, setLoading] = useState(true);
    
    // Modales
    const [showAddModal, setShowAddModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [selectedPerson, setSelectedPerson] = useState(null);
    
    // Form data
    const [formData, setFormData] = useState({
        name: '',
        gender: '',
        parent_id: null,
        children_ids: []
    });
    
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);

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

    // =====================================================
    // HELPERS
    // =====================================================
    
    const getPersonName = (personId) => {
        const person = persons.find(p => p.id === personId);
        return person ? person.name : 'Desconocido';
    };

    const getAvailableParents = (currentPersonId = null) => {
        // Padres disponibles: todos excepto la persona misma y sus descendientes
        return persons.filter(p => {
            if (currentPersonId && p.id === currentPersonId) return false;
            if (currentPersonId && isDescendant(currentPersonId, p.id)) return false;
            return true;
        });
    };

    const getAvailableChildren = (currentPersonId = null) => {
        // Hijos disponibles: personas sin padre o hijos actuales de esta persona
        // PERO que NO sean ancestros (padre, abuelo, etc.) de la persona actual
        return persons.filter(p => {
            if (currentPersonId && p.id === currentPersonId) return false;
            if (currentPersonId && isAncestor(p.id, currentPersonId)) return false; // No puede ser ancestro
            if (!p.parent_id) return true; // Sin padre
            if (currentPersonId && p.parent_id === currentPersonId) return true; // Ya es hijo
            return false;
        });
    };

    const isDescendant = (ancestorId, personId) => {
        // Verifica si personId es descendiente de ancestorId
        const person = persons.find(p => p.id === personId);
        if (!person || !person.parent_id) return false;
        if (person.parent_id === ancestorId) return true;
        return isDescendant(ancestorId, person.parent_id);
    };

    const isAncestor = (personId, descendantId) => {
        // Verifica si personId es ancestro de descendantId
        // Un ancestro es: padre, abuelo, bisabuelo, etc.
        const descendant = persons.find(p => p.id === descendantId);
        if (!descendant || !descendant.parent_id) return false;
        if (descendant.parent_id === personId) return true;
        return isAncestor(personId, descendant.parent_id);
    };

    const getRootPersons = () => {
        return persons.filter(p => !p.parent_id);
    };

    const getGenderColor = (gender) => {
        switch (gender) {
            case 'male': return 'bg-blue-100 border-blue-300 text-blue-800';
            case 'female': return 'bg-pink-100 border-pink-300 text-pink-800';
            case 'other': return 'bg-purple-100 border-purple-300 text-purple-800';
            default: return 'bg-gray-100 border-gray-300 text-gray-800';
        }
    };

    const getGenderIcon = (gender) => {
        switch (gender) {
            case 'male': return '♂';
            case 'female': return '♀';
            case 'other': return '⚧';
            default: return '?';
        }
    };

    // =====================================================
    // VALIDACIONES
    // =====================================================
    
    const validateForm = () => {
        const newErrors = {};
        
        if (!formData.name.trim()) {
            newErrors.name = 'El nombre es requerido';
        }
        
        if (formData.parent_id && selectedPerson && formData.parent_id === selectedPerson.id) {
            newErrors.parent_id = 'Una persona no puede ser su propio padre';
        }
        
        if (formData.children_ids.includes(selectedPerson?.id)) {
            newErrors.children_ids = 'Una persona no puede ser su propio hijo';
        }
        
        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    // =====================================================
    // HANDLERS - AGREGAR PERSONA
    // =====================================================
    
    const handleOpenAddModal = () => {
        setFormData({
            name: '',
            gender: '',
            parent_id: null,
            children_ids: []
        });
        setErrors({});
        setShowAddModal(true);
    };

    const handleAddPerson = async (e) => {
        e.preventDefault();
        
        if (!validateForm()) return;
        
        setSubmitting(true);
        try {
            const dataToSend = {
                name: formData.name.trim(),
                gender: formData.gender || null,
                parent_id: formData.parent_id || null,
                children_ids: formData.children_ids.length > 0 ? formData.children_ids : []
            };
            
            await createPerson(treeId, dataToSend);
            await loadTreeData();
            setShowAddModal(false);
        } catch (error) {
            console.error('Error creating person:', error);
            setErrors({ submit: error.response?.data?.detail || 'Error al crear persona' });
        } finally {
            setSubmitting(false);
        }
    };

    // =====================================================
    // HANDLERS - EDITAR PERSONA
    // =====================================================
    
    const handleOpenEditModal = (person) => {
        setSelectedPerson(person);
        setFormData({
            name: person.name,
            gender: person.gender || '',
            parent_id: person.parent_id || null,
            children_ids: person.children_ids || []
        });
        setErrors({});
        setShowEditModal(true);
    };

    const handleEditPerson = async (e) => {
        e.preventDefault();
        
        if (!validateForm()) return;
        
        setSubmitting(true);
        try {
            const dataToSend = {
                name: formData.name.trim(),
                gender: formData.gender || null,
                parent_id: formData.parent_id === null ? 0 : formData.parent_id, // 0 = sin padre
                children_ids: formData.children_ids
            };
            
            await updatePerson(treeId, selectedPerson.id, dataToSend);
            await loadTreeData();
            setShowEditModal(false);
        } catch (error) {
            console.error('Error updating person:', error);
            setErrors({ submit: error.response?.data?.detail || 'Error al actualizar persona' });
        } finally {
            setSubmitting(false);
        }
    };

    // =====================================================
    // HANDLERS - ELIMINAR PERSONA
    // =====================================================
    
    const handleOpenDeleteModal = (person) => {
        setSelectedPerson(person);
        setShowDeleteModal(true);
    };

    const handleDeletePerson = async () => {
        setSubmitting(true);
        try {
            await deletePerson(treeId, selectedPerson.id);
            await loadTreeData();
            setShowDeleteModal(false);
        } catch (error) {
            console.error('Error deleting person:', error);
            alert('Error al eliminar persona');
        } finally {
            setSubmitting(false);
        }
    };

    // =====================================================
    // HANDLERS - FORM
    // =====================================================
    
    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: value
        }));
        // Limpiar error del campo
        if (errors[name]) {
            setErrors(prev => ({ ...prev, [name]: null }));
        }
    };

    const handleParentChange = (e) => {
        const value = e.target.value === '' ? null : parseInt(e.target.value);
        setFormData(prev => ({
            ...prev,
            parent_id: value
        }));
        if (errors.parent_id) {
            setErrors(prev => ({ ...prev, parent_id: null }));
        }
    };

    const handleChildrenChange = (childId) => {
        setFormData(prev => {
            const isSelected = prev.children_ids.includes(childId);
            return {
                ...prev,
                children_ids: isSelected
                    ? prev.children_ids.filter(id => id !== childId)
                    : [...prev.children_ids, childId]
            };
        });
        if (errors.children_ids) {
            setErrors(prev => ({ ...prev, children_ids: null }));
        }
    };

    // =====================================================
    // RENDER
    // =====================================================

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-xl text-gray-600">Cargando árbol...</div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-50">
            {/* NAVIGATION */}
            <nav className="bg-white shadow-sm">
                <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
                    <div className="flex items-center gap-4">
                        <button
                            onClick={() => navigate('/dashboard')}
                            className="text-blue-600 hover:text-blue-700 font-medium"
                        >
                            ← Volver
                        </button>
                        <h1 className="text-2xl font-bold text-gray-800">{tree?.name}</h1>
                    </div>
                    <button
                        onClick={handleOpenAddModal}
                        className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition"
                    >
                        + Agregar Persona
                    </button>
                </div>
            </nav>

            {/* MAIN CONTENT */}
            <div className="max-w-7xl mx-auto px-4 py-8">
                <div className="mb-6 flex items-center justify-between">
                    <h2 className="text-xl font-bold text-gray-800">
                        Personas en el árbol ({persons.length})
                    </h2>
                    <div className="flex gap-4 text-sm">
                        <div className="flex items-center gap-2">
                            <span className="w-4 h-4 bg-blue-100 border-2 border-blue-300 rounded"></span>
                            <span className="text-gray-600">Masculino</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="w-4 h-4 bg-pink-100 border-2 border-pink-300 rounded"></span>
                            <span className="text-gray-600">Femenino</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="w-4 h-4 bg-purple-100 border-2 border-purple-300 rounded"></span>
                            <span className="text-gray-600">Otro</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="w-4 h-4 bg-yellow-100 border-2 border-yellow-400 rounded"></span>
                            <span className="text-gray-600">Raíz</span>
                        </div>
                    </div>
                </div>

                {persons.length === 0 ? (
                    <div className="bg-white rounded-lg shadow p-12 text-center">
                        <p className="text-gray-500 text-lg mb-4">No hay personas en este árbol aún.</p>
                        <button
                            onClick={handleOpenAddModal}
                            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition"
                        >
                            Agregar la primera persona
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {persons.map((person) => {
                            const isRoot = !person.parent_id;
                            return (
                                <div
                                    key={person.id}
                                    className={`bg-white rounded-lg shadow hover:shadow-lg transition border-2 ${
                                        isRoot ? 'border-yellow-400' : getGenderColor(person.gender).split(' ')[1]
                                    }`}
                                >
                                    <div className={`p-4 rounded-t-lg ${getGenderColor(person.gender)}`}>
                                        <div className="flex items-center justify-between mb-2">
                                            <div className="flex items-center gap-2">
                                                <span className="text-2xl">{getGenderIcon(person.gender)}</span>
                                                <h3 className="font-bold text-lg">{person.name}</h3>
                                            </div>
                                            {isRoot && (
                                                <span className="bg-yellow-400 text-yellow-900 text-xs px-2 py-1 rounded-full font-semibold">
                                                    RAÍZ
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-sm opacity-80">
                                            {person.gender === 'male' ? 'Masculino' : 
                                             person.gender === 'female' ? 'Femenino' : 
                                             person.gender === 'other' ? 'Otro' : 'No especificado'}
                                        </p>
                                    </div>
                                    
                                    <div className="p-4 space-y-2">
                                        {/* PADRE */}
                                        <div className="flex items-start gap-2">
                                            <span className="text-gray-500 text-sm font-medium min-w-[60px]">Padre:</span>
                                            <span className="text-sm text-gray-700">
                                                {person.parent_id ? getPersonName(person.parent_id) : (
                                                    <span className="italic text-gray-400">Sin padre (raíz)</span>
                                                )}
                                            </span>
                                        </div>
                                        
                                        {/* HIJOS */}
                                        <div className="flex items-start gap-2">
                                            <span className="text-gray-500 text-sm font-medium min-w-[60px]">Hijos:</span>
                                            <div className="text-sm text-gray-700">
                                                {person.children_ids.length > 0 ? (
                                                    <ul className="list-disc list-inside">
                                                        {person.children_ids.map(childId => (
                                                            <li key={childId}>{getPersonName(childId)}</li>
                                                        ))}
                                                    </ul>
                                                ) : (
                                                    <span className="italic text-gray-400">Sin hijos</span>
                                                )}
                                            </div>
                                        </div>
                                        
                                        {/* ACCIONES */}
                                        <div className="flex gap-2 pt-2 border-t">
                                            <button
                                                onClick={() => handleOpenEditModal(person)}
                                                className="flex-1 bg-blue-50 text-blue-700 px-3 py-2 rounded hover:bg-blue-100 transition text-sm font-medium"
                                            >
                                                Editar
                                            </button>
                                            <button
                                                onClick={() => handleOpenDeleteModal(person)}
                                                className="flex-1 bg-red-50 text-red-700 px-3 py-2 rounded hover:bg-red-100 transition text-sm font-medium"
                                            >
                                                Eliminar
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* =====================================================
                MODAL - AGREGAR PERSONA
            ===================================================== */}
            {showAddModal && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto">
                        <div className="p-6">
                            <h2 className="text-2xl font-bold mb-4 text-gray-800">Agregar Persona</h2>
                            
                            <form onSubmit={handleAddPerson} className="space-y-4">
                                {/* NOMBRE */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Nombre <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        name="name"
                                        value={formData.name}
                                        onChange={handleInputChange}
                                        className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                            errors.name ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                        }`}
                                        placeholder="Ej: Juan Pérez"
                                    />
                                    {errors.name && <p className="text-red-500 text-sm mt-1">{errors.name}</p>}
                                </div>

                                {/* GÉNERO */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Género
                                    </label>
                                    <select
                                        name="gender"
                                        value={formData.gender}
                                        onChange={handleInputChange}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                        <option value="">No especificado</option>
                                        <option value="male">Masculino</option>
                                        <option value="female">Femenino</option>
                                        <option value="other">Otro</option>
                                    </select>
                                </div>

                                {/* PADRE/MADRE */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Padre/Madre
                                    </label>
                                    <select
                                        value={formData.parent_id || ''}
                                        onChange={handleParentChange}
                                        className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                            errors.parent_id ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                        }`}
                                    >
                                        <option value="">Sin padre (será raíz)</option>
                                        {getAvailableParents().map(person => (
                                            <option key={person.id} value={person.id}>
                                                {person.name}
                                            </option>
                                        ))}
                                    </select>
                                    {errors.parent_id && <p className="text-red-500 text-sm mt-1">{errors.parent_id}</p>}
                                </div>

                                {/* HIJOS */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Hijos (opcional)
                                    </label>
                                    <div className="border border-gray-300 rounded-lg p-3 max-h-40 overflow-y-auto">
                                        {getAvailableChildren().length === 0 ? (
                                            <p className="text-sm text-gray-500 italic">No hay personas disponibles</p>
                                        ) : (
                                            getAvailableChildren().map(person => (
                                                <label key={person.id} className="flex items-center gap-2 py-1 cursor-pointer hover:bg-gray-50 rounded px-2">
                                                    <input
                                                        type="checkbox"
                                                        checked={formData.children_ids.includes(person.id)}
                                                        onChange={() => handleChildrenChange(person.id)}
                                                        className="rounded text-blue-600 focus:ring-blue-500"
                                                    />
                                                    <span className="text-sm">{person.name}</span>
                                                </label>
                                            ))
                                        )}
                                    </div>
                                    {errors.children_ids && <p className="text-red-500 text-sm mt-1">{errors.children_ids}</p>}
                                </div>

                                {/* ERROR GENERAL */}
                                {errors.submit && (
                                    <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
                                        {errors.submit}
                                    </div>
                                )}

                                {/* BOTONES */}
                                <div className="flex gap-3 pt-4">
                                    <button
                                        type="button"
                                        onClick={() => setShowAddModal(false)}
                                        className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition"
                                        disabled={submitting}
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        type="submit"
                                        className="flex-1 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition disabled:opacity-50"
                                        disabled={submitting}
                                    >
                                        {submitting ? 'Guardando...' : 'Agregar'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* =====================================================
                MODAL - EDITAR PERSONA
            ===================================================== */}
            {showEditModal && selectedPerson && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto">
                        <div className="p-6">
                            <h2 className="text-2xl font-bold mb-4 text-gray-800">Editar Persona</h2>
                            
                            <form onSubmit={handleEditPerson} className="space-y-4">
                                {/* NOMBRE */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Nombre <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        name="name"
                                        value={formData.name}
                                        onChange={handleInputChange}
                                        className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                            errors.name ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                        }`}
                                        placeholder="Ej: Juan Pérez"
                                    />
                                    {errors.name && <p className="text-red-500 text-sm mt-1">{errors.name}</p>}
                                </div>

                                {/* GÉNERO */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Género
                                    </label>
                                    <select
                                        name="gender"
                                        value={formData.gender}
                                        onChange={handleInputChange}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                        <option value="">No especificado</option>
                                        <option value="male">Masculino</option>
                                        <option value="female">Femenino</option>
                                        <option value="other">Otro</option>
                                    </select>
                                </div>

                                {/* PADRE/MADRE */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Padre/Madre
                                    </label>
                                    <select
                                        value={formData.parent_id || ''}
                                        onChange={handleParentChange}
                                        className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                            errors.parent_id ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                        }`}
                                    >
                                        <option value="">Sin padre (será raíz)</option>
                                        {getAvailableParents(selectedPerson.id).map(person => (
                                            <option key={person.id} value={person.id}>
                                                {person.name}
                                            </option>
                                        ))}
                                    </select>
                                    {errors.parent_id && <p className="text-red-500 text-sm mt-1">{errors.parent_id}</p>}
                                    <p className="text-xs text-gray-500 mt-1">
                                        Nota: No puedes seleccionar a esta persona ni a sus descendientes como padre
                                    </p>
                                </div>

                                {/* HIJOS */}
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Hijos
                                    </label>
                                    <div className="border border-gray-300 rounded-lg p-3 max-h-40 overflow-y-auto">
                                        {getAvailableChildren(selectedPerson.id).length === 0 ? (
                                            <p className="text-sm text-gray-500 italic">No hay personas disponibles</p>
                                        ) : (
                                            getAvailableChildren(selectedPerson.id).map(person => (
                                                <label key={person.id} className="flex items-center gap-2 py-1 cursor-pointer hover:bg-gray-50 rounded px-2">
                                                    <input
                                                        type="checkbox"
                                                        checked={formData.children_ids.includes(person.id)}
                                                        onChange={() => handleChildrenChange(person.id)}
                                                        className="rounded text-blue-600 focus:ring-blue-500"
                                                    />
                                                    <span className="text-sm">{person.name}</span>
                                                </label>
                                            ))
                                        )}
                                    </div>
                                    {errors.children_ids && <p className="text-red-500 text-sm mt-1">{errors.children_ids}</p>}
                                </div>

                                {/* ERROR GENERAL */}
                                {errors.submit && (
                                    <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
                                        {errors.submit}
                                    </div>
                                )}

                                {/* BOTONES */}
                                <div className="flex gap-3 pt-4">
                                    <button
                                        type="button"
                                        onClick={() => setShowEditModal(false)}
                                        className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition"
                                        disabled={submitting}
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        type="submit"
                                        className="flex-1 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition disabled:opacity-50"
                                        disabled={submitting}
                                    >
                                        {submitting ? 'Guardando...' : 'Guardar Cambios'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* =====================================================
                MODAL - ELIMINAR PERSONA
            ===================================================== */}
            {showDeleteModal && selectedPerson && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg shadow-xl max-w-md w-full">
                        <div className="p-6">
                            <h2 className="text-2xl font-bold mb-4 text-gray-800">Confirmar Eliminación</h2>
                            
                            <div className="mb-6">
                                <p className="text-gray-700 mb-3">
                                    ¿Estás seguro de que deseas eliminar a <strong>{selectedPerson.name}</strong>?
                                </p>
                                
                                {selectedPerson.children_ids.length > 0 && (
                                    <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                                        <p className="text-yellow-800 font-medium mb-2">⚠️ Advertencia:</p>
                                        <p className="text-yellow-700 text-sm">
                                            Esta persona tiene {selectedPerson.children_ids.length} hijo(s). 
                                            Al eliminarla, sus hijos quedarán sin padre asignado (como raíces).
                                        </p>
                                    </div>
                                )}
                                
                                <p className="text-gray-600 text-sm mt-3">
                                    Esta acción no se puede deshacer.
                                </p>
                            </div>

                            <div className="flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowDeleteModal(false)}
                                    className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition"
                                    disabled={submitting}
                                >
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleDeletePerson}
                                    className="flex-1 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition disabled:opacity-50"
                                    disabled={submitting}
                                >
                                    {submitting ? 'Eliminando...' : 'Eliminar'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default TreePage;