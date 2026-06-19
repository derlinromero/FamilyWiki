import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
    createPerson,
    createOrRegenerateBranchLink,
    deletePerson,
    exportTreeAsText,
    getTree,
    getTreeBranches,
    getTreePersons,
    lockBranchLink,
    setTreeRoot,
    unlockBranchLink,
    updatePerson,
} from '../services/api';
import FamilyTree from '../components/FamilyTree';
import ShareModal from '../components/ShareModal';

const TreePage = () => {
    const { treeId } = useParams();
    const navigate = useNavigate();

    const [tree, setTree] = useState(null);
    const [persons, setPersons] = useState([]);
    const [branches, setBranches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [settingRoot, setSettingRoot] = useState(false);
    const [branchActionPersonId, setBranchActionPersonId] = useState(null);
    const [rootSelection, setRootSelection] = useState('');
    const [rootError, setRootError] = useState('');
    const [branchActionError, setBranchActionError] = useState('');
    const [branchActionSuccess, setBranchActionSuccess] = useState('');
    const [exportingText, setExportingText] = useState(false);
    const [exportingPdf, setExportingPdf] = useState(false);
    const familyTreeRef = useRef(null);

    const [showAddModal, setShowAddModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [selectedPerson, setSelectedPerson] = useState(null);
    const [showShareModal, setShowShareModal] = useState(false);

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
        setLoading(true);
        try {
            const [treeResponse, personsResponse, branchesResponse] = await Promise.all([
                getTree(treeId),
                getTreePersons(treeId),
                getTreeBranches(treeId)
            ]);
            setTree(treeResponse.data);
            setPersons(personsResponse.data);
            setBranches(branchesResponse.data);
            setRootSelection(treeResponse.data.root_person_id ? String(treeResponse.data.root_person_id) : '');
        } catch (error) {
            console.error('Error loading tree:', error);
        } finally {
            setLoading(false);
        }
    };

    const personsById = useMemo(
        () => Object.fromEntries(persons.map(person => [person.id, person])),
        [persons]
    );

    const childrenMap = useMemo(() => {
        const map = {};
        persons.forEach(person => {
            map[person.id] = person.children_ids || [];
        });
        return map;
    }, [persons]);

    const candidateRoots = useMemo(
        () => persons.filter(person => persons.every(other => person.id === other.id || isAncestor(person.id, other.id))),
        [persons]
    );

    function isDescendant(ancestorId, personId) {
        const person = personsById[personId];
        if (!person || !person.parent_id) return false;
        if (person.parent_id === ancestorId) return true;
        return isDescendant(ancestorId, person.parent_id);
    }

    function isAncestor(personId, descendantId) {
        const descendant = personsById[descendantId];
        if (!descendant || !descendant.parent_id) return false;
        if (descendant.parent_id === personId) return true;
        return isAncestor(personId, descendant.parent_id);
    }

    const getReachableIds = (rootId) => {
        if (!rootId) return new Set();

        const visited = new Set();
        const queue = [rootId];

        while (queue.length > 0) {
            const currentId = queue.shift();
            if (visited.has(currentId)) continue;
            visited.add(currentId);
            (childrenMap[currentId] || []).forEach(childId => queue.push(childId));
        }

        return visited;
    };

    const treeRoot = tree?.root_person_id ? personsById[tree.root_person_id] : null;
    const reachableFromRoot = useMemo(
        () => getReachableIds(tree?.root_person_id),
        [tree?.root_person_id, childrenMap]
    );
    const outsideRootPersons = useMemo(
        () => tree?.root_person_id ? persons.filter(person => !reachableFromRoot.has(person.id)) : [],
        [persons, reachableFromRoot, tree?.root_person_id]
    );

    const getAvailableParents = (currentPersonId = null) => {
        return persons.filter(person => {
            if (currentPersonId && person.id === currentPersonId) return false;
            if (currentPersonId && isDescendant(currentPersonId, person.id)) return false;
            return true;
        });
    };

    const getAvailableChildren = (currentPersonId = null) => {
        return persons.filter(person => {
            if (currentPersonId && person.id === currentPersonId) return false;
            if (currentPersonId && isAncestor(person.id, currentPersonId)) return false;
            if (!person.parent_id) return true;
            if (currentPersonId && person.parent_id === currentPersonId) return true;
            return false;
        });
    };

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

        if (tree?.root_person_id && !selectedPerson && formData.parent_id === null) {
            newErrors.parent_id = 'Con una raíz definida, las nuevas personas deben colgar de alguien';
        }

        if (tree?.root_person_id && selectedPerson?.id !== tree.root_person_id && formData.parent_id === null) {
            newErrors.parent_id = 'Solo la persona raíz puede quedar sin padre';
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleOpenShareModal = () => {
        setShowShareModal(true);
    };

    const handleOpenAddModal = () => {
        setFormData({
            name: '',
            gender: '',
            parent_id: tree?.root_person_id || null,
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
            await createPerson(treeId, {
                name: formData.name.trim(),
                gender: formData.gender || null,
                parent_id: formData.parent_id || null,
                children_ids: formData.children_ids.length > 0 ? formData.children_ids : []
            });
            await loadTreeData();
            setShowAddModal(false);
        } catch (error) {
            console.error('Error creating person:', error);
            setErrors({ submit: error.response?.data?.detail || 'Error al crear persona' });
        } finally {
            setSubmitting(false);
        }
    };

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
            await updatePerson(treeId, selectedPerson.id, {
                name: formData.name.trim(),
                gender: formData.gender || null,
                parent_id: formData.parent_id === null ? 0 : formData.parent_id,
                children_ids: formData.children_ids
            });
            await loadTreeData();
            setShowEditModal(false);
        } catch (error) {
            console.error('Error updating person:', error);
            setErrors({ submit: error.response?.data?.detail || 'Error al actualizar persona' });
        } finally {
            setSubmitting(false);
        }
    };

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
            setShowEditModal(false);
        } catch (error) {
            console.error('Error deleting person:', error);
            alert(error.response?.data?.detail || 'Error al eliminar persona');
        } finally {
            setSubmitting(false);
        }
    };

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
        if (errors[name]) {
            setErrors(prev => ({ ...prev, [name]: null }));
        }
    };

    const handleParentChange = (e) => {
        const value = e.target.value === '' ? null : parseInt(e.target.value, 10);
        setFormData(prev => ({ ...prev, parent_id: value }));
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

    const handleSetRoot = async () => {
        if (!rootSelection) {
            setRootError('Selecciona una persona para definir la raíz');
            return;
        }

        setSettingRoot(true);
        setRootError('');
        try {
            await setTreeRoot(treeId, parseInt(rootSelection, 10));
            await loadTreeData();
        } catch (error) {
            console.error('Error setting root:', error);
            setRootError(error.response?.data?.detail || 'No se pudo definir la raíz');
        } finally {
            setSettingRoot(false);
        }
    };

    const getBranchPublicUrl = (token) => `${window.location.origin}/branch/${token}`;
    const formatBranchDate = (value) => (
        value
            ? new Intl.DateTimeFormat('es', {
                dateStyle: 'medium',
                timeStyle: 'short',
            }).format(new Date(value))
            : null
    );

    const handleGenerateBranchLink = async (branch) => {
        setBranchActionPersonId(branch.person_id);
        setBranchActionError('');
        setBranchActionSuccess('');
        try {
            await createOrRegenerateBranchLink(treeId, branch.person_id);
            await loadTreeData();
            setBranchActionSuccess(`Link listo para ${branch.name}.`);
        } catch (error) {
            console.error('Error generating branch link:', error);
            setBranchActionError(error.response?.data?.detail || 'No se pudo generar el link de la rama');
        } finally {
            setBranchActionPersonId(null);
        }
    };

    const handleCopyBranchLink = async (branch) => {
        if (!branch.branch_link?.token) {
            return;
        }

        setBranchActionError('');
        setBranchActionSuccess('');
        try {
            await navigator.clipboard.writeText(getBranchPublicUrl(branch.branch_link.token));
            setBranchActionSuccess(`Link copiado para ${branch.name}.`);
        } catch (error) {
            console.error('Error copying branch link:', error);
            setBranchActionError('No se pudo copiar el link al portapapeles');
        }
    };

    const handleToggleBranchLock = async (branch) => {
        if (!branch.branch_link) {
            return;
        }

        const isLocked = branch.branch_link.status === 'locked';
        setBranchActionPersonId(branch.person_id);
        setBranchActionError('');
        setBranchActionSuccess('');
        try {
            if (isLocked) {
                await unlockBranchLink(treeId, branch.person_id);
                setBranchActionSuccess(`Rama desbloqueada para ${branch.name}.`);
            } else {
                await lockBranchLink(treeId, branch.person_id);
                setBranchActionSuccess(`Rama bloqueada para ${branch.name}.`);
            }
            await loadTreeData();
        } catch (error) {
            console.error('Error toggling branch lock:', error);
            setBranchActionError(error.response?.data?.detail || 'No se pudo actualizar el estado de la rama');
        } finally {
            setBranchActionPersonId(null);
        }
    };

    const handleReviewBranch = (branch) => {
        const person = personsById[branch.person_id];
        if (!person) {
            setBranchActionError('No se encontró la persona raíz de esa rama');
            return;
        }
        handleOpenEditModal(person);
    };

    const getExportFileBaseName = () => {
        const normalized = (tree?.name || 'arbol')
            .trim()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9._-]+/g, '_')
            .replace(/^[_\.]+|[_\.]+$/g, '');

        return normalized || 'arbol';
    };

    const downloadBlob = (blob, fileName) => {
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(url);
    };

    const handleExportText = async () => {
        setBranchActionError('');
        setBranchActionSuccess('');
        setExportingText(true);
        try {
            const response = await exportTreeAsText(treeId);
            downloadBlob(response.data, `${getExportFileBaseName()}.txt`);
            setBranchActionSuccess('Exportación TXT lista.');
        } catch (error) {
            console.error('Error exporting tree as text:', error);
            setBranchActionError(error.response?.data?.detail || 'No se pudo exportar el árbol en TXT');
        } finally {
            setExportingText(false);
        }
    };

    const handleExportPdf = async () => {
        setBranchActionError('');
        setBranchActionSuccess('');
        setExportingPdf(true);
        try {
            await familyTreeRef.current?.exportAsPdf(`${getExportFileBaseName()}.pdf`);
            setBranchActionSuccess('Exportación PDF lista.');
        } catch (error) {
            console.error('Error exporting tree as PDF:', error);
            setBranchActionError(error.message || 'No se pudo exportar el árbol en PDF');
        } finally {
            setExportingPdf(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <div className="text-xl text-gray-600">Cargando árbol...</div>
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
                            className="text-blue-600 hover:text-blue-700 font-medium"
                        >
                            ← Volver
                        </button>
                        <h1 className="text-2xl font-bold text-gray-800">{tree?.name}</h1>
                        <span className="text-sm text-gray-500">
                            ({persons.length} {persons.length === 1 ? 'persona' : 'personas'})
                        </span>
                    </div>
                    <div className="flex gap-3">
                        <button
                            onClick={handleExportText}
                            disabled={exportingText || persons.length === 0 || !tree?.root_person_id}
                            className="bg-white text-gray-700 px-4 py-2 rounded-lg border border-gray-300 hover:bg-gray-50 transition font-medium disabled:opacity-50"
                        >
                            {exportingText ? 'Exportando TXT...' : 'Exportar TXT'}
                        </button>
                        <button
                            onClick={handleExportPdf}
                            disabled={exportingPdf || persons.length === 0 || !tree?.root_person_id}
                            className="bg-white text-gray-700 px-4 py-2 rounded-lg border border-gray-300 hover:bg-gray-50 transition font-medium disabled:opacity-50"
                        >
                            {exportingPdf ? 'Exportando PDF...' : 'Exportar PDF'}
                        </button>
                        <button
                            onClick={handleOpenShareModal}
                            className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition font-medium flex items-center gap-2"
                        >
                            <span>🔗</span>
                            Compartir
                        </button>
                        <button
                            onClick={handleOpenAddModal}
                            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition font-medium"
                        >
                            + Agregar Persona
                        </button>
                    </div>
                </div>
            </nav>

            <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
                <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
                    <div className="bg-white rounded-lg shadow p-5">
                        <h2 className="text-lg font-semibold text-gray-800 mb-3">Raíz del árbol</h2>
                        {treeRoot ? (
                            <div className="space-y-3">
                                <div className="flex items-center justify-between gap-3 border border-amber-200 bg-amber-50 rounded-lg px-4 py-3">
                                    <div>
                                        <p className="text-sm text-amber-800">Raíz actual</p>
                                        <p className="font-semibold text-amber-950">{treeRoot.name}</p>
                                    </div>
                                    <span className="text-xs font-medium text-amber-800 bg-amber-100 px-2 py-1 rounded-full">
                                        ID {treeRoot.id}
                                    </span>
                                </div>
                                <p className="text-sm text-gray-600">
                                    Toda persona del árbol debe quedar dentro del subárbol de esta raíz.
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <p className="text-sm text-gray-600">
                                    Define una raíz solo cuando todo el árbol ya quede contenido dentro de esa persona.
                                </p>
                                <div className="flex gap-3">
                                    <select
                                        value={rootSelection}
                                        onChange={(e) => setRootSelection(e.target.value)}
                                        className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    >
                                        <option value="">Selecciona una persona</option>
                                        {candidateRoots.map(person => (
                                            <option key={person.id} value={person.id}>
                                                {person.name}
                                            </option>
                                        ))}
                                    </select>
                                    <button
                                        onClick={handleSetRoot}
                                        disabled={settingRoot || !rootSelection}
                                        className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50"
                                    >
                                        {settingRoot ? 'Guardando...' : 'Definir raíz'}
                                    </button>
                                </div>
                                {candidateRoots.length === 0 && persons.length > 0 && (
                                    <div className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                                        No hay una persona que cubra todo el árbol todavía. Reubica o elimina nodos sueltos primero.
                                    </div>
                                )}
                                {rootError && (
                                    <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                                        {rootError}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="bg-white rounded-lg shadow p-5">
                        <h2 className="text-lg font-semibold text-gray-800 mb-3">Ramas principales</h2>
                        {branchActionError && (
                            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 mb-3">
                                {branchActionError}
                            </div>
                        )}
                        {branchActionSuccess && (
                            <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3 mb-3">
                                {branchActionSuccess}
                            </div>
                        )}
                        {!tree?.root_person_id ? (
                            <p className="text-sm text-gray-500">Define la raíz para identificar las ramas principales.</p>
                        ) : branches.length === 0 ? (
                            <p className="text-sm text-gray-500">La raíz aún no tiene hijos directos.</p>
                        ) : (
                            <div className="space-y-3">
                                {branches.map(branch => (
                                    <div key={branch.person_id} className="border border-gray-200 rounded-lg px-4 py-3 flex items-center justify-between gap-3">
                                        <div>
                                            <p className="font-medium text-gray-800">{branch.name}</p>
                                            <p className="text-sm text-gray-500">
                                                {branch.descendants_count} descendiente{branch.descendants_count === 1 ? '' : 's'} debajo de esta rama
                                            </p>
                                            <p className="text-xs text-gray-500 mt-1">
                                                Estado: {branch.branch_link?.status || 'sin link'}
                                            </p>
                                            {branch.branch_link?.published_at && (
                                                <p className="text-xs text-gray-500">
                                                    Publicada: {formatBranchDate(branch.branch_link.published_at)}
                                                </p>
                                            )}
                                            {branch.branch_link?.locked_at && (
                                                <p className="text-xs text-gray-500">
                                                    Bloqueada: {formatBranchDate(branch.branch_link.locked_at)}
                                                </p>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-2 flex-wrap justify-end">
                                            <span className="text-xs font-medium text-gray-600 bg-gray-100 px-2 py-1 rounded-full">
                                                Persona #{branch.person_id}
                                            </span>
                                            <button
                                                onClick={() => handleReviewBranch(branch)}
                                                className="px-3 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50"
                                            >
                                                Revisar rama
                                            </button>
                                            <button
                                                onClick={() => handleGenerateBranchLink(branch)}
                                                disabled={branchActionPersonId === branch.person_id || branch.branch_link?.status === 'locked'}
                                                className="px-3 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 disabled:opacity-50"
                                            >
                                                {branchActionPersonId === branch.person_id
                                                    ? 'Generando...'
                                                    : branch.branch_link ? 'Regenerar link' : 'Generar link'}
                                            </button>
                                            <button
                                                onClick={() => handleCopyBranchLink(branch)}
                                                disabled={!branch.branch_link?.token}
                                                className="px-3 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                                            >
                                                Copiar link
                                            </button>
                                            {branch.branch_link?.status === 'published' && (
                                                <button
                                                    onClick={() => handleToggleBranchLock(branch)}
                                                    disabled={branchActionPersonId === branch.person_id}
                                                    className="px-3 py-2 rounded-lg border border-red-300 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                                                >
                                                    {branchActionPersonId === branch.person_id ? 'Bloqueando...' : 'Bloquear'}
                                                </button>
                                            )}
                                            {branch.branch_link?.status === 'locked' && (
                                                <button
                                                    onClick={() => handleToggleBranchLock(branch)}
                                                    disabled={branchActionPersonId === branch.person_id}
                                                    className="px-3 py-2 rounded-lg border border-emerald-300 text-sm font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                                                >
                                                    {branchActionPersonId === branch.person_id ? 'Desbloqueando...' : 'Desbloquear'}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </section>

                {tree?.root_person_id && outsideRootPersons.length > 0 && (
                    <section className="bg-red-50 border border-red-200 rounded-lg p-4">
                        <h2 className="text-sm font-semibold text-red-800 mb-2">Personas fuera de la raíz</h2>
                        <p className="text-sm text-red-700 mb-3">
                            Este árbol no puede quedar así. Reubica o elimina estas personas para cumplir la estructura de raíz única.
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {outsideRootPersons.map(person => (
                                <button
                                    key={person.id}
                                    onClick={() => handleOpenEditModal(person)}
                                    className="px-3 py-1.5 rounded-lg bg-white border border-red-200 text-red-800 text-sm hover:bg-red-100"
                                >
                                    {person.name}
                                </button>
                            ))}
                        </div>
                    </section>
                )}

                {persons.length === 0 ? (
                    <div className="bg-white rounded-lg shadow p-12 text-center">
                        <div className="text-6xl mb-4">🌳</div>
                        <p className="text-gray-500 text-lg mb-4">No hay personas en este árbol aún.</p>
                        <p className="text-gray-400 text-sm mb-6">Comienza agregando la primera persona de tu árbol genealógico.</p>
                        <button
                            onClick={handleOpenAddModal}
                            className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition font-medium"
                        >
                            Agregar Primera Persona
                        </button>
                    </div>
                ) : (
                    <>
                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                            <div className="flex items-start gap-3">
                                <span className="text-2xl">💡</span>
                                <div className="flex-1">
                                    <p className="text-blue-800 font-medium mb-1">Cómo usar el árbol</p>
                                    <ul className="text-blue-700 text-sm space-y-1">
                                        <li>• Click en una persona para editarla.</li>
                                        <li>• Arrastra para mover el árbol.</li>
                                        <li>• Usa scroll para zoom.</li>
                                        <li>• La raíz queda resaltada cuando ya fue definida.</li>
                                    </ul>
                                </div>
                            </div>
                        </div>

                        <FamilyTree ref={familyTreeRef} persons={persons} onPersonClick={handleOpenEditModal} />
                    </>
                )}
            </div>

            {showAddModal && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto">
                        <div className="p-6">
                            <h2 className="text-2xl font-bold mb-4 text-gray-800">Agregar Persona</h2>

                            <form onSubmit={handleAddPerson} className="space-y-4">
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
                                        <option value="">Sin padre</option>
                                        {getAvailableParents().map(person => (
                                            <option key={person.id} value={person.id}>
                                                {person.name}
                                            </option>
                                        ))}
                                    </select>
                                    {tree?.root_person_id && (
                                        <p className="text-xs text-gray-500 mt-1">
                                            Con una raíz definida, las nuevas personas deben agregarse dentro de esa estructura.
                                        </p>
                                    )}
                                    {errors.parent_id && <p className="text-red-500 text-sm mt-1">{errors.parent_id}</p>}
                                </div>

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

                                {errors.submit && (
                                    <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
                                        {errors.submit}
                                    </div>
                                )}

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

            {showEditModal && selectedPerson && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto">
                        <div className="p-6">
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="text-2xl font-bold text-gray-800">Editar Persona</h2>
                                <button
                                    onClick={() => {
                                        setShowEditModal(false);
                                        handleOpenDeleteModal(selectedPerson);
                                    }}
                                    className="text-red-600 hover:text-red-700 text-sm font-medium"
                                >
                                    Eliminar
                                </button>
                            </div>

                            <form onSubmit={handleEditPerson} className="space-y-4">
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

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Padre/Madre
                                    </label>
                                    <select
                                        value={formData.parent_id || ''}
                                        onChange={handleParentChange}
                                        disabled={selectedPerson.id === tree?.root_person_id}
                                        className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                            errors.parent_id ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                        } disabled:bg-gray-100 disabled:text-gray-500`}
                                    >
                                        <option value="">Sin padre</option>
                                        {getAvailableParents(selectedPerson.id).map(person => (
                                            <option key={person.id} value={person.id}>
                                                {person.name}
                                            </option>
                                        ))}
                                    </select>
                                    {selectedPerson.id === tree?.root_person_id ? (
                                        <p className="text-xs text-gray-500 mt-1">La raíz del árbol no puede convertirse en hija de otra persona.</p>
                                    ) : (
                                        <p className="text-xs text-gray-500 mt-1">No puedes seleccionar a esta persona ni a sus descendientes.</p>
                                    )}
                                    {errors.parent_id && <p className="text-red-500 text-sm mt-1">{errors.parent_id}</p>}
                                </div>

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

                                {errors.submit && (
                                    <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
                                        {errors.submit}
                                    </div>
                                )}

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
                                        <p className="text-yellow-800 font-medium mb-2">Advertencia</p>
                                        <p className="text-yellow-700 text-sm">
                                            Esta persona tiene descendientes conectados. Revisa la estructura después de eliminarla.
                                        </p>
                                    </div>
                                )}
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
                                    type="button"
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

            {showShareModal && tree && (
                <ShareModal tree={tree} onClose={() => setShowShareModal(false)} />
            )}
        </div>
    );
};

export default TreePage;
