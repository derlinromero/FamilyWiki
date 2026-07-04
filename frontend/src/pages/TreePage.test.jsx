import { forwardRef, useImperativeHandle } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi, describe, it, beforeEach, expect } from 'vitest';

import TreePage from './TreePage';

vi.mock('../components/FamilyTree', () => ({
    default: forwardRef(({ persons }, ref) => {
        useImperativeHandle(ref, () => ({
            exportAsPdf: vi.fn().mockResolvedValue(undefined),
        }));
        return <div data-testid="family-tree">{persons.length} personas</div>;
    }),
}));

vi.mock('../components/ShareModal', () => ({
    default: () => <div data-testid="share-modal">share-modal</div>,
}));

const apiMocks = vi.hoisted(() => ({
    getTree: vi.fn(),
    getTreePersons: vi.fn(),
    getTreeBranches: vi.fn(),
    createOrRegenerateBranchLink: vi.fn(),
    lockBranchLink: vi.fn(),
    unlockBranchLink: vi.fn(),
    exportTreeAsText: vi.fn(),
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
                <Route path="/branch/:token" element={<div>branch-public-page</div>} />
            </Routes>
        </MemoryRouter>
    );
}

describe('TreePage phase 1', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.assign(navigator, {
            clipboard: {
                writeText: vi.fn(),
            },
        });
        Object.assign(URL, {
            createObjectURL: vi.fn(() => 'blob:test'),
            revokeObjectURL: vi.fn(),
        });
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

    it('generates and copies a private branch link', async () => {
        apiMocks.getTree.mockResolvedValue({
            data: { id: 42, name: 'Árbol QA', root_person_id: 1 },
        });
        apiMocks.getTreePersons.mockResolvedValue({
            data: [
                { id: 1, name: 'Abuela', gender: 'female', parent_id: null, children_ids: [2] },
                { id: 2, name: 'Hijo', gender: null, parent_id: 1, children_ids: [] },
            ],
        });
        apiMocks.getTreeBranches
            .mockResolvedValueOnce({
                data: [{ person_id: 2, name: 'Hijo', descendants_count: 0, branch_link: null }],
            })
            .mockResolvedValueOnce({
                data: [{
                    person_id: 2,
                    name: 'Hijo',
                    descendants_count: 0,
                    branch_link: { id: 9, token: 'abc123', status: 'draft', published_at: null, locked_at: null },
                }],
            });
        apiMocks.createOrRegenerateBranchLink.mockResolvedValue({
            data: { id: 9, tree_id: 42, root_person_id: 2, root_person_name: 'Hijo', token: 'abc123', status: 'draft', published_at: null, locked_at: null },
        });

        renderTreePage();

        await screen.findByText('Ramas principales');
        fireEvent.click(screen.getByRole('button', { name: 'Generar link' }));

        await waitFor(() => {
            expect(apiMocks.createOrRegenerateBranchLink).toHaveBeenCalledWith('42', 2);
        });
        expect(await screen.findByText('Link listo para Hijo.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));

        await waitFor(() => {
            expect(navigator.clipboard.writeText).toHaveBeenCalledWith('http://localhost:3000/branch/abc123');
        });
        expect(await screen.findByText('Link copiado para Hijo.')).toBeInTheDocument();
    });

    it('navigates to the public branch page and lets the admin lock a published branch', async () => {
        apiMocks.getTree.mockResolvedValue({
            data: { id: 42, name: 'Árbol QA', root_person_id: 1 },
        });
        apiMocks.getTreePersons.mockResolvedValue({
            data: [
                { id: 1, name: 'Abuela', gender: 'female', parent_id: null, children_ids: [2] },
                { id: 2, name: 'Hijo', gender: null, parent_id: 1, children_ids: [] },
            ],
        });
        apiMocks.getTreeBranches
            .mockResolvedValue({
                data: [{
                    person_id: 2,
                    name: 'Hijo',
                    descendants_count: 0,
                    branch_link: { id: 9, token: 'abc123', status: 'published', published_at: '2026-06-19T10:00:00', locked_at: null },
                }],
            });
        apiMocks.lockBranchLink.mockImplementation(async () => {
            apiMocks.getTreeBranches.mockResolvedValue({
                data: [{
                    person_id: 2,
                    name: 'Hijo',
                    descendants_count: 0,
                    branch_link: { id: 9, token: 'abc123', status: 'locked', published_at: '2026-06-19T10:00:00', locked_at: '2026-06-19T11:00:00' },
                }],
            });

            return {
                data: { id: 9, tree_id: 42, root_person_id: 2, root_person_name: 'Hijo', token: 'abc123', status: 'locked', published_at: '2026-06-19T10:00:00', locked_at: '2026-06-19T11:00:00' },
            };
        });

        renderTreePage();

        await screen.findByText('Ramas principales');
        fireEvent.click(screen.getByRole('button', { name: 'Revisar rama' }));

        expect(await screen.findByText('branch-public-page')).toBeInTheDocument();
    });

    it('lets the admin lock a published branch', async () => {
        apiMocks.getTree.mockResolvedValue({
            data: { id: 42, name: 'Árbol QA', root_person_id: 1 },
        });
        apiMocks.getTreePersons.mockResolvedValue({
            data: [
                { id: 1, name: 'Abuela', gender: 'female', parent_id: null, children_ids: [2] },
                { id: 2, name: 'Hijo', gender: null, parent_id: 1, children_ids: [] },
            ],
        });
        apiMocks.getTreeBranches
            .mockResolvedValueOnce({
                data: [{
                    person_id: 2,
                    name: 'Hijo',
                    descendants_count: 0,
                    branch_link: { id: 9, token: 'abc123', status: 'published', published_at: '2026-06-19T10:00:00', locked_at: null },
                }],
            })
            .mockResolvedValueOnce({
                data: [{
                    person_id: 2,
                    name: 'Hijo',
                    descendants_count: 0,
                    branch_link: { id: 9, token: 'abc123', status: 'locked', published_at: '2026-06-19T10:00:00', locked_at: '2026-06-19T11:00:00' },
                }],
            });
        apiMocks.lockBranchLink.mockResolvedValue({
            data: { id: 9, tree_id: 42, root_person_id: 2, root_person_name: 'Hijo', token: 'abc123', status: 'locked', published_at: '2026-06-19T10:00:00', locked_at: '2026-06-19T11:00:00' },
        });

        renderTreePage();

        await screen.findByText('Ramas principales');

        fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }));

        await waitFor(() => {
            expect(apiMocks.lockBranchLink).toHaveBeenCalledWith('42', 2);
        });
        expect(await screen.findByText('Rama bloqueada para Hijo.')).toBeInTheDocument();
    });

    it('exports the current tree as text', async () => {
        apiMocks.getTree.mockResolvedValue({
            data: { id: 42, name: 'Árbol QA', root_person_id: 1 },
        });
        apiMocks.getTreePersons.mockResolvedValue({
            data: [
                { id: 1, name: 'Abuela', gender: 'female', parent_id: null, children_ids: [2] },
                { id: 2, name: 'Hijo', gender: null, parent_id: 1, children_ids: [] },
            ],
        });
        apiMocks.getTreeBranches.mockResolvedValue({ data: [] });
        apiMocks.exportTreeAsText.mockResolvedValue({
            data: new Blob(['Abuela\n- Hijo'], { type: 'text/plain' }),
        });

        const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL');
        const revokeObjectURLSpy = vi.spyOn(URL, 'revokeObjectURL');
        const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

        renderTreePage();

        await screen.findByText('Raíz actual');
        fireEvent.click(screen.getByRole('button', { name: 'Exportar TXT' }));

        await waitFor(() => {
            expect(apiMocks.exportTreeAsText).toHaveBeenCalledWith('42');
        });
        expect(await screen.findByText('Exportación TXT lista.')).toBeInTheDocument();

        createObjectURLSpy.mockRestore();
        revokeObjectURLSpy.mockRestore();
        clickSpy.mockRestore();
    });
});
