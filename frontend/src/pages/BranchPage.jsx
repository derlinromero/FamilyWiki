import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import FamilyTree from '../components/FamilyTree';
import PhotoUploader from '../components/PhotoUploader';
import PublicAttribution from '../components/PublicAttribution';
import TreeCanvasFrame from '../components/TreeCanvasFrame';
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
import { getInitials } from '../utils/photos';
import useDocumentTitle from '../utils/useDocumentTitle';

const AUTOSAVE_DELAY_MS = 1000;
const ROOT_KEY = '__ROOT__';

function loadCachedBranch(token) {
    return getPublicBranch(token);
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

function normalizeDraftPerson(person) {
    return {
        ...person,
        gender: person.gender ?? null,
        birth_date: person.birth_date ?? null,
        photo_url: person.photo_url ?? null,
        photo_unavailable: Boolean(person.photo_unavailable),
    };
}

function normalizeDraft(draft) {
    return {
        persons: (draft?.persons || []).map(normalizeDraftPerson),
        relationships: draft?.relationships || [],
    };
}

function getGenderLabel(gender) {
    if (gender === 'male') return 'Masculino';
    if (gender === 'female') return 'Femenino';
    return 'Pendiente';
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
            const parentName = parentKey === null ? rootPerson.name : personsByKey[parentKey]?.name || 'esta persona';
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
            issues.push('Hay una relación familiar incompleta.');
            return;
        }
        if (parentKey !== null && !personsByKey[parentKey]) {
            issues.push('Hay una relación familiar con un padre o madre que no existe.');
            return;
        }
        if (parentKey === relationship.child_key) {
            issues.push('Una persona no puede ser su propio padre o madre.');
        }
        if (seenRelationships.has(relationshipKey)) {
            issues.push('Hay una relación familiar duplicada.');
        }
        seenRelationships.add(relationshipKey);
    });

    draft.persons.forEach((person) => {
        if (person.birth_date && isFutureIsoDate(person.birth_date)) {
            issues.push(`${person.name} tiene una fecha de nacimiento futura.`);
        }
        const parents = parentsByChild.get(person.local_key) || [];
        if (parents.length < 1) {
            issues.push(`${person.name} debe estar conectado a la rama.`);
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

function collectPersonPublishIssues(person) {
    const issues = [];
    if (!normalizeName(person.name)) issues.push('Falta nombre');
    if (!person.gender) issues.push('Falta género');
    if (!person.birth_date) issues.push('Falta fecha');
    if (!person.photo_url && !person.photo_unavailable) issues.push('Falta foto o marcar "No tengo foto"');
    if (person.birth_date && isFutureIsoDate(person.birth_date)) issues.push('Fecha futura');
    return issues;
}

function getPersonCompletionDisplay({ isRoot = false, name = '', issues = [] }) {
    if (isRoot) {
        return {
            box: 'border-stone-200 bg-stone-100 shadow-sm',
            accent: 'bg-stone-300',
            labelClass: 'text-stone-500',
            detailClass: 'text-stone-500',
            actionClass: 'text-stone-500',
            label: 'Persona principal',
            detail: 'Raíz de la rama',
            action: 'Raíz',
        };
    }

    if (issues.length === 0) {
        return {
            box: 'border-emerald-200 bg-emerald-50 shadow-sm shadow-emerald-900/5',
            accent: 'bg-emerald-400',
            labelClass: 'text-emerald-700',
            detailClass: 'text-emerald-700',
            actionClass: 'text-emerald-700',
            label: 'Ya está completo',
            detail: 'Información completa',
            action: 'Listo',
        };
    }

    return {
        box: 'border-amber-200 bg-amber-50 shadow-sm shadow-amber-900/5',
        accent: 'bg-amber-400',
        labelClass: 'text-amber-700',
        detailClass: 'text-amber-800',
        actionClass: 'text-amber-700',
        label: 'Estás completando',
        detail: issues.join(' · ') || `${name || 'Esta persona'} tiene información pendiente`,
        action: 'Completar',
    };
}

function collectDraftPublishIssues(draft) {
    return draft.persons.flatMap((person) => (
        collectPersonPublishIssues(person).map((issue) => `${person.name || 'Una persona'}: ${issue}.`)
    ));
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

function getOrderedFamilyItems(rootPerson, draft) {
    const { personsByKey, childrenByParent } = buildDraftGraph(draft);
    const items = [{
        key: ROOT_KEY,
        name: rootPerson.name,
        gender: rootPerson.gender,
        birth_date: rootPerson.birth_date,
        photo_url: rootPerson.photo_url,
        depth: 0,
        isRoot: true,
        issues: [],
    }];
    const visited = new Set();

    const visit = (parentKey, depth) => {
        (childrenByParent.get(parentKey) || []).forEach((childKey) => {
            if (visited.has(childKey)) return;
            const person = personsByKey[childKey];
            if (!person) return;
            visited.add(childKey);
            items.push({
                ...person,
                key: childKey,
                depth,
                isRoot: false,
                issues: collectPersonPublishIssues(person),
            });
            visit(childKey, depth + 1);
        });
    };

    visit(null, 1);

    draft.persons.forEach((person) => {
        if (!visited.has(person.local_key)) {
            items.push({
                ...person,
                key: person.local_key,
                depth: 1,
                isRoot: false,
                disconnected: true,
                issues: collectPersonPublishIssues(person),
            });
        }
    });

    return items;
}

function getParentsForPerson(rootPerson, personsByKey, parentsByChild, localKey) {
    return (parentsByChild.get(localKey) || []).map((parentKey) => (
        parentKey === null ? rootPerson : personsByKey[parentKey]
    )).filter(Boolean);
}

const BranchPage = () => {
    const { token } = useParams();
    const navigate = useNavigate();
    const [branch, setBranch] = useState(null);
    const [draft, setDraft] = useState({ persons: [], relationships: [] });
    const [activeTab, setActiveTab] = useState('complete');
    const [selectedKey, setSelectedKey] = useState(ROOT_KEY);
    const [familyDrawerOpen, setFamilyDrawerOpen] = useState(false);
    const [newChildName, setNewChildName] = useState('');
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
                const normalizedDraft = normalizeDraft(response.data.draft);
                setBranch(response.data);
                setDraft(normalizedDraft);
                draftRef.current = normalizedDraft;
                draftVersionRef.current = 0;
                setSelectedKey(ROOT_KEY);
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

    const isReadOnly = branch?.status === 'published' || branch?.status === 'locked';
    useDocumentTitle(
        branch?.root_person?.name
            ? isReadOnly
                ? 'Rama publicada | FamilyWiki'
                : `Familia de ${branch.root_person.name} | FamilyWiki`
            : 'FamilyWiki'
    );

    const { personsByKey, childrenByParent, parentsByChild } = useMemo(() => buildDraftGraph(draft), [draft]);
    const previewGraph = useMemo(
        () => branch ? buildDraftFamilyTreePreview(branch.root_person, draft) : null,
        [branch, draft]
    );
    const validationIssues = useMemo(
        () => branch ? collectDraftValidationIssues(branch.root_person, draft) : [],
        [branch, draft]
    );
    const publishIssues = useMemo(() => collectDraftPublishIssues(draft), [draft]);
    const validationWarnings = useMemo(
        () => branch ? collectDuplicateNameWarnings(branch.root_person, draft) : [],
        [branch, draft]
    );
    const familyItems = useMemo(
        () => branch ? getOrderedFamilyItems(branch.root_person, draft) : [],
        [branch, draft]
    );
    const selectedPerson = selectedKey === ROOT_KEY ? branch?.root_person : personsByKey[selectedKey];
    const selectedParents = branch && selectedKey !== ROOT_KEY
        ? getParentsForPerson(branch.root_person, personsByKey, parentsByChild, selectedKey)
        : [];
    const selectedChildren = selectedKey === ROOT_KEY
        ? (childrenByParent.get(null) || []).map((childKey) => personsByKey[childKey]).filter(Boolean)
        : (childrenByParent.get(selectedKey) || []).map((childKey) => personsByKey[childKey]).filter(Boolean);
    const selectedIssues = selectedKey !== ROOT_KEY && selectedPerson ? collectPersonPublishIssues(selectedPerson) : [];
    const selectedPersonDisplay = getPersonCompletionDisplay({
        isRoot: selectedKey === ROOT_KEY,
        name: selectedPerson?.name,
        issues: selectedIssues,
    });
    const nextPendingItem = familyItems.find((item) => !item.isRoot && item.issues.length > 0);
    const shouldShowNextPendingButton = nextPendingItem && selectedKey !== nextPendingItem.key && selectedChildren.length === 0;
    const completeCount = draft.persons.filter((person) => collectPersonPublishIssues(person).length === 0).length;
    const photoPendingCount = draft.persons.filter((person) => !person.photo_url && !person.photo_unavailable).length;
    const hasValidationIssues = validationIssues.length > 0;
    const hasPublishIssues = publishIssues.length > 0;

    const setDraftState = (nextDraft, markDirty = true) => {
        const normalizedDraft = normalizeDraft(nextDraft);
        setDraft(normalizedDraft);
        draftRef.current = normalizedDraft;
        draftVersionRef.current += 1;
        if (markDirty) {
            setDirty(true);
            setSaveState('pending');
            setSaveErrorMessage('');
            setPublishMessage('');
            setError('');
        }
        return normalizedDraft;
    };

    const saveDraftPayload = useCallback(async (payload, { fromAutosave = false } = {}) => {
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
            const response = await saveBranchDraft(token, payload);
            const normalizedDraft = normalizeDraft(response.data.draft);
            const hasNewerChanges = draftVersionRef.current !== versionAtSaveStart;
            setBranch(response.data);
            if (!hasNewerChanges || !fromAutosave) {
                setDraft(normalizedDraft);
                draftRef.current = normalizedDraft;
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

    const saveDraftToServer = useCallback(
        (options) => saveDraftPayload(draftRef.current, options),
        [saveDraftPayload]
    );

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
            void saveDraftToServer({ fromAutosave: true });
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

    const scrollToPageTop = () => {
        window.requestAnimationFrame(() => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    };

    const handleChangeTab = (tab) => {
        setActiveTab(tab);
        if (tab === 'complete') {
            scrollToPageTop();
        }
    };

    const handleSelectPerson = (key, tab = 'complete') => {
        setSelectedKey(key);
        setFamilyDrawerOpen(false);
        setActiveTab(tab);
        scrollToPageTop();
    };

    const handleUpdateSelectedPerson = (changes) => {
        if (selectedKey === ROOT_KEY || isReadOnly) return;
        setDraftState({
            ...draftRef.current,
            persons: draftRef.current.persons.map((person) => (
                person.local_key === selectedKey ? { ...person, ...changes } : person
            )),
        });
    };

    const handleAddChild = async () => {
        const normalizedName = normalizeName(newChildName);
        if (!normalizedName) {
            setError('Escribe el nombre del hijo o hija antes de agregarlo.');
            return;
        }

        const parentKey = selectedKey === ROOT_KEY ? null : selectedKey;
        const newKey = createLocalKey();
        const nextDraft = {
            persons: [
                ...draftRef.current.persons,
                {
                    local_key: newKey,
                    name: normalizedName,
                    gender: null,
                    birth_date: null,
                    photo_url: null,
                    photo_unavailable: false,
                },
            ],
            relationships: [...draftRef.current.relationships, { parent_key: parentKey, child_key: newKey }],
        };

        const normalizedDraft = setDraftState(nextDraft);
        setNewChildName('');
        setActiveTab('complete');
        await saveDraftPayload(normalizedDraft);
    };

    const handleSaveDraft = async () => {
        if (autosaveTimerRef.current !== null) {
            window.clearTimeout(autosaveTimerRef.current);
            autosaveTimerRef.current = null;
        }

        await saveDraftToServer();
    };

    const updateDraftPhotoLocal = (localKey, photoUrl) => {
        setDraftState({
            ...draftRef.current,
            persons: draftRef.current.persons.map((person) => (
                person.local_key === localKey
                    ? { ...person, photo_url: photoUrl, photo_unavailable: photoUrl ? false : person.photo_unavailable }
                    : person
            )),
        }, false);
        if (photoUrl) {
            setSaveState('saved');
            setDirty(false);
        }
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

    const handleRemovePhoto = async (localKey) => {
        const response = await removeBranchDraftPhoto(token, localKey);
        setDraftState({
            ...draftRef.current,
            persons: draftRef.current.persons.map((person) => (
                person.local_key === localKey
                    ? { ...person, photo_url: null, photo_unavailable: false }
                    : person
            )),
        }, false);
        setSaveState('saved');
        setDirty(false);
        return response;
    };

    const handlePublishBranch = async () => {
        try {
            setPublishing(true);
            setPublishMessage('');
            setError('');
            setSaveErrorMessage('');

            const response = await publishBranch(token);
            const normalizedDraft = normalizeDraft(response.data.draft);
            setBranch(response.data);
            setDraft(normalizedDraft);
            draftRef.current = normalizedDraft;
            draftVersionRef.current = 0;
            setDirty(false);
            setSaveState('idle');
            setActiveTab('preview');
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

    const handleDeleteNode = (localKey, { nextSelectedKey = ROOT_KEY } = {}) => {
        if (!localKey || localKey === ROOT_KEY) return;
        const personName = personsByKey[localKey]?.name || 'esta persona';
        const shouldDelete = window.confirm(
            `Se eliminará ${personName} y todo su subárbol del borrador.`
        );
        if (!shouldDelete) return;

        const nextDraft = removeDraftSubtree(draftRef.current, localKey);
        setDraftState(nextDraft);
        const shouldKeepSelection = nextSelectedKey === ROOT_KEY || nextDraft.persons.some(
            (person) => person.local_key === nextSelectedKey
        );
        setSelectedKey(shouldKeepSelection ? nextSelectedKey : ROOT_KEY);
    };

    if (loading) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-stone-100">
                <p className="text-lg text-stone-700">Cargando rama familiar...</p>
            </div>
        );
    }

    if (error && !branch) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-stone-100 p-4">
                <div className="w-full max-w-md rounded-xl bg-white p-8 text-center shadow-lg">
                    <h1 className="mb-2 text-2xl font-bold text-stone-900">Acceso no disponible</h1>
                    <p className="mb-6 text-stone-600">{error}</p>
                    <button
                        onClick={() => navigate('/login')}
                        className="rounded-lg bg-stone-900 px-5 py-2.5 text-white transition hover:bg-stone-700"
                    >
                        Ir a inicio de sesión
                    </button>
                </div>
            </div>
        );
    }

    if (isReadOnly) {
        return (
            <div className="min-h-screen bg-stone-100 text-stone-900">
                <main className="mx-auto flex min-h-screen max-w-6xl flex-col px-3 py-4 sm:px-6">
                    <header className="mb-3 rounded-lg border border-stone-200 bg-white px-4 py-3 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Rama publicada</p>
                                <h1 className="break-words text-lg font-semibold text-stone-950">{branch.root_person.name}</h1>
                            </div>
                            <PublicAttribution variant="micro" className="w-fit shrink-0 sm:px-2 sm:py-1 sm:text-[10px] sm:text-stone-600" />
                        </div>
                    </header>
                    {previewGraph && (
                        <TreeCanvasFrame variant="branchPublished">
                            <FamilyTree
                                persons={previewGraph.persons}
                                founderIds={previewGraph.founderIds}
                                readOnly
                                showNodeActions={false}
                                showControls
                                showMiniMap={false}
                            />
                        </TreeCanvasFrame>
                    )}
                    {publishMessage && <p className="mt-3 text-sm text-emerald-700">{publishMessage}</p>}
                </main>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-stone-100 text-stone-900">
            <main className="mx-auto max-w-6xl px-3 py-4 sm:px-6 lg:py-8">
                <header className="mb-4 rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Rama familiar</p>
                            <h1 className="mt-1 break-words text-xl font-semibold text-stone-950 sm:text-2xl">
                                Familia de {branch.root_person.name}
                            </h1>
                            <p className="mt-1 text-sm text-stone-500">Árbol: {branch.tree_name}</p>
                        </div>
                        <PublicAttribution variant="micro" className="w-fit shrink-0 sm:px-2 sm:py-1 sm:text-[10px] sm:text-stone-600" />
                    </div>
                </header>

                <div className="sticky top-0 z-30 -mx-3 border-y border-stone-200 bg-white/95 px-3 py-3 backdrop-blur sm:static sm:mx-0 sm:mb-4 sm:rounded-lg sm:border sm:px-4">
                    {activeTab === 'complete' && (
                        <>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setFamilyDrawerOpen(true)}
                                    className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700"
                                >
                                    Elegir familiar
                                </button>
                                <div className={`relative min-w-0 flex-1 overflow-hidden rounded-lg border px-3 py-2 transition-colors ${selectedPersonDisplay.box}`}>
                                    <div className={`absolute inset-y-0 left-0 w-1 ${selectedPersonDisplay.accent}`} />
                                    <div className="min-w-0 pl-2">
                                        <p className={`text-[11px] font-semibold uppercase tracking-wide ${selectedPersonDisplay.labelClass}`}>
                                            {selectedPersonDisplay.label}
                                        </p>
                                        <p className="truncate text-sm font-medium text-stone-900">
                                            {selectedPerson?.name || 'Selecciona una persona'}
                                        </p>
                                        <p className={`text-xs ${selectedPersonDisplay.detailClass}`}>
                                            {selectedKey === ROOT_KEY ? selectedPersonDisplay.detail : selectedIssues.length === 0 ? 'Completa' : selectedPersonDisplay.detail}
                                        </p>
                                    </div>
                                </div>
                            </div>
                            {shouldShowNextPendingButton && (
                                <button
                                    type="button"
                                    onClick={() => handleSelectPerson(nextPendingItem.key)}
                                    className="mt-3 w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-left text-sm text-amber-900"
                                >
                                    <span className="font-medium">Siguiente pendiente: {nextPendingItem.name}</span>
                                    <span className="block text-xs">{nextPendingItem.issues.join(' · ')}</span>
                                </button>
                            )}
                        </>
                    )}
                    <div className={`${activeTab === 'complete' ? 'mt-3' : ''} grid grid-cols-3 rounded-lg bg-stone-100 p-1 text-sm font-medium`}>
                        {[
                            ['complete', 'Completar'],
                            ['preview', 'Vista previa'],
                            ['review', 'Revisar'],
                        ].map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                onClick={() => handleChangeTab(key)}
                                className={`rounded-md px-2 py-2 transition ${
                                    activeTab === key ? 'bg-white text-stone-950 shadow-sm' : 'text-stone-600'
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                {familyDrawerOpen && (
                    <div className="fixed inset-0 z-50 bg-stone-950/40" onClick={() => setFamilyDrawerOpen(false)}>
                        <aside
                            className="h-full w-[86vw] max-w-sm overflow-y-auto bg-white p-4 shadow-xl"
                            onClick={(event) => event.stopPropagation()}
                        >
                            <div className="mb-4 flex items-center justify-between">
                                <p className="font-semibold text-stone-950">Elegir familiar</p>
                                <button
                                    type="button"
                                    onClick={() => setFamilyDrawerOpen(false)}
                                    className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
                                >
                                    Cerrar
                                </button>
                            </div>
                            <div className="space-y-2">
                                {familyItems.map((item) => (
                                    <button
                                        key={item.key}
                                        type="button"
                                        onClick={() => handleSelectPerson(item.key)}
                                        className={`w-full rounded-lg border px-3 py-2 text-left transition ${
                                            selectedKey === item.key
                                                ? 'border-amber-300 bg-amber-50'
                                                : 'border-stone-200 bg-white hover:bg-stone-50'
                                        }`}
                                        style={{ paddingLeft: `${12 + Math.min(item.depth, 4) * 14}px` }}
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-50 text-sm font-semibold text-blue-700">
                                                {item.photo_url ? (
                                                    <img crossOrigin="anonymous" src={item.photo_url} alt="" className="h-full w-full object-cover" />
                                                ) : getInitials(item.name)}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-medium text-stone-900">{item.name}</p>
                                                <p className="truncate text-xs text-stone-500">
                                                    {item.isRoot ? 'Raíz' : item.issues.length === 0 ? 'Completa' : item.issues.join(' · ')}
                                                </p>
                                            </div>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </aside>
                    </div>
                )}

                {activeTab === 'complete' && selectedPerson && (
                    <section className="space-y-4">
                        <div className="rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
                            <div className="mb-4 flex items-center gap-3">
                                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-50 font-semibold text-blue-700">
                                    {selectedPerson.photo_url ? (
                                        <img crossOrigin="anonymous" src={selectedPerson.photo_url} alt="" className="h-full w-full object-cover" />
                                    ) : getInitials(selectedPerson.name)}
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                                        {selectedKey === ROOT_KEY ? 'Persona raíz' : 'Completa sus datos'}
                                    </p>
                                    <h2 className="truncate text-xl font-semibold text-stone-950">{selectedPerson.name}</h2>
                                </div>
                            </div>

                            {selectedKey === ROOT_KEY ? (
                                <div className="space-y-2 text-sm text-stone-600">
                                    <p>Esta persona ya existe en el árbol. Puedes agregar sus hijos para completar la rama.</p>
                                    {selectedPerson.birth_date && <p>{formatLongBirthDate(selectedPerson.birth_date)}</p>}
                                    <p>{getGenderLabel(selectedPerson.gender)}</p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    <label className="block text-sm font-medium text-stone-700" htmlFor="branch-person-name">
                                        Nombre
                                    </label>
                                    <input
                                        id="branch-person-name"
                                        value={selectedPerson.name}
                                        onChange={(event) => handleUpdateSelectedPerson({ name: event.target.value })}
                                        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-3 text-stone-900"
                                    />
                                    <label className="block text-sm font-medium text-stone-700" htmlFor="branch-person-gender">
                                        Género
                                    </label>
                                    <select
                                        id="branch-person-gender"
                                        value={selectedPerson.gender || ''}
                                        onChange={(event) => handleUpdateSelectedPerson({ gender: event.target.value || null })}
                                        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-3 text-stone-900"
                                    >
                                        <option value="">Seleccionar</option>
                                        <option value="male">Masculino</option>
                                        <option value="female">Femenino</option>
                                    </select>
                                    <label className="block text-sm font-medium text-stone-700" htmlFor="branch-person-birth-date">
                                        Fecha de nacimiento
                                    </label>
                                    <input
                                        id="branch-person-birth-date"
                                        type="date"
                                        value={selectedPerson.birth_date || ''}
                                        max={getTodayIsoDate()}
                                        onChange={(event) => handleUpdateSelectedPerson({ birth_date: event.target.value || null })}
                                        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-3 text-stone-900"
                                    />
                                    {selectedPerson.birth_date && (
                                        <p className="text-sm text-stone-500">{formatLongBirthDate(selectedPerson.birth_date)}</p>
                                    )}
                                </div>
                            )}
                        </div>

                        {selectedKey !== ROOT_KEY && (
                            <div className="rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
                                <h3 className="text-base font-semibold text-stone-950">Foto</h3>
                                <p className="mb-3 text-sm text-stone-500">Agrega una foto o marca que no tienes una.</p>
                                <PhotoUploader
                                    name={selectedPerson.name}
                                    photoUrl={selectedPerson.photo_url}
                                    requestUpload={(payload) => requestDraftPhotoUpload(selectedKey, payload)}
                                    commitPhoto={(photoUrl) => commitBranchDraftPhoto(token, selectedKey, photoUrl)}
                                    removePhoto={() => handleRemovePhoto(selectedKey)}
                                    onPhotoChange={(photoUrl) => updateDraftPhotoLocal(selectedKey, photoUrl)}
                                    disabled={saving || publishing}
                                    helperText="Necesaria para publicar, salvo que marques que no tienes foto."
                                />
                                <label className="mt-3 flex items-start gap-3 rounded-lg border border-stone-200 bg-stone-50 p-3 text-sm text-stone-700">
                                    <input
                                        type="checkbox"
                                        checked={Boolean(selectedPerson.photo_unavailable)}
                                        disabled={Boolean(selectedPerson.photo_url)}
                                        onChange={(event) => handleUpdateSelectedPerson({ photo_unavailable: event.target.checked })}
                                        className="mt-1"
                                    />
                                    <span>No tengo foto de esta persona</span>
                                </label>
                            </div>
                        )}

                        <div className="rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
                            <h3 className="text-base font-semibold text-stone-950">Padres</h3>
                            {selectedKey === ROOT_KEY ? (
                                <p className="mt-2 text-sm text-stone-500">Es la raíz de esta rama.</p>
                            ) : selectedParents.length > 0 ? (
                                <div className="mt-2 flex flex-wrap gap-2">
                                    {selectedParents.map((parent) => (
                                        <span key={parent.id || parent.local_key || parent.name} className="rounded-full bg-stone-100 px-3 py-1 text-sm text-stone-700">
                                            {parent.name}
                                        </span>
                                    ))}
                                </div>
                            ) : (
                                <p className="mt-2 text-sm text-amber-700">Hay una relación familiar incompleta.</p>
                            )}
                        </div>

                        <div className="rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
                            <h3 className="text-base font-semibold text-stone-950">Hijos</h3>
                            <p className="mt-1 text-sm text-stone-500">Agrega todos sus hijos aquí. Después entra a cada hijo para completar su información y su propia subrama.</p>
                            <div className="mt-3 space-y-2">
                                {selectedChildren.length === 0 ? (
                                    <p className="text-sm text-stone-500">Todavía no hay hijos agregados para esta persona.</p>
                                ) : selectedChildren.map((child) => {
                                    const childIssues = collectPersonPublishIssues(child);
                                    const childDisplay = getPersonCompletionDisplay({
                                        name: child.name,
                                        issues: childIssues,
                                    });
                                    return (
                                        <div
                                            key={child.local_key}
                                            className={`relative flex w-full items-stretch gap-2 overflow-hidden rounded-lg border p-2 text-sm transition ${childDisplay.box}`}
                                        >
                                            <span className={`absolute inset-y-0 left-0 w-1 ${childDisplay.accent}`} />
                                            <button
                                                type="button"
                                                onClick={() => handleSelectPerson(child.local_key)}
                                                className="min-w-0 flex-1 rounded-md px-2 py-1 text-left transition hover:bg-white/60 focus:outline-none focus:ring-2 focus:ring-amber-300"
                                            >
                                                <span className="flex items-center justify-between gap-3">
                                                    <span className="min-w-0">
                                                        <span className="block truncate font-medium text-stone-900">{child.name}</span>
                                                        <span className={`block truncate text-xs ${childDisplay.detailClass}`}>
                                                            {childDisplay.detail}
                                                        </span>
                                                    </span>
                                                    <span className={`shrink-0 text-xs font-semibold ${childDisplay.actionClass}`}>
                                                        {childDisplay.action}
                                                    </span>
                                                </span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    handleDeleteNode(child.local_key, { nextSelectedKey: selectedKey });
                                                }}
                                                className="shrink-0 rounded-md border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-200"
                                            >
                                                Eliminar
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                                <input
                                    value={newChildName}
                                    onChange={(event) => setNewChildName(event.target.value)}
                                    placeholder={`Nombre de hijo/a de ${selectedPerson.name}`}
                                    className="min-h-[44px] flex-1 rounded-lg border border-stone-300 px-3 py-2"
                                />
                                <button
                                    type="button"
                                    onClick={handleAddChild}
                                    disabled={saving}
                                    className="min-h-[44px] rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 disabled:opacity-50"
                                >
                                    Agregar hijo
                                </button>
                            </div>
                        </div>

                        {selectedKey !== ROOT_KEY && (
                            <div className="rounded-lg border border-red-100 bg-white p-4 shadow-sm">
                                <button
                                    type="button"
                                    onClick={() => handleDeleteNode(selectedKey)}
                                    className="w-full rounded-lg border border-red-200 px-4 py-3 text-sm font-medium text-red-700"
                                >
                                    Eliminar esta persona
                                </button>
                            </div>
                        )}
                    </section>
                )}

                {activeTab === 'preview' && previewGraph && (
                    <section className="rounded-lg border border-stone-200 bg-white p-3 shadow-sm">
                        <div className="mb-3">
                            <h2 className="text-lg font-semibold text-stone-950">Vista previa</h2>
                            <p className="text-sm text-stone-500">Toca una persona para editarla.</p>
                        </div>
                        <TreeCanvasFrame variant="collaboration">
                            <FamilyTree
                                persons={previewGraph.persons}
                                founderIds={previewGraph.founderIds}
                                readOnly
                                showNodeActions={false}
                                showControls
                                showMiniMap={false}
                                onPersonClick={(person) => handleSelectPerson(person.local_key ?? ROOT_KEY)}
                            />
                        </TreeCanvasFrame>
                    </section>
                )}

                {activeTab === 'review' && (
                    <section className="space-y-4">
                        <div className="grid gap-3 sm:grid-cols-3">
                            <div className="rounded-lg border border-stone-200 bg-white p-4">
                                <p className="text-sm text-stone-500">Familiares nuevos</p>
                                <p className="text-2xl font-semibold">{draft.persons.length}</p>
                            </div>
                            <div className="rounded-lg border border-stone-200 bg-white p-4">
                                <p className="text-sm text-stone-500">Completos</p>
                                <p className="text-2xl font-semibold">{completeCount}</p>
                            </div>
                            <div className="rounded-lg border border-stone-200 bg-white p-4">
                                <p className="text-sm text-stone-500">Fotos pendientes</p>
                                <p className="text-2xl font-semibold">{photoPendingCount}</p>
                            </div>
                        </div>

                        {validationIssues.length > 0 && (
                            <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                                <p className="font-medium text-red-900">Errores familiares</p>
                                <ul className="mt-2 space-y-1 text-sm text-red-800">
                                    {validationIssues.map((issue) => <li key={issue}>{issue}</li>)}
                                </ul>
                            </div>
                        )}

                        {publishIssues.length > 0 && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                                <p className="font-medium text-amber-900">Pendientes antes de publicar</p>
                                <div className="mt-3 space-y-2">
                                    {draft.persons.filter((person) => collectPersonPublishIssues(person).length > 0).map((person) => (
                                        <button
                                            key={person.local_key}
                                            type="button"
                                            onClick={() => handleSelectPerson(person.local_key)}
                                            className="w-full rounded-lg bg-white px-3 py-2 text-left text-sm text-amber-900"
                                        >
                                            <span className="font-medium">{person.name || 'Persona sin nombre'}</span>
                                            <span className="block text-xs">{collectPersonPublishIssues(person).join(' · ')}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {validationWarnings.length > 0 && (
                            <div className="rounded-lg border border-amber-200 bg-white p-4">
                                <p className="font-medium text-amber-900">Advertencias</p>
                                <ul className="mt-2 space-y-1 text-sm text-amber-800">
                                    {validationWarnings.map((warning) => <li key={warning}>{warning}</li>)}
                                </ul>
                            </div>
                        )}

                        {error && (
                            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                                {error}
                            </div>
                        )}

                        <div className="rounded-lg border border-stone-200 bg-white p-4 shadow-sm">
                            <button
                                type="button"
                                onClick={handlePublishBranch}
                                disabled={publishing || saving || hasValidationIssues || hasPublishIssues || dirty || draft.persons.length === 0}
                                className="w-full rounded-lg bg-emerald-700 px-5 py-3 font-medium text-white transition hover:bg-emerald-600 disabled:opacity-50"
                            >
                                {publishing ? 'Publicando...' : 'Publicar rama'}
                            </button>
                            {dirty && <p className="mt-2 text-center text-sm text-stone-500">Guarda los cambios antes de publicar.</p>}
                            {publishMessage && <p className="mt-2 text-center text-sm text-emerald-700">{publishMessage}</p>}
                        </div>
                    </section>
                )}

                <footer className="mt-4 flex flex-col gap-2 rounded-lg border border-stone-200 bg-white p-4 text-sm shadow-sm sm:flex-row sm:items-center">
                    <button
                        type="button"
                        onClick={handleSaveDraft}
                        disabled={saving || hasValidationIssues}
                        className="min-h-[44px] rounded-lg bg-stone-900 px-5 py-2.5 font-medium text-white transition hover:bg-stone-700 disabled:opacity-50"
                    >
                        {saving ? 'Guardando...' : 'Guardar borrador'}
                    </button>
                    {saveState === 'pending' && <p className="text-stone-500">Tienes cambios sin guardar.</p>}
                    {saveState === 'saving' && <p className="text-stone-500">Guardando...</p>}
                    {saveState === 'saved' && <p className="text-emerald-700">Borrador guardado.</p>}
                    {saveState === 'error' && saveErrorMessage && <p className="text-red-700">{saveErrorMessage}</p>}
                    {error && activeTab !== 'review' && <p className="text-red-700">{error}</p>}
                </footer>
            </main>
        </div>
    );
};

export default BranchPage;
