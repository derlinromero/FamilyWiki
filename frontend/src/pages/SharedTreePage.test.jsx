import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import SharedTreePage from './SharedTreePage';

const apiMocks = vi.hoisted(() => ({
    getSharedTree: vi.fn(),
}));

vi.mock('../services/api', () => apiMocks);

vi.mock('../components/FamilyTree', () => ({
    default: ({ persons, founderIds, readOnly }) => (
        <div data-testid="shared-family-tree">
            {persons.length} personas · {founderIds.length} fundadores · {readOnly ? 'solo lectura' : 'editable'}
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

    it('prioritizes the public tree without marketing cards', async () => {
        apiMocks.getSharedTree.mockResolvedValue({
            data: {
                tree: {
                    id: 42,
                    name: 'Árbol Compartido',
                    founder_person_1_id: 1,
                    founder_person_2_id: 2,
                },
                persons: [
                    { id: 1, name: 'Ana', gender: 'female', progenitor_ids: [] },
                    { id: 2, name: 'Luis', gender: 'male', progenitor_ids: [] },
                    { id: 3, name: 'Carlos', gender: 'male', progenitor_ids: [1, 2] },
                ],
            },
        });

        renderSharedTreePage();

        expect(await screen.findByText('Árbol Compartido')).toBeInTheDocument();
        expect(screen.getByTestId('shared-family-tree')).toHaveTextContent('3 personas · 2 fundadores · solo lectura');
        expect(screen.queryByText('Estás viendo un árbol genealógico compartido')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Crear mi Árbol' })).not.toBeInTheDocument();
        expect(screen.queryByText('¿Quieres crear tu propio árbol genealógico?')).not.toBeInTheDocument();
    });
});
