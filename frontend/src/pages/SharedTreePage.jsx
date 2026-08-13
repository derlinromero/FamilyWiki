import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from 'react-router-dom';
import { getSharedTree } from '../services/api';
import FamilyTree from '../components/FamilyTree';
import PublicAttribution from '../components/PublicAttribution';
import TreeCanvasFrame from '../components/TreeCanvasFrame';
import { CompactDescendantStats, DetailedDescendantStats } from '../components/DescendantStats';
import { formatLongBirthDate } from '../utils/dates';
import { getInitials } from '../utils/photos';
import { getTreeTheme } from '../utils/treeThemes';
import useDocumentTitle from '../utils/useDocumentTitle';

const formatGender = (gender) => {
    if (gender === 'male') return 'Masculino';
    if (gender === 'female') return 'Femenino';
    return 'Sin género';
};

const SelectedPersonPanel = ({
    selectedPersonDetails,
    selectedStatsTitle,
    onClose,
}) => (
    <>
        <div
            className="w-screen bg-black bg-opacity-30"
            onClick={onClose}
        />
        <aside className="relative h-full w-screen max-w-md overflow-y-auto bg-white shadow-2xl">
            <div className="p-6">
                <div className="mb-5 flex items-start justify-between gap-4">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                            Persona seleccionada
                        </p>
                        <h2 className="mt-1 text-2xl font-bold text-gray-900">
                            {selectedPersonDetails.name}
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
                    >
                        Cerrar
                    </button>
                </div>

                <div className="mb-5 flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-gray-200 bg-white">
                        {selectedPersonDetails.photo_url ? (
                            <img
                                crossOrigin="anonymous"
                                src={selectedPersonDetails.photo_url}
                                alt={`Foto de ${selectedPersonDetails.name}`}
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            <div className="flex h-full w-full items-center justify-center text-base font-semibold text-gray-700">
                                {getInitials(selectedPersonDetails.name)}
                            </div>
                        )}
                    </div>
                    <div>
                        <p className="text-sm font-medium text-gray-900">{selectedPersonDetails.name}</p>
                        <p className="mt-1 text-sm text-gray-600">{formatGender(selectedPersonDetails.gender)}</p>
                        {selectedPersonDetails.birth_date && (
                            <p className="mt-1 text-sm text-gray-600">
                                {formatLongBirthDate(selectedPersonDetails.birth_date)}
                            </p>
                        )}
                    </div>
                </div>

                <DetailedDescendantStats
                    statsSource={selectedPersonDetails}
                    title={selectedStatsTitle}
                />
            </div>
        </aside>
    </>
);

const FounderPortrait = ({ person, theme }) => {
    if (!person.photo_url) return null;

    return (
        <div className={`h-36 w-36 overflow-hidden rounded-full border-4 border-white bg-white shadow-xl ${theme.welcome.founderPhotoShadow}`}>
            <img
                crossOrigin="anonymous"
                src={person.photo_url}
                alt={`Foto de ${person.name}`}
                className="h-full w-full object-cover"
            />
        </div>
    );
};

const formatFounderNames = (founderPeople) => {
    const names = founderPeople
        .map((person) => person.name)
        .filter(Boolean);

    if (names.length <= 1) return names[0] || '';

    return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
};

const FounderNamePlate = ({ founderNames, hasFounderPhoto, theme }) => (
    <div
        className={`${hasFounderPhoto ? 'mt-7 border-t border-stone-200 pt-6' : `mt-8 rounded-lg border px-10 py-8 shadow-inner shadow-white/70 ${theme.welcome.namePlate}`}`}
    >
        <p className={`${hasFounderPhoto ? 'text-3xl' : 'text-4xl'} font-bold leading-tight text-stone-950`}>
            {founderNames}
        </p>
    </div>
);

const formatWelcomeFamilyName = (treeName) => (
    treeName
        ? treeName.replace(/^familia\b\s*/i, '').trim() || treeName
        : 'este árbol familiar'
);

