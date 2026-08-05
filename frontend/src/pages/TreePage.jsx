import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
    createOrRegenerateBranchLink,
    createChildForPerson,
    commitPersonPhoto,
    createPerson,
    createPersonPhotoUpload,
    deletePerson,
    exportTreeAsText,
    getTree,
    getTreeBranches,
    getTreePersons,
    lockBranchLink,
    setTreeFounders,
    removePersonPhoto,
    unlockBranchLink,
    updateTree,
    updatePerson,
} from '../services/api';
import FamilyTree, { PDF_EXPORT_IMAGE_ERROR_MESSAGE } from '../components/FamilyTree';
import TreeCanvasFrame from '../components/TreeCanvasFrame';
import { CompactDescendantStats, DetailedDescendantStats } from '../components/DescendantStats';
import PhotoUploader from '../components/PhotoUploader';
import ShareModal from '../components/ShareModal';
import { formatLongBirthDate, getTodayIsoDate, isFutureIsoDate } from '../utils/dates';
import { DEFAULT_TREE_THEME, TREE_THEMES, getTreeTheme } from '../utils/treeThemes';
import useDocumentTitle from '../utils/useDocumentTitle';

const emptyPersonForm = {
    name: '',
    gender: '',
    birth_date: '',
    progenitor_1_id: '',
    progenitor_2_id: '',
};

const emptyChildForm = {
    child: {
        name: '',
        gender: '',
        birth_date: '',
    },
};

const getProgenitorIds = (person) => person?.progenitor_ids || [];

const formatGender = (gender) => {
    switch (gender) {
        case 'male':
            return 'Masculino';
        case 'female':
            return 'Femenino';
        default:
            return 'Sin género';
    }
};

