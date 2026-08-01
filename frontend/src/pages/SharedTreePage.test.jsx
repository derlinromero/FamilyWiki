import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import SharedTreePage from './SharedTreePage';
import { PUBLIC_ATTRIBUTION_TEXT } from '../components/PublicAttribution';

const apiMocks = vi.hoisted(() => ({
    getSharedTree: vi.fn(),
}));

vi.mock('../services/api', () => apiMocks);

vi.mock('../components/FamilyTree', () => ({
    default: ({ persons, founderIds, readOnly, onPersonClick, showFullscreenControl }) => (
        <div data-testid="shared-family-tree">
            {persons.length} personas · {founderIds.length} fundadores · {readOnly ? 'solo lectura' : 'editable'}
            {showFullscreenControl ? ' · fullscreen disponible' : ''}
            {persons.map((person) => (
                <button key={person.id} type="button" onClick={() => onPersonClick(person)}>
                    {person.name}
                </button>
            ))}
        </div>
    ),
}));

function renderSharedTreePage(token = 'share-token') {
    return render(
        <MemoryRouter initialEntries={[`/share/${token}`]}>
            <Routes>
                <Route path="/share/:shareToken" element={<SharedTreePage />} />
            </Routes>
        </MemoryRouter>
    );
}

describe('SharedTreePage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('shows a warm welcome screen before revealing the shared tree', async () => {
        apiMocks.getSharedTree.mockResolvedValue({
            data: {
                tree: {
                    id: 42,
                    name: 'Familia Compartida',
                    public_theme: 'rose',
                    founder_person_1_id: 1,
                    founder_person_2_id: 2,
                    descendants_total: 3,
                    descendants_by_generation: [
                        { generation: 1, count: 1 },
                        { generation: 2, count: 0 },
                        { generation: 6, count: 2 },
                    ],
                },
                persons: [
                    { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [], descendants_total: 1, descendants_by_generation: [{ generation: 1, count: 1 }] },
                    { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [], descendants_total: 1, descendants_by_generation: [{ generation: 1, count: 1 }] },
                    { id: 3, name: 'Carlos', gender: 'male', progenitor_ids: [1, 2], descendants_total: 0, descendants_by_generation: [] },
                ],
            },
        });

        renderSharedTreePage();

        expect(await screen.findByRole('heading', { name: /La historia de la familia:\s*Compartida/ })).toBeInTheDocument();
        expect(screen.getByRole('main')).toHaveClass('bg-gradient-to-br', 'from-rose-200', 'via-rose-50', 'to-pink-200');
        expect(screen.getByText('Un recorrido por nuestras raíces, recuerdos y generaciones.')).toBeInTheDocument();
        expect(screen.getByText('Núcleo fundador')).toBeInTheDocument();
        expect(screen.getByText('Ana y Luis')).toBeInTheDocument();
        expect(screen.getByText(PUBLIC_ATTRIBUTION_TEXT)).toBeInTheDocument();
        expect(screen.queryByTestId('shared-family-tree')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Conocer la familia' }));

        expect(await screen.findByRole('heading', { name: 'Familia Compartida' })).toBeInTheDocument();
        await waitFor(() => {
            expect(screen.queryByRole('heading', { name: /La historia de la familia:\s*Compartida/ })).not.toBeInTheDocument();
        });
        expect(screen.getByTestId('shared-family-tree')).toHaveTextContent('3 personas · 2 fundadores · solo lectura');
        expect(screen.getByTestId('shared-family-tree')).toHaveTextContent('fullscreen disponible');
        expect(screen.getByRole('navigation')).toHaveClass('border-rose-400');
        expect(screen.getByText(PUBLIC_ATTRIBUTION_TEXT)).toBeInTheDocument();
        expect(screen.queryByText('👁️ Solo Lectura')).not.toBeInTheDocument();
        expect(screen.getByText('Descendencia del núcleo fundador')).toBeInTheDocument();
        expect(screen.getByText('3 descendientes')).toBeInTheDocument();
        expect(screen.getByText('1 hijo')).toBeInTheDocument();
        expect(screen.queryByText('6ta generación: 2')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Ver 1 generación más' }));
        const extraGenerationChip = screen.getByText('6ta generación: 2');
        const collapseButton = screen.getByRole('button', { name: 'Ocultar generaciones' });
        expect(extraGenerationChip).toBeInTheDocument();
        expect(extraGenerationChip).toHaveClass('bg-slate-50', 'border-slate-200', 'text-slate-900');
        expect(
            extraGenerationChip.compareDocumentPosition(collapseButton)
            & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();

        fireEvent.click(collapseButton);
        expect(screen.queryByText('6ta generación: 2')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Ana' }));
        expect(screen.getByText('Persona seleccionada')).toBeInTheDocument();
        expect(screen.getAllByText('Descendencia del núcleo fundador').length).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole('button', { name: 'Carlos' }));
        expect(screen.getByText('Sin descendientes registrados')).toBeInTheDocument();
        expect(screen.queryByText('Estás viendo un árbol genealógico compartido')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Crear mi Árbol' })).not.toBeInTheDocument();
        expect(screen.queryByText('¿Quieres crear tu propio árbol genealógico?')).not.toBeInTheDocument();
    });
});