const SharedTreeWelcome = ({
    treeName,
    founderPeople,
    theme,
    isLeaving,
    onEnter,
}) => {
    const hasFounders = founderPeople.length > 0;
    const founderLabel = founderPeople.length === 1 ? 'Fundador/a' : 'Núcleo fundador';
    const hasFounderPhoto = founderPeople.some((person) => person.photo_url);
    const founderNames = formatFounderNames(founderPeople);
    const displayFamilyName = formatWelcomeFamilyName(treeName);

    return (
        <main
            className={`min-h-screen overflow-hidden transition-opacity duration-500 ease-out motion-reduce:transition-none ${theme.welcome.page} ${isLeaving ? 'opacity-0' : 'opacity-100'}`}
        >
            <section className="relative flex min-h-screen items-center justify-center px-8 py-16">
                <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-white/60 to-transparent" aria-hidden="true" />
                <div className={`absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t to-transparent ${theme.welcome.bottomGlow}`} aria-hidden="true" />
                <div className={`absolute inset-y-12 left-0 w-px bg-gradient-to-b from-transparent to-transparent ${theme.welcome.leftLine}`} aria-hidden="true" />
                <div className={`absolute inset-y-12 right-0 w-px bg-gradient-to-b from-transparent to-transparent ${theme.welcome.rightLine}`} aria-hidden="true" />

                <div className={`relative mx-auto grid w-full max-w-6xl items-center gap-12 transition-all duration-500 ease-out motion-reduce:transition-none lg:grid-cols-[1.1fr_0.9fr] ${isLeaving ? 'translate-y-3' : 'translate-y-0'}`}>
                    <div className="max-w-3xl">
                        <h1 className="text-5xl font-bold leading-tight text-stone-950 sm:text-6xl lg:text-7xl">
                            La historia de la familia:
                            <span className="block">{displayFamilyName}</span>
                        </h1>
                        <p className="mt-6 max-w-2xl text-xl leading-8 text-stone-700">
                            Un recorrido por nuestras raíces, recuerdos y generaciones.
                        </p>
                        <button
                            type="button"
                            onClick={onEnter}
                            className={`mt-10 cursor-pointer rounded-full bg-stone-950 px-8 py-4 text-base font-semibold text-white shadow-xl shadow-stone-950/15 transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-offset-4 ${theme.welcome.buttonHover} ${theme.welcome.focus}`}
                        >
                            Conocer la familia
                        </button>
                    </div>

                    {hasFounders && (
                        <aside className={`justify-self-center rounded-lg border p-12 text-center shadow-2xl backdrop-blur ${theme.welcome.founderCard}`}>
                            <p className="text-sm font-semibold uppercase tracking-[0.22em] text-stone-500">
                                {founderLabel}
                            </p>
                            {hasFounderPhoto && (
                                <div className="mt-8 flex items-start justify-center gap-10">
                                    {founderPeople.map((person) => (
                                        <FounderPortrait key={person.id} person={person} theme={theme} />
                                    ))}
                                </div>
                            )}
                            <FounderNamePlate
                                founderNames={founderNames}
                                hasFounderPhoto={hasFounderPhoto}
                                theme={theme}
                            />
                        </aside>
                    )}
                </div>
                <PublicAttribution variant="floating" className="sm:right-8 sm:bottom-8" />
            </section>
        </main>
    );
};

