import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import FamilyTree from '../components/FamilyTree';
import PhotoUploader from '../components/PhotoUploader';
import {
    commitBranchDraftPhoto,
    createBranchDraftPhotoUpload,
    getPublicBranch,
    publishBranch,
    removeBranchDraftPhoto,
    saveBranchDraft,
} from '../services/api';
import { buildDraftFamilyTreePreview, buildDraftGraph } from './branchDraftPreview';
import { formatLongBirthDate, getTodayIsoDate, isFutureIsoDate } from '../utils/dates';

const branchRequestCache = new Map();
const AUTOSAVE_DELAY_MS = 1000;

function loadCachedBranch(token) {
    if (!branchRequestCache.has(token)) {
        branchRequestCache.set(token, getPublicBranch(token));
    }
    return branchRequestCache.get(token);
}

function createLocalKey() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `draft-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeName(name) {
    return name.trim().replace(/\s+/g, ' ');
}

function hasPath(childrenByParent, fromKey, toKey) {
    const pending = [...(childrenByParent.get(fromKey) || [])];
    const visited = new Set();

    while (pending.length > 0) {
        const currentKey = pending.pop();
        if (currentKey === toKey) return true;
        if (visited.has(currentKey)) continue;
        visited.add(currentKey);
        pending.push(...(childrenByParent.get(currentKey) || []));
    }

    return false;
}

function collectReachableKeys(childrenByParent) {
    const reachable = new Set();
    const pending = [...(childrenByParent.get(null) || [])];

    while (pending.length > 0) {
        const currentKey = pending.pop();
        if (reachable.has(currentKey)) continue;
        reachable.add(currentKey);
        pending.push(...(childrenByParent.get(currentKey) || []));
    }

    return reachable;
}

function collectDuplicateNameWarnings(rootPerson, draft) {
    const { personsByKey } = buildDraftGraph(draft);
    const namesByParent = new Map();
    const warnings = [];

    draft.relationships.forEach((relationship) => {
        const parentKey = relationship.parent_key ?? null;
        const child = personsByKey[relationship.child_key];
        if (!child || (parentKey !== null && !personsByKey[parentKey])) return;

        const normalizedChildName = normalizeName(child.name).toLowerCase();
        const seenNames = namesByParent.get(parentKey) || new Set();
        if (seenNames.has(normalizedChildName)) {
            const parentName = parentKey === null ? rootPerson.name : personsByKey[parentKey]?.name || 'este progenitor';
            warnings.push(`Hay más de una persona llamada ${child.name} bajo ${parentName}.`);
        }
        seenNames.add(normalizedChildName);
        namesByParent.set(parentKey, seenNames);
    });

    return Array.from(new Set(warnings));
}

function collectDraftValidationIssues(rootPerson, draft) {
    const { personsByKey, childrenByParent, parentsByChild } = buildDraftGraph(draft);
    const issues = [];
    const seenRelationships = new Set();

    draft.relationships.forEach((relationship) => {
        const parentKey = relationship.parent_key ?? null;
        const relationshipKey = `${parentKey ?? '__ROOT__'}:${relationship.child_key}`;
        const child = personsByKey[relationship.child_key];
        if (!child) {
            issues.push(`Relación inválida: no existe la persona ${relationship.child_key}.`);
            return;
        }
        if (parentKey !== null && !personsByKey[parentKey]) {
            issues.push(`Relación inválida: no existe el progenitor ${parentKey}.`);
            return;
        }
        if (parentKey === relationship.child_key) {
            issues.push('Una persona no puede ser su propio progenitor.');
        }
        if (seenRelationships.has(relationshipKey)) {
            issues.push('No se permiten relaciones duplicadas en el borrador.');
        }
        seenRelationships.add(relationshipKey);
    });

    draft.persons.forEach((person) => {
        if (person.birth_date && isFutureIsoDate(person.birth_date)) {
            issues.push(`${person.name} tiene una fecha de nacimiento futura.`);
        }
        const parents = parentsByChild.get(person.local_key) || [];
        if (parents.length < 1) {
            issues.push(`${person.name} debe tener al menos un progenitor dentro de la rama.`);
        }
        if (parents.length > 2) {
            issues.push(`${person.name} no puede tener más de dos progenitores.`);
        }
        if (parents.length === 2) {
            const genders = parents.map((parentKey) => (
                parentKey === null ? rootPerson.gender : personsByKey[parentKey]?.gender
            ));
            if (genders[0] && genders[1] && genders[0] === genders[1]) {
                issues.push(`${person.name} tiene dos progenitores del mismo género.`);
            }
        }
        parents.forEach((parentKey) => {
            if (parentKey !== null && hasPath(childrenByParent, person.local_key, parentKey)) {
                issues.push(`${person.name} tiene una relación que genera un ciclo.`);
            }
        });
    });

    const reachable = collectReachableKeys(childrenByParent);
    draft.persons.forEach((person) => {
        if (!reachable.has(person.local_key)) {
            issues.push(`${person.name} no está conectado a la raíz de la rama.`);
        }
    });

    return Array.from(new Set(issues));
}

function collectDraftPublishIssues(draft) {
    const issues = [];

    draft.persons.forEach((person) => {
        if (!person.birth_date) {
            issues.push(`${person.name} debe tener fecha de nacimiento antes de publicar.`);
        }
    });

    return Array.from(new Set(issues));
}

function removeDraftSubtree(draft, rootKey) {
    const initialPersons = draft.persons.filter((person) => person.local_key !== rootKey);
    const initialRelationships = draft.relationships.filter(
        (relationship) => relationship.child_key !== rootKey && relationship.parent_key !== rootKey
    );
    const { childrenByParent } = buildDraftGraph({ persons: initialPersons, relationships: initialRelationships });
    const reachable = collectReachableKeys(childrenByParent);

    return {
        persons: initialPersons.filter((person) => reachable.has(person.local_key)),
        relationships: draft.relationships.filter(
            (relationship) =>
                reachable.has(relationship.child_key) &&
                (relationship.parent_key === null || reachable.has(relationship.parent_key))
        ),
    };
}

function getParentOptions(rootPerson, draft) {
    return [
        { value: '__ROOT__', label: `${rootPerson.name} (raíz de la rama)` },
        ...draft.persons.map((person) => ({ value: person.local_key, label: person.name })),
    ];
}

function getInitialInterviewState(draft) {
    return {
        currentParentKey: null,
        pendingParentKeys: draft.persons.map((person) => person.local_key),
        completedParentKeys: [],
    };
}

function reconcileInterviewState(currentState, savedDraft) {
    const existingKeys = new Set(savedDraft.persons.map((person) => person.local_key));
    const currentParentKey = currentState.currentParentKey === null || existingKeys.has(currentState.currentParentKey)
        ? currentState.currentParentKey
        : null;

    return {
        currentParentKey,
        pendingParentKeys: currentState.pendingParentKeys.filter((key) => existingKeys.has(key)),
        completedParentKeys: currentState.completedParentKeys.filter((key) => existingKeys.has(key)),
    };
}

const BranchPage = () => {
    const { token } = useParams();
    const navigate = useNavigate();
    const [branch, setBranch] = useState(null);
    const [draft, setDraft] = useState({ persons: [], relationships: [] });
    const [step, setStep] = useState('interview');
    const [interviewState, setInterviewState] = useState(getInitialInterviewState({ persons: [] }));
    const [selectedParent, setSelectedParent] = useState('__ROOT__');
    const [selectedPreviewKey, setSelectedPreviewKey] = useState(null);
    const [newChildName, setNewChildName] = useState('');
    const [newChildGender, setNewChildGender] = useState('');
    const [newChildBirthDate, setNewChildBirthDate] = useState('');
    const [editingKey, setEditingKey] = useState(null);
    const [editingName, setEditingName] = useState('');
    const [editingGender, setEditingGender] = useState('');
    const [editingBirthDate, setEditingBirthDate] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [error, setError] = useState('');
    const [publishMessage, setPublishMessage] = useState('');
    const [dirty, setDirty] = useState(false);
    const [saveState, setSaveState] = useState('idle');
    const [saveErrorMessage, setSaveErrorMessage] = useState('');
    const draftRef = useRef(draft);
    const draftVersionRef = useRef(0);
    const autosaveTimerRef = useRef(null);
    const savingVersionRef = useRef(null);

    useEffect(() => {
        const loadBranch = async () => {
            try {
                setLoading(true);
                setError('');
                const response = await loadCachedBranch(token);
                setBranch(response.data);
                setDraft(response.data.draft);
                draftRef.current = response.data.draft;
                draftVersionRef.current = 0;
                setInterviewState(getInitialInterviewState(response.data.draft));
                setDirty(false);
                setSaveState('idle');
                setSaveErrorMessage('');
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

    useEffect(() => {
        draftRef.current = draft;
    }, [draft]);

    useEffect(() => {
        setSelectedParent(interviewState.currentParentKey ?? '__ROOT__');
    }, [interviewState.currentParentKey]);

    const isReadOnly = branch?.status === 'published' || branch?.status === 'locked';
    const previewGraph = useMemo(
        () => branch ? buildDraftFamilyTreePreview(branch.root_person, draft) : null,
        [branch, draft]
    );
    const validationIssues = useMemo(
        () => branch ? collectDraftValidationIssues(branch.root_person, draft) : [],
        [branch, draft]
    );
    const publishIssues = useMemo(
        () => branch ? collectDraftPublishIssues(draft) : [],
        [branch, draft]
    );
    const validationWarnings = useMemo(
        () => branch ? collectDuplicateNameWarnings(branch.root_person, draft) : [],
        [branch, draft]
    );
    const hasValidationIssues = validationIssues.length > 0;
    const hasPublishIssues = publishIssues.length > 0;
    const parentOptions = useMemo(
        () => branch ? getParentOptions(branch.root_person, draft) : [],
        [branch, draft]
    );
    const { personsByKey, childrenByParent, parentsByChild } = useMemo(
        () => buildDraftGraph(draft),
        [draft]
    );

    const currentParentName = selectedParent === '__ROOT__'
        ? branch?.root_person?.name
        : personsByKey[selectedParent]?.name;

    const selectedPreviewPerson = selectedPreviewKey === null
        ? branch?.root_person
        : personsByKey[selectedPreviewKey];

    const currentChildren = selectedParent === '__ROOT__'
        ? (childrenByParent.get(null) || []).map((childKey) => personsByKey[childKey]).filter(Boolean)
        : (childrenByParent.get(selectedParent) || []).map((childKey) => personsByKey[childKey]).filter(Boolean);

    const updateDraft = (updater) => {
        setDraft((currentDraft) => {
            const nextDraft = typeof updater === 'function' ? updater(currentDraft) : updater;
            draftRef.current = nextDraft;
            draftVersionRef.current += 1;
            return nextDraft;
        });
        setDirty(true);
        setSaveState('pending');
        setSaveErrorMessage('');
        setPublishMessage('');
        setError('');
    };

    const saveDraftToServer = useCallback(async () => {
        if (!branch || branch.status !== 'draft' || publishing || savingVersionRef.current !== null) {
            return false;
        }

        const versionAtSaveStart = draftVersionRef.current;
        savingVersionRef.current = versionAtSaveStart;
        setSaving(true);
        setSaveState('saving');
        setSaveErrorMessage('');
        setError('');

        try {
            const response = await saveBranchDraft(token, draftRef.current);
            const hasNewerChanges = draftVersionRef.current !== versionAtSaveStart;

            setBranch(response.data);
            if (!hasNewerChanges) {
                setDraft(response.data.draft);
                draftRef.current = response.data.draft;
                setInterviewState((currentState) => reconcileInterviewState(currentState, response.data.draft));
                setDirty(false);
                setSaveState('saved');
            } else {
                setSaveState('pending');
            }

            setPublishMessage('');
            return true;
        } catch (requestError) {
            if (requestError?.response?.status === 409) {
                setError('Esta rama está en solo lectura y ya no permite cambios.');
                setBranch((currentBranch) => (
                    currentBranch ? { ...currentBranch, status: 'locked' } : currentBranch
                ));
            } else {
                setError(requestError?.response?.data?.detail || 'No se pudo guardar el borrador.');
            }
            setSaveState('error');
            setSaveErrorMessage('Error al guardar. Tus cambios siguen en esta página.');
            return false;
        } finally {
            savingVersionRef.current = null;
            setSaving(false);
        }
    }, [branch, publishing, token]);

    useEffect(() => {
        if (
            !branch ||
            branch.status !== 'draft' ||
            !dirty ||
            saveState !== 'pending' ||
            saving ||
            publishing ||
            hasValidationIssues
        ) {
            return undefined;
        }

        const timerId = window.setTimeout(() => {
            void saveDraftToServer();
        }, AUTOSAVE_DELAY_MS);
        autosaveTimerRef.current = timerId;

        return () => {
            window.clearTimeout(timerId);
            if (autosaveTimerRef.current === timerId) {
                autosaveTimerRef.current = null;
            }
        };
    }, [branch, dirty, hasValidationIssues, publishing, saveDraftToServer, saveState, saving, draft]);

    useEffect(() => {
        if (!dirty || isReadOnly) {
            return undefined;
        }

        const handleBeforeUnload = (event) => {
            event.preventDefault();
            event.returnValue = '';
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [dirty, isReadOnly]);

    const moveInterviewToNextParent = (fallbackParentKey = null) => {
        setInterviewState((currentState) => {
            const currentKey = currentState.currentParentKey;
            const completedParentKeys = currentKey === null
                ? currentState.completedParentKeys
                : Array.from(new Set([...currentState.completedParentKeys, currentKey]));
            const pendingParentKeys = currentState.pendingParentKeys.filter((key) => key !== currentKey);
            const nextParentKey = pendingParentKeys[0] ?? fallbackParentKey ?? null;

            return {
                currentParentKey: nextParentKey,
                pendingParentKeys,
                completedParentKeys,
            };
        });
    };

    const handleAddChild = () => {
        const normalizedName = normalizeName(newChildName);
        if (!normalizedName) {
            setError('Escribe un nombre válido antes de agregar un hijo.');
            return;
        }
        if (!newChildGender) {
            setError('Selecciona el género antes de agregar un hijo.');
            return;
        }
        if (newChildBirthDate && isFutureIsoDate(newChildBirthDate)) {
            setError('La fecha de nacimiento no puede estar en el futuro.');
            return;
        }

        const parentKey = selectedParent === '__ROOT__' ? null : selectedParent;
        const newKey = createLocalKey();
        updateDraft((currentDraft) => ({
            persons: [
                ...currentDraft.persons,
                {
                    local_key: newKey,
                    name: normalizedName,
                    gender: newChildGender,
                    birth_date: newChildBirthDate || null,
                },
            ],
            relationships: [...currentDraft.relationships, { parent_key: parentKey, child_key: newKey }],
        }));
        setInterviewState((currentState) => ({
            ...currentState,
            pendingParentKeys: currentState.pendingParentKeys.includes(newKey)
                ? currentState.pendingParentKeys
                : [...currentState.pendingParentKeys, newKey],
        }));
        setNewChildName('');
        setNewChildGender('');
        setNewChildBirthDate('');
    };

    const handleSaveDraft = async () => {
        if (autosaveTimerRef.current !== null) {
            window.clearTimeout(autosaveTimerRef.current);
            autosaveTimerRef.current = null;
        }

        await saveDraftToServer();
    };

    const updateDraftPhotoLocal = (localKey, photoUrl) => {
        setDraft((currentDraft) => {
            const nextDraft = {
                ...currentDraft,
                persons: currentDraft.persons.map((person) => (
                    person.local_key === localKey ? { ...person, photo_url: photoUrl } : person
                )),
            };
            draftRef.current = nextDraft;
            return nextDraft;
        });
    };

    const requestDraftPhotoUpload = async (localKey, payload) => {
        if (dirty) {
            const saved = await saveDraftToServer();
            if (!saved) {
                throw new Error('Guarda el borrador antes de subir la foto.');
            }
        }
        return createBranchDraftPhotoUpload(token, localKey, payload);
    };

    const handlePublishBranch = async () => {
        try {
            setPublishing(true);
            setPublishMessage('');
            setError('');
            setSaveErrorMessage('');

            const response = await publishBranch(token);
            setBranch(response.data);
            setDraft(response.data.draft);
            draftRef.current = response.data.draft;
            draftVersionRef.current = 0;
            setInterviewState(getInitialInterviewState(response.data.draft));
            setDirty(false);
            setSaveState('idle');
            setStep('preview');
            setPublishMessage('Rama publicada correctamente.');
        } catch (requestError) {
            if (requestError?.response?.status === 409) {
                setError(requestError?.response?.data?.detail || 'Esta rama ya no se puede publicar.');
            } else {
                setError(requestError?.response?.data?.detail || 'No se pudo publicar la rama.');
            }
        } finally {
            setPublishing(false);
        }
    };

    const handleInterviewParentChange = (value) => {
        setSelectedParent(value);
        setInterviewState((currentState) => ({
            ...currentState,
            currentParentKey: value === '__ROOT__' ? null : value,
        }));
    };

    const handleMarkParentComplete = () => {
        moveInterviewToNextParent();
    };

    const handleStartEditing = (node) => {
        setEditingKey(node.local_key);
        setEditingName(node.name);
        setEditingGender(personsByKey[node.local_key]?.gender || '');
        setEditingBirthDate(personsByKey[node.local_key]?.birth_date || '');
    };

    const handleSaveNodeName = (localKey) => {
        const normalizedName = normalizeName(editingName);
        if (!normalizedName) {
            setError('El nombre no puede estar vacío.');
            return;
        }
        if (!editingGender) {
            setError('Selecciona el género antes de guardar.');
            return;
        }
        if (editingBirthDate && isFutureIsoDate(editingBirthDate)) {
            setError('La fecha de nacimiento no puede estar en el futuro.');
            return;
        }

        const existingPerson = personsByKey[localKey];
        const wouldBreakTwoProgenitorRule = draft.persons.some((person) => {
            const parents = parentsByChild.get(person.local_key) || [];
            if (!parents.includes(localKey) || parents.length !== 2) return false;
            const genders = parents.map((parentKey) => {
                if (parentKey === localKey) return editingGender;
                if (parentKey === null) return branch.root_person.gender;
                return personsByKey[parentKey]?.gender;
            });
            return genders[0] && genders[1] && genders[0] === genders[1];
        });

        if (wouldBreakTwoProgenitorRule) {
            setError(`No se puede cambiar el género de ${existingPerson?.name || 'esta persona'} porque dejaría dos progenitores del mismo género.`);
            return;
        }

        updateDraft((currentDraft) => ({
            ...currentDraft,
            persons: currentDraft.persons.map((person) => (
                person.local_key === localKey
                    ? {
                        ...person,
                        name: normalizedName,
                        gender: editingGender,
                        birth_date: editingBirthDate || null,
                    }
                    : person
            )),
        }));
        setEditingKey(null);
        setEditingName('');
        setEditingGender('');
        setEditingBirthDate('');
    };

    const handleDeleteNode = (localKey) => {
        const personName = personsByKey[localKey]?.name || 'esta persona';
        const shouldDelete = window.confirm(
            `Se eliminará ${personName} y todo su subárbol. Esta acción afecta a todos sus descendientes del borrador.`
        );
        if (!shouldDelete) {
            return;
        }

        updateDraft((currentDraft) => removeDraftSubtree(currentDraft, localKey));
        setSelectedPreviewKey(null);
        setInterviewState((currentState) => ({
            currentParentKey: currentState.currentParentKey === localKey ? null : currentState.currentParentKey,
            pendingParentKeys: currentState.pendingParentKeys.filter((key) => key !== localKey),
            completedParentKeys: currentState.completedParentKeys.filter((key) => key !== localKey),
        }));
    };

    const handleAddChildFromPreview = (parentKey) => {
        setStep('interview');
        setInterviewState((currentState) => ({
            ...currentState,
            currentParentKey: parentKey,
        }));
        setSelectedParent(parentKey ?? '__ROOT__');
    };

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

    if (error && !branch) {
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
            <main className="max-w-6xl mx-auto px-3 py-6 sm:px-4 sm:py-10 lg:py-16">
                <section className="rounded-2xl bg-white/90 backdrop-blur shadow-xl border border-amber-100 p-4 sm:p-6 md:p-8 lg:p-10">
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
                            {branch?.root_person?.birth_date && (
                                <p className="mt-1 text-sm text-stone-500">
                                    {formatLongBirthDate(branch.root_person.birth_date)}
                                </p>
                            )}
                        </div>
                        <div className="rounded-2xl border border-stone-200 p-5 bg-stone-50">
                            <p className="text-sm text-stone-500 mb-1">Estado actual</p>
                            <p className="text-xl font-semibold capitalize">{branch?.status}</p>
                        </div>
                    </div>

                    <div className="mb-6 flex flex-wrap gap-3">
                        <button
                            onClick={() => setStep('interview')}
                            disabled={isReadOnly}
                            className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
                                step === 'interview'
                                    ? 'bg-stone-900 text-white'
                                    : 'border border-stone-300 text-stone-700 hover:bg-stone-100'
                            }`}
                        >
                            Formulario guiado
                        </button>
                        <button
                            onClick={() => setStep('preview')}
                            className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
                                step === 'preview'
                                    ? 'bg-stone-900 text-white'
                                    : 'border border-stone-300 text-stone-700 hover:bg-stone-100'
                            }`}
                        >
                            Vista previa editable
                        </button>
                    </div>

                    {step === 'interview' && (
                        <div className="rounded-2xl border border-stone-200 p-5 bg-stone-50 mb-6">
                            <div className="flex flex-col gap-2 mb-5">
                                <p className="font-medium text-stone-900">Formulario guiado</p>
                                <p className="text-sm text-stone-600">
                                    Agrega descendientes por persona y guarda el borrador cuando termines este paso.
                                </p>
                            </div>

                            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
                                <div>
                                    <label className="block text-sm text-stone-600 mb-2" htmlFor="branch-parent-selector">
                                        Persona que estamos completando
                                    </label>
                                    <select
                                        id="branch-parent-selector"
                                        value={selectedParent}
                                        onChange={(event) => handleInterviewParentChange(event.target.value)}
                                        disabled={isReadOnly}
                                        className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-800"
                                    >
                                        {parentOptions.map((option) => (
                                            <option key={option.value} value={option.value}>
                                                {option.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <button
                                    onClick={handleMarkParentComplete}
                                    disabled={isReadOnly}
                                    className="rounded-xl border border-stone-300 px-4 py-3 text-sm text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
                                >
                                    No tiene más hijos
                                </button>
                            </div>

                            <div className="mt-5 rounded-2xl border border-amber-100 bg-white px-4 py-4">
                                <p className="text-sm text-stone-500 mb-1">Persona actual</p>
                                <p className="text-xl font-semibold">{currentParentName}</p>
                            </div>

                            <div className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_180px_auto]">
                                <input
                                    value={newChildName}
                                    onChange={(event) => setNewChildName(event.target.value)}
                                    placeholder={`Nombre de hijo/a de ${currentParentName || 'esta persona'}`}
                                    disabled={isReadOnly}
                                    className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-800"
                                />
                                <select
                                    value={newChildGender}
                                    onChange={(event) => setNewChildGender(event.target.value)}
                                    disabled={isReadOnly}
                                    aria-label="Género del hijo"
                                    className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-800"
                                >
                                    <option value="">Género</option>
                                    <option value="male">Masculino</option>
                                    <option value="female">Femenino</option>
                                </select>
                                <input
                                    type="date"
                                    value={newChildBirthDate}
                                    max={getTodayIsoDate()}
                                    onChange={(event) => setNewChildBirthDate(event.target.value)}
                                    disabled={isReadOnly}
                                    aria-label="Fecha de nacimiento del hijo"
                                    className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-800"
                                />
                                <button
                                    onClick={handleAddChild}
                                    disabled={isReadOnly}
                                    className="rounded-xl bg-stone-900 px-5 py-3 text-white transition hover:bg-stone-700 disabled:opacity-50"
                                >
                                    Agregar hijo
                                </button>
                            </div>

                            <div className="mt-5">
                                <p className="text-sm font-medium text-stone-700 mb-3">Hijos registrados aquí</p>
                                {currentChildren.length === 0 ? (
                                    <p className="text-sm text-stone-500">Todavía no hay hijos agregados para esta persona.</p>
                                ) : (
                                    <div className="flex flex-wrap gap-2">
                                        {currentChildren.map((child) => (
                                            <span
                                                key={child.local_key}
                                                className="rounded-full border border-stone-200 bg-white px-3 py-1 text-sm text-stone-700"
                                            >
                                                {child.name}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {step === 'preview' && previewGraph && (
                        <div className="rounded-2xl border border-stone-200 p-4 sm:p-5 bg-white mb-6">
                            <div className="flex flex-col gap-2 mb-5">
                                <p className="font-medium text-stone-900">Vista previa editable</p>
                                <p className="text-sm text-stone-600">
                                    Revisa el árbol visual, selecciona una persona y corrige la información desde el panel.
                                </p>
                            </div>
                            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px]">
                                <FamilyTree
                                    persons={previewGraph.persons}
                                    founderIds={previewGraph.founderIds}
                                    readOnly={isReadOnly}
                                    showNodeActions={false}
                                    showControls={false}
                                    showMiniMap={false}
                                    className="h-[300px] sm:h-[360px] md:h-[430px] lg:h-[560px]"
                                    onPersonClick={(person) => setSelectedPreviewKey(person.local_key ?? null)}
                                    onAddChildClick={(person) => handleAddChildFromPreview(person.local_key ?? null)}
                                />
                                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                                    <p className="text-sm text-stone-500 mb-1">Persona seleccionada</p>
                                    <p className="text-lg font-semibold text-stone-900">
                                        {selectedPreviewPerson?.name || 'Selecciona una persona'}
                                    </p>
                                    {selectedPreviewPerson && (
                                        <div className="mt-1 space-y-1 text-sm text-stone-500">
                                            <p>
                                                {selectedPreviewKey === null
                                                    ? 'Raíz de la rama'
                                                    : selectedPreviewPerson.gender === 'male' ? 'Masculino' : 'Femenino'}
                                            </p>
                                            {selectedPreviewPerson.birth_date ? (
                                                <p>{formatLongBirthDate(selectedPreviewPerson.birth_date)}</p>
                                            ) : selectedPreviewKey !== null ? (
                                                <p className="text-amber-700">Fecha pendiente para publicar</p>
                                            ) : null}
                                        </div>
                                    )}

                                    {selectedPreviewPerson && selectedPreviewKey !== null && (
                                        <div className="mt-4">
                                            <PhotoUploader
                                                name={selectedPreviewPerson.name}
                                                photoUrl={selectedPreviewPerson.photo_url}
                                                requestUpload={(payload) => requestDraftPhotoUpload(selectedPreviewKey, payload)}
                                                commitPhoto={(photoUrl) => commitBranchDraftPhoto(token, selectedPreviewKey, photoUrl)}
                                                removePhoto={() => removeBranchDraftPhoto(token, selectedPreviewKey)}
                                                onPhotoChange={(photoUrl) => updateDraftPhotoLocal(selectedPreviewKey, photoUrl)}
                                                disabled={isReadOnly || saving || publishing}
                                            />
                                        </div>
                                    )}

                                    {selectedPreviewPerson && editingKey === selectedPreviewKey && selectedPreviewKey !== null ? (
                                        <div className="mt-4 space-y-3">
                                            <input
                                                value={editingName}
                                                onChange={(event) => setEditingName(event.target.value)}
                                                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-800"
                                                aria-label={`Editar nombre de ${selectedPreviewPerson.name}`}
                                            />
                                            <select
                                                value={editingGender}
                                                onChange={(event) => setEditingGender(event.target.value)}
                                                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-800"
                                                aria-label={`Editar género de ${selectedPreviewPerson.name}`}
                                            >
                                                <option value="">Género</option>
                                                <option value="male">Masculino</option>
                                                <option value="female">Femenino</option>
                                            </select>
                                            <input
                                                type="date"
                                                value={editingBirthDate}
                                                max={getTodayIsoDate()}
                                                onChange={(event) => setEditingBirthDate(event.target.value)}
                                                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-800"
                                                aria-label={`Editar fecha de nacimiento de ${selectedPreviewPerson.name}`}
                                            />
                                            {editingBirthDate && (
                                                <p className="text-sm text-stone-500">{formatLongBirthDate(editingBirthDate)}</p>
                                            )}
                                            <div className="flex flex-wrap gap-2">
                                                <button
                                                    onClick={() => handleSaveNodeName(selectedPreviewKey)}
                                                    className="rounded-xl bg-stone-900 px-4 py-2 text-sm text-white transition hover:bg-stone-700"
                                                >
                                                    Guardar
                                                </button>
                                                <button
                                                    onClick={() => {
                                                        setEditingKey(null);
                                                        setEditingName('');
                                                        setEditingGender('');
                                                        setEditingBirthDate('');
                                                    }}
                                                    className="rounded-xl border border-stone-300 px-4 py-2 text-sm text-stone-700 transition hover:bg-stone-100"
                                                >
                                                    Cancelar
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="mt-4 flex flex-col gap-2">
                                            <button
                                                onClick={() => handleAddChildFromPreview(selectedPreviewKey)}
                                                disabled={isReadOnly || !selectedPreviewPerson}
                                                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
                                            >
                                                Agregar hijo
                                            </button>
                                            <button
                                                onClick={() => handleStartEditing(selectedPreviewPerson)}
                                                disabled={isReadOnly || selectedPreviewKey === null || !selectedPreviewPerson}
                                                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
                                            >
                                                Editar información
                                            </button>
                                            <button
                                                onClick={() => handleDeleteNode(selectedPreviewKey)}
                                                disabled={isReadOnly || selectedPreviewKey === null || !selectedPreviewPerson}
                                                className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                                            >
                                                Eliminar
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {hasValidationIssues && (
                        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4">
                            <p className="font-medium text-red-900 mb-2">Errores que debes corregir</p>
                            <ul className="list-disc ml-5 text-sm text-red-800">
                                {validationIssues.map((issue) => (
                                    <li key={issue}>{issue}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {hasPublishIssues && (
                        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
                            <p className="font-medium text-amber-900 mb-2">Pendientes antes de publicar</p>
                            <ul className="list-disc ml-5 text-sm text-amber-800">
                                {publishIssues.map((issue) => (
                                    <li key={issue}>{issue}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {validationWarnings.length > 0 && (
                        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
                            <p className="font-medium text-amber-900 mb-2">Advertencias</p>
                            <ul className="list-disc ml-5 text-sm text-amber-800">
                                {validationWarnings.map((warning) => (
                                    <li key={warning}>{warning}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {error && branch && (
                        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                            {error}
                        </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            onClick={handleSaveDraft}
                            disabled={saving || isReadOnly || hasValidationIssues}
                            className="px-5 py-2.5 rounded-lg bg-stone-900 text-white hover:bg-stone-700 transition disabled:opacity-50"
                        >
                            {saving ? 'Guardando...' : 'Guardar borrador'}
                        </button>
                        <button
                            onClick={handlePublishBranch}
                            disabled={publishing || saving || isReadOnly || hasValidationIssues || hasPublishIssues || dirty || draft.persons.length === 0}
                            className="px-5 py-2.5 rounded-lg bg-emerald-700 text-white hover:bg-emerald-600 transition disabled:opacity-50"
                        >
                            {publishing ? 'Publicando...' : 'Publicar rama'}
                        </button>
                        <button
                            onClick={() => setStep(step === 'interview' ? 'preview' : 'interview')}
                            className="px-5 py-2.5 rounded-lg border border-stone-300 text-stone-800 hover:bg-stone-100 transition"
                        >
                            {step === 'interview' ? 'Ver vista previa' : 'Volver al formulario'}
                        </button>
                        {isReadOnly && (
                            <p className="text-sm text-amber-800">
                                Esta rama está en solo lectura.
                            </p>
                        )}
                        {!isReadOnly && saveState === 'pending' && (
                            <p className="text-sm text-stone-500">Tienes cambios sin guardar.</p>
                        )}
                        {!isReadOnly && saveState === 'saving' && (
                            <p className="text-sm text-stone-500">Guardando...</p>
                        )}
                        {saveState === 'saved' && <p className="text-sm text-emerald-700">Borrador guardado.</p>}
                        {saveState === 'error' && saveErrorMessage && (
                            <p className="text-sm text-red-700">{saveErrorMessage}</p>
                        )}
                        {publishMessage && <p className="text-sm text-emerald-700">{publishMessage}</p>}
                    </div>
                </section>
            </main>
        </div>
    );
};

export default BranchPage;
