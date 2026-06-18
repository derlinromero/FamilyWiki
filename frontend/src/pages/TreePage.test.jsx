import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi, describe, it, beforeEach, expect } from 'vitest';

import TreePage from './TreePage';

vi.mock('../components/FamilyTree', () => ({
    default: ({ persons }) => <div data-testid="family-tree">{persons.length} personas</div>,
}));

vi.mock('../components/ShareModal', () => ({
    default: () => <div data-testid="share-modal">share-modal</div>,
}));

const apiMocks = vi.hoisted(() => ({
    getTree: vi.fn(),
    getTreePersons: vi.fn(),
    getTreeBranches: vi.fn(),
    createPerson: vi.fn(),
    updatePerson: vi.fn(),
    deletePerson: vi.fn(),
    setTreeRoot: vi.fn(),
}));

vi.mock('../services/api', () => apiMocks);

function renderTreePage() {
    return render(
        <MemoryRouter initialEntries={['/tree/42']}>
            <Routes>
                <Route path="/tree/:treeId" element={<TreePage />} />
            </Routes>
        </MemoryRouter>
    );
}

describe('TreePage phase 1', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders current root and main branches', async () => {
        apiMocks.getTree.mockResolvedValue({
            data: { id: 42, name: 'Árbol QA', root_person_id: 1 },
        });
        apiMocks.getTreePersons.mockResolvedValue({
            data: [
                { id: 1, name: 'Abuela', gender: 'female', parent_id: null, children_ids: [2] },
                { id: 2, name: 'Hijo', gender: null, parent_id: 1, children_ids: [] },
            ],
        });
        apiMocks.getTreeBranches.mockResolvedValue({
            data: [{ person_id: 2, name: 'Hijo', descendants_count: 0 }],
        });

        renderTreePage();

        expect(await screen.findByText('Raíz actual')).toBeInTheDocument();
        expect(screen.getByText('Abuela')).toBeInTheDocument();
        expect(screen.getByText('Ramas principales')).toBeInTheDocument();
        expect(screen.getByText('0 descendientes debajo de esta rama')).toBeInTheDocument();
    });

    it('blocks creating an orphan person from the UI when a root exists', async () => {
        apiMocks.getTree.mockResolvedValue({
            data: { id: 42, name: 'Árbol QA', root_person_id: 1 },
        });
        apiMocks.getTreePersons.mockResolvedValue({
            data: [
                { id: 1, name: 'Abuela', gender: 'female', parent_id: null, children_ids: [2] },
                { id: 2, name: 'Hijo', gender: null, parent_id: 1, children_ids: [] },
            ],
        });
        apiMocks.getTreeBranches.mockResolvedValue({
            data: [{ person_id: 2, name: 'Hijo', descendants_count: 0 }],
        });

        renderTreePage();

        await screen.findByText('Raíz actual');
        fireEvent.click(screen.getByRole('button', { name: '+ Agregar Persona' }));

        fireEvent.change(screen.getByPlaceholderText('Ej: Juan Pérez'), {
            target: { value: 'Nodo Suelto' },
        });
        fireEvent.change(screen.getAllByRole('combobox')[1], {
            target: { value: '' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

        expect(await screen.findByText('Solo la persona raíz puede quedar sin padre')).toBeInTheDocument();
        expect(apiMocks.createPerson).not.toHaveBeenCalled();
    });
});