const SharedTreePage = () => {
    const { shareToken } = useParams();
    const [tree, setTree] = useState(null);
    const [persons, setPersons] = useState([]);
    const [selectedPerson, setSelectedPerson] = useState(null);
    const [hasEnteredTree, setHasEnteredTree] = useState(false);
    const [isLeavingWelcome, setIsLeavingWelcome] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const welcomeTransitionTimeoutRef = useRef(null);

    useDocumentTitle(tree?.name ? `${tree.name} | FamilyWiki` : 'FamilyWiki');

    const loadSharedTree = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const response = await getSharedTree(shareToken);
            setTree(response.data.tree);
            setPersons(response.data.persons);
            setSelectedPerson(null);
            setHasEnteredTree(false);
            setIsLeavingWelcome(false);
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

    useEffect(() => () => {
        if (welcomeTransitionTimeoutRef.current) {
            window.clearTimeout(welcomeTransitionTimeoutRef.current);
        }
    }, []);

    const founderIds = [
        tree?.founder_person_1_id,
        tree?.founder_person_2_id,
    ].filter(Boolean);
    const personsById = Object.fromEntries(persons.map((person) => [person.id, person]));
    const founderPeople = founderIds
        .map((founderId) => personsById[founderId])
        .filter(Boolean);
    const selectedPersonDetails = selectedPerson ? personsById[selectedPerson.id] || selectedPerson : null;
    const theme = getTreeTheme(tree?.public_theme);
    const selectedStatsTitle = selectedPersonDetails && founderIds.includes(selectedPersonDetails.id) && founderIds.length === 2
        ? 'Descendencia del núcleo fundador'
        : 'Descendencia';
    const selectedPersonPanel = selectedPersonDetails && (
        <SelectedPersonPanel
            selectedPersonDetails={selectedPersonDetails}
            selectedStatsTitle={selectedStatsTitle}
            onClose={() => setSelectedPerson(null)}
        />
    );
    const fullscreenOverlay = (
        <>
            {selectedPersonPanel && (
                <div className="pointer-events-auto absolute inset-y-0 right-0 z-40 flex max-w-full">
                    {selectedPersonPanel}
                </div>
            )}
        </>
    );
    const handleEnterTree = () => {
        setIsLeavingWelcome(true);
        if (welcomeTransitionTimeoutRef.current) {
            window.clearTimeout(welcomeTransitionTimeoutRef.current);
        }
        welcomeTransitionTimeoutRef.current = window.setTimeout(() => {
            setHasEnteredTree(true);
        }, 450);
    };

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
            <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
                <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-8 text-center">
                    <div className="text-6xl mb-4">😕</div>
                    <h2 className="text-2xl font-bold text-gray-800 mb-2">
                        {error.includes('no encontrado') ? 'Árbol No Encontrado' : 'Error'}
                    </h2>
                    <p className="text-gray-600 mb-6">{error}</p>
                </div>
            </div>
        );
    }

    if (!hasEnteredTree) {
        return (
            <SharedTreeWelcome
                treeName={tree?.name}
                founderPeople={founderPeople}
                theme={theme}
                isLeaving={isLeavingWelcome}
                onEnter={handleEnterTree}
            />
        );
    }

    return (
        <div className="min-h-screen overflow-x-hidden bg-gray-50">
            <nav className={`relative bg-white shadow-sm border-b-4 ${theme.public.navBorder}`}>
                <div className="mx-auto max-w-7xl px-4 py-4">
                    <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
                        <div className="hidden sm:block" aria-hidden="true" />
                        <div className="flex items-center justify-center text-center">
                            <div>
                                <h1 className="text-3xl font-bold text-gray-800 sm:text-4xl">{tree?.name}</h1>
                                <span className="text-base text-gray-500">
                                    ({persons.length} {persons.length === 1 ? 'persona' : 'personas'})
                                </span>
                            </div>
                        </div>
                        <div className="flex items-center justify-center gap-3 sm:absolute sm:right-2 sm:top-1/2 sm:-translate-y-1/2">
                            <PublicAttribution variant="compact" />
                        </div>
                    </div>
                </div>
            </nav>

            <div className="max-w-7xl mx-auto px-4 py-4 space-y-4">
                {persons.length === 0 ? (
                    <div className="bg-white rounded-lg shadow p-12 text-center">
                        <div className="text-6xl mb-4">🌳</div>
                        <p className="text-gray-500 text-lg mb-4">
                            Este árbol genealógico aún no tiene personas.
                        </p>
                    </div>
                ) : (
                    <>
                        {founderIds.length > 0 && (
                            <section className={`rounded-lg border bg-white p-4 text-center shadow ${theme.public.statCard}`}>
                                <p className={`text-base ${theme.public.statLabel}`}>
                                    {founderIds.length === 1 ? 'Descendencia del fundador' : 'Descendencia del núcleo fundador'}
                                </p>
                                <CompactDescendantStats statsSource={tree} size="large" themeId={theme.id} />
                            </section>
                        )}

                        <TreeCanvasFrame
                            variant="public"
                            className="relative left-1/2 w-screen -translate-x-1/2 px-2 sm:px-4"
                        >
                            <FamilyTree
                                persons={persons}
                                founderIds={founderIds}
                                onPersonClick={setSelectedPerson}
                                readOnly={true}
                                showFullscreenControl
                                fullscreenOverlay={fullscreenOverlay}
                            />
                        </TreeCanvasFrame>
                    </>
                )}
            </div>

            {selectedPersonDetails && (
                <div className="fixed inset-y-0 right-0 z-50 flex max-w-full">
                    {selectedPersonPanel}
                </div>
            )}
        </div>
    );
};

export default SharedTreePage;