const TreePage = () => {
    const { treeId } = useParams();
    const navigate = useNavigate();

    const [tree, setTree] = useState(null);
    const [persons, setPersons] = useState([]);
    const [branches, setBranches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [settingFounders, setSettingFounders] = useState(false);
    const [founderSelection, setFounderSelection] = useState({
        founder_person_1_id: '',
        founder_person_2_id: '',
    });
    const [founderError, setFounderError] = useState('');
    const [founderSuccess, setFounderSuccess] = useState('');
    const [branchActionPersonId, setBranchActionPersonId] = useState(null);
    const [branchActionError, setBranchActionError] = useState('');
    const [branchActionSuccess, setBranchActionSuccess] = useState('');
    const [themeSaving, setThemeSaving] = useState(false);
    const [themeError, setThemeError] = useState('');
    const [themeSuccess, setThemeSuccess] = useState('');
    const [exportingText, setExportingText] = useState(false);
    const [exportingPdf, setExportingPdf] = useState(false);
    const familyTreeRef = useRef(null);

    const [showAddModal, setShowAddModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [showEditFields, setShowEditFields] = useState(false);
    const [showAddChildModal, setShowAddChildModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [selectedPerson, setSelectedPerson] = useState(null);
    const [showShareModal, setShowShareModal] = useState(false);
    const [formData, setFormData] = useState(emptyPersonForm);
    const [childFormData, setChildFormData] = useState(emptyChildForm);
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);

    useDocumentTitle(tree?.name ? `${tree.name} | FamilyWiki` : 'FamilyWiki');

    const loadTreeData = useCallback(async () => {
        setLoading(true);
        try {
            const [treeResponse, personsResponse, branchesResponse] = await Promise.all([
                getTree(treeId),
                getTreePersons(treeId),
                getTreeBranches(treeId),
            ]);
            setTree(treeResponse.data);
            setPersons(personsResponse.data);
            setBranches(branchesResponse.data);
            setFounderSelection({
                founder_person_1_id: treeResponse.data.founder_person_1_id
                    ? String(treeResponse.data.founder_person_1_id)
                    : '',
                founder_person_2_id: treeResponse.data.founder_person_2_id
                    ? String(treeResponse.data.founder_person_2_id)
                    : '',
            });
        } catch (error) {
            console.error('Error loading tree:', error);
        } finally {
            setLoading(false);
        }
    }, [treeId]);

    useEffect(() => {
        loadTreeData();
    }, [loadTreeData]);

    const personsById = useMemo(
        () => Object.fromEntries(persons.map((person) => [person.id, person])),
        [persons]
    );

    const founderIds = useMemo(
        () => [
            tree?.founder_person_1_id,
            tree?.founder_person_2_id,
        ].filter(Boolean),
        [tree?.founder_person_1_id, tree?.founder_person_2_id]
    );

    const hasFounder = founderIds.length > 0;

    const childrenByParent = useMemo(() => {
        const map = Object.fromEntries(persons.map((person) => [person.id, []]));
        persons.forEach((person) => {
            getProgenitorIds(person).forEach((parentId) => {
                if (!map[parentId]) {
                    map[parentId] = [];
                }
                map[parentId].push(person.id);
            });
        });
        return map;
    }, [persons]);

    const descendantsByFounder = useMemo(() => {
        const visited = new Set();
        const queue = [...founderIds];

        while (queue.length > 0) {
            const currentId = queue.shift();
            if (visited.has(currentId)) continue;
            visited.add(currentId);
            (childrenByParent[currentId] || []).forEach((childId) => queue.push(childId));
        }

        founderIds.forEach((founderId) => visited.delete(founderId));
        return visited;
    }, [childrenByParent, founderIds]);

    const generationByPersonId = useMemo(() => {
        const generations = {};
        const queue = founderIds.map((founderId) => ({ personId: founderId, generation: 0 }));

        while (queue.length > 0) {
            const { personId, generation } = queue.shift();
            if (generations[personId] !== undefined && generations[personId] <= generation) continue;
            generations[personId] = generation;
            (childrenByParent[personId] || []).forEach((childId) => {
                queue.push({ personId: childId, generation: generation + 1 });
            });
        }

        return generations;
    }, [childrenByParent, founderIds]);

    const externalProgenitors = useMemo(() => {
        if (!hasFounder) return [];
        return persons.filter((person) => (
            !founderIds.includes(person.id)
            && !descendantsByFounder.has(person.id)
            && (childrenByParent[person.id] || []).some((childId) => descendantsByFounder.has(childId))
        ));
    }, [childrenByParent, descendantsByFounder, founderIds, hasFounder, persons]);

    const disconnectedPersons = useMemo(() => {
        if (!hasFounder) return [];
        const connectedIds = new Set([
            ...founderIds,
            ...descendantsByFounder,
            ...externalProgenitors.map((person) => person.id),
        ]);
        return persons.filter((person) => !connectedIds.has(person.id));
    }, [descendantsByFounder, externalProgenitors, founderIds, hasFounder, persons]);

    const founderPeople = founderIds.map((founderId) => personsById[founderId]).filter(Boolean);
    const selectedTreeTheme = getTreeTheme(tree?.public_theme);
    const externalProgenitorIds = useMemo(
        () => new Set(externalProgenitors.map((person) => person.id)),
        [externalProgenitors]
    );
    const selectedPersonDetails = selectedPerson ? personsById[selectedPerson.id] || selectedPerson : null;
    const selectedPersonStatsTitle = selectedPersonDetails && founderIds.includes(selectedPersonDetails.id) && founderIds.length === 2
        ? 'Descendencia del núcleo fundador'
        : 'Descendencia';
    const canEditFounders = descendantsByFounder.size === 0;
    const getVisibleProgenitorIds = (person) => (
        getProgenitorIds(person).filter((progenitorId) => !externalProgenitorIds.has(progenitorId))
    );

    function isDescendant(descendantId, personId, visited = new Set()) {
        if (visited.has(personId)) return false;
        visited.add(personId);

        const childIds = childrenByParent[personId] || [];
        if (childIds.includes(descendantId)) return true;

        return childIds.some((childId) => isDescendant(descendantId, childId, visited));
    }

    const getAvailableProgenitors = (currentPersonId = null, selectedOtherProgenitorId = '') => (
        persons.filter((person) => {
            if (currentPersonId && person.id === currentPersonId) return false;
            if (currentPersonId && isDescendant(person.id, currentPersonId)) return false;
            if (selectedOtherProgenitorId && person.id === Number(selectedOtherProgenitorId)) return false;
            return true;
        })
    );

    const buildProgenitorIdsFromForm = () => (
        [formData.progenitor_1_id, formData.progenitor_2_id]
            .filter(Boolean)
            .map((value) => Number(value))
    );

    const validateForm = () => {
        const newErrors = {};
        const progenitorIds = buildProgenitorIdsFromForm();
        const isFounder = selectedPerson && founderIds.includes(selectedPerson.id);

        if (!formData.name.trim()) {
            newErrors.name = 'El nombre es requerido';
        }

        if (!formData.gender) {
            newErrors.gender = 'El género es requerido';
        }

        if (!formData.birth_date) {
            newErrors.birth_date = 'La fecha de nacimiento es requerida';
        } else if (isFutureIsoDate(formData.birth_date)) {
            newErrors.birth_date = 'La fecha de nacimiento no puede estar en el futuro';
        }

        if (progenitorIds.length !== new Set(progenitorIds).size) {
            newErrors.progenitors = 'No puedes elegir la misma persona dos veces';
        }

        if (selectedPerson && progenitorIds.includes(selectedPerson.id)) {
            newErrors.progenitors = 'Una persona no puede ser su propio progenitor';
        }

        if (selectedPerson && progenitorIds.some((parentId) => isDescendant(parentId, selectedPerson.id))) {
            newErrors.progenitors = 'No puedes elegir un descendiente como progenitor';
        }

        if (progenitorIds.length === 2) {
            const [firstParent, secondParent] = progenitorIds.map((id) => personsById[id]);
            if (firstParent?.gender && secondParent?.gender && firstParent.gender === secondParent.gender) {
                newErrors.progenitors = 'Los dos progenitores deben tener géneros distintos';
            }

            const calculableGenerations = progenitorIds
                .map((id) => generationByPersonId[id])
                .filter((generation) => generation !== undefined);
            if (calculableGenerations.length === 2 && calculableGenerations[0] !== calculableGenerations[1]) {
                newErrors.progenitors = 'Los dos progenitores deben pertenecer a la misma generación del árbol';
            }
        }

        if (isFounder && progenitorIds.length > 0) {
            newErrors.progenitors = 'Una persona fundadora no puede tener progenitores';
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const validateChildForm = () => {
        const newErrors = {};
        const child = childFormData.child;

        if (!child.name.trim()) {
            newErrors.childName = 'El nombre del hijo es requerido';
        }

        if (!child.gender) {
            newErrors.childGender = 'El género del hijo es requerido';
        }

        if (!child.birth_date) {
            newErrors.childBirthDate = 'La fecha de nacimiento es requerida';
        } else if (isFutureIsoDate(child.birth_date)) {
            newErrors.childBirthDate = 'La fecha de nacimiento no puede estar en el futuro';
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleOpenShareModal = () => {
        setShowShareModal(true);
    };

    const handleOpenAddModal = () => {
        setSelectedPerson(null);
        setFormData({
            ...emptyPersonForm,
            progenitor_1_id: tree?.founder_person_1_id ? String(tree.founder_person_1_id) : '',
        });
        setErrors({});
        setShowAddModal(true);
    };

    const handleOpenAddChildModal = (person) => {
        setSelectedPerson(person);
        setChildFormData(emptyChildForm);
        setErrors({});
        setShowEditModal(false);
        setShowAddChildModal(true);
    };

    const handleAddFounderChild = () => {
        setFormData((prev) => ({
            ...prev,
            progenitor_1_id: tree?.founder_person_1_id ? String(tree.founder_person_1_id) : '',
            progenitor_2_id: tree?.founder_person_2_id ? String(tree.founder_person_2_id) : '',
        }));
        setErrors((prev) => ({ ...prev, progenitors: null }));
    };

    const handleAddPerson = async (e) => {
        e.preventDefault();
        if (!validateForm()) return;

        setSubmitting(true);
        try {
            await createPerson(treeId, {
                name: formData.name.trim(),
                gender: formData.gender,
                birth_date: formData.birth_date,
                progenitor_ids: buildProgenitorIdsFromForm(),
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
        const progenitorIds = getProgenitorIds(person);
        setSelectedPerson(person);
        setFormData({
            name: person.name,
            gender: person.gender || '',
            birth_date: person.birth_date || '',
            progenitor_1_id: progenitorIds[0] ? String(progenitorIds[0]) : '',
            progenitor_2_id: progenitorIds[1] ? String(progenitorIds[1]) : '',
        });
        setErrors({});
        setShowEditFields(false);
        setShowEditModal(true);
    };

    const handleEditPerson = async (e) => {
        e.preventDefault();
        if (!validateForm()) return;

        setSubmitting(true);
        try {
            await updatePerson(treeId, selectedPerson.id, {
                name: formData.name.trim(),
                gender: formData.gender,
                birth_date: formData.birth_date,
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

    const handleSelectedPersonPhotoChange = (photoUrl) => {
        setSelectedPerson((currentPerson) => (
            currentPerson ? { ...currentPerson, photo_url: photoUrl } : currentPerson
        ));
        setPersons((currentPersons) => currentPersons.map((person) => (
            person.id === selectedPerson?.id ? { ...person, photo_url: photoUrl } : person
        )));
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
        setFormData((prev) => ({ ...prev, [name]: value }));
        if (errors[name]) {
            setErrors((prev) => ({ ...prev, [name]: null }));
        }
    };

    const handleChildInputChange = (section, fieldName, value) => {
        const errorKeyByField = {
            child: {
                name: 'childName',
                gender: 'childGender',
                birth_date: 'childBirthDate',
            },
        };
        setChildFormData((prev) => ({
            ...prev,
            [section]: {
                ...prev[section],
                [fieldName]: value,
            },
        }));
        setErrors((prev) => ({ ...prev, [errorKeyByField[section]?.[fieldName]]: null }));
    };

    const handleAddChild = async (e) => {
        e.preventDefault();
        if (!validateChildForm()) return;

        setSubmitting(true);
        try {
            const otherFounderId = founderIds.length === 2 && selectedPerson
                ? founderIds.find((founderId) => founderId !== selectedPerson.id)
                : null;
            const shouldUseFounderPair = Boolean(otherFounderId && founderIds.includes(selectedPerson.id));
            const payload = {
                child: {
                    name: childFormData.child.name.trim(),
                    gender: childFormData.child.gender,
                    birth_date: childFormData.child.birth_date,
                },
                second_parent_mode: shouldUseFounderPair ? 'existing' : 'none',
            };

            if (shouldUseFounderPair) {
                payload.second_parent_existing_id = otherFounderId;
            }

            await createChildForPerson(treeId, selectedPerson.id, payload);
            await loadTreeData();
            setShowAddChildModal(false);
        } catch (error) {
            console.error('Error creating child:', error);
            setErrors({ submit: error.response?.data?.detail || 'Error al agregar hijo' });
        } finally {
            setSubmitting(false);
        }
    };

    const handleProgenitorChange = (fieldName, value) => {
        setFormData((prev) => ({ ...prev, [fieldName]: value }));
        if (errors.progenitors) {
            setErrors((prev) => ({ ...prev, progenitors: null }));
        }
    };

    const handleFounderSelectionChange = (fieldName, value) => {
        setFounderSelection((prev) => ({ ...prev, [fieldName]: value }));
        setFounderError('');
        setFounderSuccess('');
    };

    const handleSetFounders = async () => {
        const founderPerson1Id = founderSelection.founder_person_1_id
            ? Number(founderSelection.founder_person_1_id)
            : null;
        const founderPerson2Id = founderSelection.founder_person_2_id
            ? Number(founderSelection.founder_person_2_id)
            : null;

        if (!founderPerson1Id) {
            setFounderError('Selecciona el fundador 1 para activar la descendencia');
            return;
        }

        if (founderPerson1Id === founderPerson2Id) {
            setFounderError('Los dos fundadores no pueden ser la misma persona');
            return;
        }

        const founder1 = personsById[founderPerson1Id];
        const founder2 = founderPerson2Id ? personsById[founderPerson2Id] : null;
        if (founder1 && founder2 && founder1.gender && founder2.gender && founder1.gender === founder2.gender) {
            setFounderError('Los fundadores seleccionados tienen el mismo género');
            return;
        }

        setSettingFounders(true);
        setFounderError('');
        setFounderSuccess('');
        try {
            await setTreeFounders(treeId, founderPerson1Id, founderPerson2Id);
            await loadTreeData();
            setFounderSuccess('Fundadores actualizados.');
        } catch (error) {
            console.error('Error setting founders:', error);
            setFounderError(error.response?.data?.detail || 'No se pudieron guardar los fundadores');
        } finally {
            setSettingFounders(false);
        }
    };

    const handleThemeSelect = async (themeId) => {
        if (!tree || themeId === (tree.public_theme || DEFAULT_TREE_THEME)) return;

        const previousTheme = tree.public_theme || DEFAULT_TREE_THEME;
        setTree((currentTree) => ({ ...currentTree, public_theme: themeId }));
        setThemeSaving(true);
        setThemeError('');
        setThemeSuccess('');
        try {
            const response = await updateTree(treeId, { public_theme: themeId });
            setTree(response.data);
            setThemeSuccess('Color característico actualizado.');
        } catch (error) {
            console.error('Error updating tree theme:', error);
            setTree((currentTree) => ({ ...currentTree, public_theme: previousTheme }));
            setThemeError(error.response?.data?.detail || 'No se pudo guardar el color característico');
        } finally {
            setThemeSaving(false);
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
        if (!branch.branch_link?.token) return;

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
        if (!branch.branch_link) return;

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
        if (!branch.branch_link?.token) {
            setBranchActionError('Genera un link para revisar esta rama');
            return;
        }

        navigate(`/branch/${branch.branch_link.token}`);
    };

    const getExportFileBaseName = () => {
        const normalized = (tree?.name || 'arbol')
            .trim()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9._-]+/g, '_')
            .replace(/^[_\\.]+|[_\\.]+$/g, '');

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
            setBranchActionError(error.message || PDF_EXPORT_IMAGE_ERROR_MESSAGE);
        } finally {
            setExportingPdf(false);
        }
    };

    const renderProgenitorFields = (isFounderPerson = false) => (
        <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
                <label className="block text-sm font-medium text-gray-700">
                    Progenitores
                </label>
                {tree?.founder_person_1_id && tree?.founder_person_2_id && !isFounderPerson && (
                    <button
                        type="button"
                        onClick={handleAddFounderChild}
                        className="text-xs font-medium text-blue-700 hover:text-blue-800"
                    >
                        Asignar ambos fundadores
                    </button>
                )}
            </div>

            {isFounderPerson ? (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-sm text-amber-800">
                    Esta persona es fundadora y no puede tener progenitores.
                </div>
            ) : (
                <>
                    <select
                        value={formData.progenitor_1_id}
                        onChange={(e) => handleProgenitorChange('progenitor_1_id', e.target.value)}
                        className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                            errors.progenitors ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                        }`}
                    >
                        <option value="">Progenitor 1</option>
                        {getAvailableProgenitors(selectedPerson?.id, formData.progenitor_2_id).map((person) => (
                            <option key={person.id} value={person.id}>
                                {person.name} - {formatGender(person.gender)}
                            </option>
                        ))}
                    </select>

                    <select
                        value={formData.progenitor_2_id}
                        onChange={(e) => handleProgenitorChange('progenitor_2_id', e.target.value)}
                        className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                            errors.progenitors ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                        }`}
                    >
                        <option value="">Progenitor 2 opcional</option>
                        {getAvailableProgenitors(selectedPerson?.id, formData.progenitor_1_id).map((person) => (
                            <option key={person.id} value={person.id}>
                                {person.name} - {formatGender(person.gender)}
                            </option>
                        ))}
                    </select>

                    {!hasFounder && (
                        <p className="text-xs text-gray-500">
                            Sin fundadores definidos puedes crear personas sueltas para preparar el núcleo inicial.
                        </p>
                    )}
                </>
            )}

            {errors.progenitors && <p className="text-red-500 text-sm">{errors.progenitors}</p>}
        </div>
    );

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
                            disabled={exportingText || persons.length === 0 || !hasFounder}
                            className="bg-white text-gray-700 px-4 py-2 rounded-lg border border-gray-300 hover:bg-gray-50 transition font-medium disabled:opacity-50"
                        >
                            {exportingText ? 'Exportando TXT...' : 'Exportar TXT'}
                        </button>
                        <button
                            onClick={handleExportPdf}
                            disabled={exportingPdf || persons.length === 0 || !hasFounder}
                            className="bg-white text-gray-700 px-4 py-2 rounded-lg border border-gray-300 hover:bg-gray-50 transition font-medium disabled:opacity-50"
                        >
                            {exportingPdf ? 'Exportando PDF...' : 'Exportar PDF'}
                        </button>
                        <button
                            onClick={handleOpenShareModal}
                            className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition font-medium"
                        >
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
                        <h2 className="text-lg font-semibold text-gray-800 mb-3">Fundadores del árbol</h2>
                        {founderPeople.length > 0 && (
                            <div className="grid gap-3 sm:grid-cols-2 mb-4">
                                {founderPeople.map((founder, index) => (
                                    <div key={founder.id} className="border border-amber-200 bg-amber-50 rounded-lg px-4 py-3">
                                        <p className="text-sm text-amber-800">Fundador {index + 1}</p>
                                        <p className="font-semibold text-amber-950">{founder.name}</p>
                                        <p className="text-xs text-amber-800">{formatGender(founder.gender)} · ID {founder.id}</p>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="space-y-3">
                            {canEditFounders ? (
                                <>
                                    <p className="text-sm text-gray-600">
                                        Define uno o dos fundadores para activar la descendencia del árbol.
                                    </p>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <select
                                            value={founderSelection.founder_person_1_id}
                                            onChange={(e) => handleFounderSelectionChange('founder_person_1_id', e.target.value)}
                                            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                            <option value="">Fundador 1</option>
                                            {persons.map((person) => (
                                                <option key={person.id} value={person.id}>
                                                    {person.name}
                                                </option>
                                            ))}
                                        </select>
                                        <select
                                            value={founderSelection.founder_person_2_id}
                                            onChange={(e) => handleFounderSelectionChange('founder_person_2_id', e.target.value)}
                                            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        >
                                            <option value="">Fundador 2 opcional</option>
                                            {persons.map((person) => (
                                                <option key={person.id} value={person.id}>
                                                    {person.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <button
                                        onClick={handleSetFounders}
                                        disabled={settingFounders || persons.length === 0}
                                        className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50"
                                    >
                                        {settingFounders ? 'Guardando...' : 'Guardar fundadores'}
                                    </button>
                                </>
                            ) : (
                                <p className="text-sm text-gray-600">
                                    El núcleo fundador está definido.
                                </p>
                            )}
                            {!hasFounder && (
                                <div className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                                    Puedes crear personas sueltas mientras preparas el núcleo inicial. Los descendientes se habilitan cuando guardes el fundador 1.
                                </div>
                            )}
                            {founderError && (
                                <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                                    {founderError}
                                </div>
                            )}
                            {founderSuccess && (
                                <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                                    {founderSuccess}
                                </div>
                            )}
                        </div>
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
                        {!hasFounder ? (
                            <p className="text-sm text-gray-500">Define el fundador 1 para identificar las ramas principales.</p>
                        ) : branches.length === 0 ? (
                            <p className="text-sm text-gray-500">El núcleo fundador aún no tiene ramas principales.</p>
                        ) : (
                            <div className="space-y-3">
                                {branches.map((branch) => (
                                    <div key={branch.person_id} className="border border-gray-200 rounded-lg px-4 py-3 flex items-center justify-between gap-3">
                                        <div>
                                            <p className="font-medium text-gray-800">{branch.name}</p>
                                            <p className="text-sm text-gray-500">
                                                {branch.descendants_total
                                                    ? `${branch.descendants_total} descendiente${branch.descendants_total === 1 ? '' : 's'} debajo de esta rama`
                                                    : 'Sin descendientes registrados debajo de esta rama'}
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

                <section className="bg-white rounded-lg shadow p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <h2 className="text-lg font-semibold text-gray-800">Color característico</h2>
                            <p className="mt-1 text-sm text-gray-600">
                                Este color se usará en la portada y detalles de la vista pública compartida.
                            </p>
                        </div>
                        {themeSaving && (
                            <p className="text-sm font-medium text-gray-500">Guardando...</p>
                        )}
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {TREE_THEMES.map((themeOption) => {
                            const isSelected = selectedTreeTheme.id === themeOption.id;

                            return (
                                <button
                                    key={themeOption.id}
                                    type="button"
                                    onClick={() => handleThemeSelect(themeOption.id)}
                                    disabled={themeSaving}
                                    aria-pressed={isSelected}
                                    className={`cursor-pointer rounded-lg border p-3 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-default disabled:opacity-70 ${
                                        isSelected
                                            ? `${themeOption.admin.selectedBorder} ${themeOption.admin.selectedBg} ring-2 ${themeOption.admin.selectedRing}`
                                            : 'border-gray-200 bg-white hover:bg-gray-50'
                                    }`}
                                >
                                    <span className="flex items-center gap-3">
                                        <span className={`h-8 w-8 rounded-full border border-white shadow ${themeOption.swatch}`} aria-hidden="true" />
                                        <span>
                                            <span className="block font-semibold text-gray-900">{themeOption.name}</span>
                                            {isSelected && (
                                                <span className="text-xs font-medium text-gray-600">Seleccionado</span>
                                            )}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    {themeError && (
                        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                            {themeError}
                        </div>
                    )}
                    {themeSuccess && (
                        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
                            {themeSuccess}
                        </div>
                    )}
                </section>

                {hasFounder && (
                    <section className="grid gap-4 md:grid-cols-3">
                        <div className="bg-white rounded-lg shadow p-4">
                            <p className="text-sm text-gray-500">Fundadores</p>
                            <p className="text-2xl font-bold text-gray-800">{founderIds.length}</p>
                        </div>
                        <div className="bg-white rounded-lg shadow p-4">
                            <p className="text-sm text-gray-500">
                                {founderIds.length === 1 ? 'Descendencia del fundador' : 'Descendencia del núcleo fundador'}
                            </p>
                            <CompactDescendantStats statsSource={tree} />
                        </div>
                        <div className="bg-white rounded-lg shadow p-4">
                            <p className="text-sm text-gray-500">Personas sin conectar</p>
                            <p className="text-2xl font-bold text-gray-800">{disconnectedPersons.length}</p>
                        </div>
                    </section>
                )}

                {disconnectedPersons.length > 0 && (
                    <section className="bg-red-50 border border-red-200 rounded-lg p-4">
                        <h2 className="text-sm font-semibold text-red-800 mb-2">Personas fuera del núcleo fundador</h2>
                        <p className="text-sm text-red-700 mb-3">
                            Revisa estas personas cuando termines de definir fundadores y progenitores.
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {disconnectedPersons.map((person) => (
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
                        <p className="text-gray-400 text-sm mb-6">Comienza agregando candidatos a fundadores.</p>
                        <button
                            onClick={handleOpenAddModal}
                            className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition font-medium"
                        >
                            Agregar Primera Persona
                        </button>
                    </div>
                ) : (
                    <TreeCanvasFrame variant="admin">
                        <FamilyTree
                            ref={familyTreeRef}
                            persons={persons}
                            founderIds={founderIds}
                            onPersonClick={handleOpenEditModal}
                            onAddChildClick={handleOpenAddChildModal}
                        />
                    </TreeCanvasFrame>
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
                                        Género <span className="text-red-500">*</span>
                                    </label>
                                    <select
                                        name="gender"
                                        value={formData.gender}
                                        onChange={handleInputChange}
                                        className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                            errors.gender ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                        }`}
                                    >
                                        <option value="">Seleccionar género</option>
                                        <option value="male">Masculino</option>
                                        <option value="female">Femenino</option>
                                    </select>
                                    {errors.gender && <p className="text-red-500 text-sm mt-1">{errors.gender}</p>}
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">
                                        Fecha de nacimiento <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="date"
                                        name="birth_date"
                                        aria-label="Fecha de nacimiento"
                                        value={formData.birth_date}
                                        max={getTodayIsoDate()}
                                        onChange={handleInputChange}
                                        className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                            errors.birth_date ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                        }`}
                                    />
                                    {formData.birth_date && !errors.birth_date && (
                                        <p className="text-gray-500 text-sm mt-1">{formatLongBirthDate(formData.birth_date)}</p>
                                    )}
                                    {errors.birth_date && <p className="text-red-500 text-sm mt-1">{errors.birth_date}</p>}
                                </div>

                                {renderProgenitorFields(false)}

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

            {showEditModal && selectedPersonDetails && (
                <div className="fixed inset-y-0 right-0 z-50 flex max-w-full">
                    <div
                        className="w-screen bg-black bg-opacity-30"
                        onClick={() => setShowEditModal(false)}
                    />
                    <aside className="relative h-full w-screen max-w-md overflow-y-auto bg-white shadow-2xl">
                        <div className="p-6">
                            <div className="flex items-start justify-between gap-4 mb-5">
                                <div>
                                    <h2 className="text-2xl font-bold text-gray-900">Editar Persona</h2>
                                    <p className="mt-1 text-sm text-gray-500">Persona #{selectedPersonDetails.id}</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowEditModal(false)}
                                    className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
                                >
                                    Cerrar
                                </button>
                            </div>

                            <div className="mb-5 flex flex-wrap gap-2">
                                {founderIds.includes(selectedPersonDetails.id) && (
                                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                                        Fundador
                                    </span>
                                )}
                                {disconnectedPersons.some((person) => person.id === selectedPersonDetails.id) && (
                                    <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-800">
                                        Sin conectar
                                    </span>
                                )}
                                {descendantsByFounder.has(selectedPersonDetails.id) && (
                                    <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-800">
                                        Descendiente
                                    </span>
                                )}
                            </div>

                            <div className="space-y-4">
                                <PhotoUploader
                                    name={selectedPersonDetails.name}
                                    photoUrl={selectedPersonDetails.photo_url}
                                    requestUpload={(payload) => createPersonPhotoUpload(treeId, selectedPersonDetails.id, payload)}
                                    commitPhoto={(photoUrl) => commitPersonPhoto(treeId, selectedPersonDetails.id, photoUrl)}
                                    removePhoto={() => removePersonPhoto(treeId, selectedPersonDetails.id)}
                                    onPhotoChange={handleSelectedPersonPhotoChange}
                                    disabled={submitting}
                                />

                                <DetailedDescendantStats
                                    statsSource={selectedPersonDetails}
                                    title={selectedPersonStatsTitle}
                                />

                                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="text-sm font-medium text-gray-700">Progenitores actuales</p>
                                    {getVisibleProgenitorIds(selectedPerson).length === 0 ? (
                                        <p className="mt-2 text-sm text-gray-500">Sin progenitores registrados.</p>
                                    ) : (
                                        <div className="mt-2 space-y-2">
                                            {getVisibleProgenitorIds(selectedPerson).map((progenitorId) => {
                                                const progenitor = personsById[progenitorId];
                                                return (
                                                    <div
                                                        key={progenitorId}
                                                        className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700"
                                                    >
                                                        {progenitor
                                                            ? `${progenitor.name} - ${formatGender(progenitor.gender)}`
                                                            : `Persona #${progenitorId}`}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>

                                <details
                                    open={showEditFields}
                                    onToggle={(event) => setShowEditFields(event.currentTarget.open)}
                                    className="rounded-lg border border-gray-200 bg-white"
                                >
                                    <summary className="cursor-pointer list-none rounded-lg border border-gray-300 px-4 py-2 text-center text-sm font-medium text-gray-700 hover:bg-gray-50">
                                        Editar datos
                                    </summary>
                                    <form onSubmit={handleEditPerson} className="space-y-4 border-t border-gray-200 p-3">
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
                                                Género <span className="text-red-500">*</span>
                                            </label>
                                            <select
                                                name="gender"
                                                value={formData.gender}
                                                onChange={handleInputChange}
                                                className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                                    errors.gender ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                                }`}
                                            >
                                                <option value="">Seleccionar género</option>
                                                <option value="male">Masculino</option>
                                                <option value="female">Femenino</option>
                                            </select>
                                            {errors.gender && <p className="text-red-500 text-sm mt-1">{errors.gender}</p>}
                                        </div>

                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                                Fecha de nacimiento <span className="text-red-500">*</span>
                                            </label>
                                            <input
                                                type="date"
                                                name="birth_date"
                                                aria-label="Fecha de nacimiento"
                                                value={formData.birth_date}
                                                max={getTodayIsoDate()}
                                                onChange={handleInputChange}
                                                className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                                    errors.birth_date ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                                }`}
                                            />
                                            {formData.birth_date && !errors.birth_date && (
                                                <p className="text-gray-500 text-sm mt-1">{formatLongBirthDate(formData.birth_date)}</p>
                                            )}
                                            {errors.birth_date && <p className="text-red-500 text-sm mt-1">{errors.birth_date}</p>}
                                        </div>

                                        {errors.submit && (
                                            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
                                                {errors.submit}
                                            </div>
                                        )}

                                        <button
                                            type="submit"
                                            className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                                            disabled={submitting}
                                        >
                                            {submitting ? 'Guardando...' : 'Guardar cambios'}
                                        </button>
                                    </form>
                                </details>

                                <div className="grid gap-3 pt-2">
                                    <button
                                        type="button"
                                        onClick={() => handleOpenAddChildModal(selectedPerson)}
                                        className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
                                        disabled={submitting}
                                    >
                                        Agregar hijo
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowEditModal(false);
                                            handleOpenDeleteModal(selectedPerson);
                                        }}
                                        className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
                                        disabled={submitting}
                                    >
                                        Eliminar persona
                                    </button>
                                </div>
                            </div>
                        </div>
                    </aside>
                </div>
            )}

            {showAddChildModal && selectedPerson && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
                        <div className="p-6">
                            <h2 className="text-2xl font-bold mb-1 text-gray-800">Agregar hijo</h2>
                            <p className="text-sm text-gray-500 mb-5">
                                Progenitor 1: <span className="font-medium text-gray-700">{selectedPerson.name}</span>
                            </p>

                            <form onSubmit={handleAddChild} className="space-y-5">
                                <div className="space-y-3">
                                    <h3 className="text-sm font-semibold text-gray-800">Datos del hijo</h3>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            Nombre <span className="text-red-500">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            value={childFormData.child.name}
                                            onChange={(e) => handleChildInputChange('child', 'name', e.target.value)}
                                            className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                                errors.childName ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                            }`}
                                            placeholder="Ej: Sofía Pérez"
                                        />
                                        {errors.childName && <p className="text-red-500 text-sm mt-1">{errors.childName}</p>}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            Género <span className="text-red-500">*</span>
                                        </label>
                                        <select
                                            value={childFormData.child.gender}
                                            onChange={(e) => handleChildInputChange('child', 'gender', e.target.value)}
                                            className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                                errors.childGender ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                            }`}
                                        >
                                            <option value="">Seleccionar género</option>
                                            <option value="male">Masculino</option>
                                            <option value="female">Femenino</option>
                                        </select>
                                        {errors.childGender && <p className="text-red-500 text-sm mt-1">{errors.childGender}</p>}
                                    </div>

                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">
                                            Fecha de nacimiento <span className="text-red-500">*</span>
                                        </label>
                                        <input
                                            type="date"
                                            aria-label="Fecha de nacimiento del hijo"
                                            value={childFormData.child.birth_date}
                                            max={getTodayIsoDate()}
                                            onChange={(e) => handleChildInputChange('child', 'birth_date', e.target.value)}
                                            className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 ${
                                                errors.childBirthDate ? 'border-red-500 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                                            }`}
                                        />
                                        {childFormData.child.birth_date && !errors.childBirthDate && (
                                            <p className="text-gray-500 text-sm mt-1">{formatLongBirthDate(childFormData.child.birth_date)}</p>
                                        )}
                                        {errors.childBirthDate && <p className="text-red-500 text-sm mt-1">{errors.childBirthDate}</p>}
                                    </div>
                                </div>

                                {errors.submit && (
                                    <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
                                        {errors.submit}
                                    </div>
                                )}

                                <div className="flex gap-3 pt-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowAddChildModal(false)}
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
                                        {submitting ? 'Guardando...' : 'Agregar hijo'}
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

                                {(childrenByParent[selectedPerson.id] || []).length > 0 && (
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
