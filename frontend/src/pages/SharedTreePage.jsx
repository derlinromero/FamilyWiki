import { useCallback, useEffect, useState } from "react";
import { useParams } from 'react-router-dom';
import { getSharedTree } from '../services/api';
import FamilyTree from '../components/FamilyTree';
import TreeCanvasFrame from '../components/TreeCanvasFrame';
import { CompactDescendantStats, DetailedDescendantStats } from '../components/DescendantStats';
import { formatLongBirthDate } from '../utils/dates';
import { getInitials } from '../utils/photos';

const formatGender = (gender) => {
    if (gender === 'male') return 'Masculino';
    if (gender === 'female') return 'Femenino';
    return 'Sin género';
};

const SharedTreePage = () => {
    const { shareToken } = useParams();
    const [tree, setTree] = useState(null);
    const [persons, setPersons] = useState([]);
    const [selectedPerson, setSelectedPerson] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const loadSharedTree = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const response = await getSharedTree(shareToken);
            setTree(response.data.tree);
            setPersons(response.data.persons);
            setSelectedPerson(null);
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

    const founderIds = [
        tree?.founder_person_1_id,
        tree?.founder_person_2_id,
    ].filter(Boolean);
    const personsById = Object.fromEntries(persons.map((person) => [person.id, person]));
    const selectedPersonDetails = selectedPerson ? personsById[selectedPerson.id] || selectedPerson : null;
    const selectedStatsTitle = selectedPersonDetails && founderIds.includes(selectedPersonDetails.id) && founderIds.length === 2
        ? 'Descendencia del núcleo fundador'
        : 'Descendencia';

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

    return (
        <div className="min-h-screen bg-gray-50">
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
                            <div className="bg-yellow-100 border border-yellow-300 text-yellow-800 px-4 py-2 rounded-lg text-sm font-medium">
                                👁️ Solo Lectura
                            </div>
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
                            <section className="bg-white rounded-lg shadow p-4">
                                <p className="text-sm text-gray-500">
                                    {founderIds.length === 1 ? 'Descendencia del fundador' : 'Descendencia del núcleo fundador'}
                                </p>
                                <CompactDescendantStats statsSource={tree} />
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
                            />
                        </TreeCanvasFrame>
                    </>
                )}
            </div>

            {selectedPersonDetails && (
                <div className="fixed inset-y-0 right-0 z-50 flex max-w-full">
                    <div
                        className="w-screen bg-black bg-opacity-30"
                        onClick={() => setSelectedPerson(null)}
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
                                    onClick={() => setSelectedPerson(null)}
                                    className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
                                >
                                    Cerrar
                                </button>
                            </div>

                            <div className="mb-5 flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-gray-200 bg-white">
                                    {selectedPersonDetails.photo_url ? (
                                        <img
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
                </div>
            )}
        </div>
    );
};

export default SharedTreePage;
